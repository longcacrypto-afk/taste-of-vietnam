// Hồ sơ / Profile (M1-S03…S10): profile fields the screens send, soft vs hard diets, allergy
// changes applying at once, personal stats from real history, avatar, consent switch, PDPD.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest, login } from './helpers/auth.js';
import { validateProfilePatch, defaultProfile, mergeProfile, personalizationOff } from '../src/services/profileService.js';
import { candidateContext } from '../src/services/candidatePipeline.js';
import { effectiveAllergens } from '../src/services/allergenLexicon.js';
import { buildStats, parseAvatarImage, AVATAR_MAX_BYTES } from '../src/modules/m1.js';

const q = () => new URLSearchParams();
const api = (store, u, m, p, body) => handleApiRequest(store, m, p, q(), body, u.headers);
const png = (n = 16) => 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(n, 7)]).toString('base64');

test('profile PATCH: "milk" (old M1-S05) is saved as dairy; Giàu đạm / Ít dầu mỡ accepted; party_size + area_name validated', async () => {
  const store = createInitialStore();
  const u = await guest(store);
  let r = await api(store, u, 'PATCH', '/api/v1/me/profile', { hard_allergies: ['milk', 'fish', 'shellfish', 'shrimp_paste'] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.hard_allergies, ['dairy', 'fish', 'shellfish', 'shrimp_paste']);
  for (const diet of ['high_protein', 'low_fat', 'eat_clean', 'low_carb', 'vegan']) {
    r = await api(store, u, 'PATCH', '/api/v1/me/profile', { diet_mode: diet });
    assert.equal(r.status, 200, diet);
  }
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { diet_mode: 'keto' })).status, 400);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { party_size: 0 })).status, 400);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { party_size: 21 })).status, 400);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { party_size: 2.5 })).status, 400);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { party_size: 4 })).data.party_size, 4);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { area_name: '<b>x</b>' })).status, 400);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { area_name: 'P. Tân Hiệp, Biên Hòa' })).data.area_name, 'P. Tân Hiệp, Biên Hòa');
  // avatar through PATCH: presets only; an upload goes through /me/avatar
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { avatar: { kind: 'preset', id: 'miu' } })).status, 200);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { avatar: { kind: 'preset', id: 'xx' } })).status, 400);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { avatar: { kind: 'upload', v: 1 } })).status, 400);
  // consent_at is server-owned
  r = await api(store, u, 'PATCH', '/api/v1/me/profile', { consent_at: '2020-01-01' });
  assert.equal(r.status, 200);
  assert.equal(r.data.consent_at, undefined);
});

test('soft diets never empty the suggestions; vegetarian still filters', async () => {
  assert.deepEqual(candidateContext({ diet_mode: 'eat_clean' }).diets, []);
  assert.deepEqual(candidateContext({ diet_mode: 'low_carb' }).diets, []);
  assert.deepEqual(candidateContext({ diet_mode: 'vegetarian' }).diets, ['vegetarian']);
  const store = createInitialStore();
  const u = await guest(store);
  for (const diet of ['eat_clean', 'low_carb', 'high_protein', 'low_fat']) {
    await api(store, u, 'PATCH', '/api/v1/me/profile', { diet_mode: diet, hard_allergies: [] });
    const t = await api(store, u, 'GET', '/api/v1/suggestions/today');
    assert.equal(t.status, 200);
    assert.ok(t.data.items.length > 0, diet + ' keeps suggestions');
    assert.ok(!(t.data.reasons || []).some(x => x.code === 'diet'), diet + ' is not a filter');
  }
  await api(store, u, 'PATCH', '/api/v1/me/profile', { diet_mode: 'vegetarian' });
  const veg = await api(store, u, 'GET', '/api/v1/suggestions/today');
  for (const it of veg.data.items) {
    const d = store.dishes.find(x => x.id === it.dish_id);
    assert.ok((d.diet_flags || []).some(f => f === 'vegetarian' || f === 'vegan'), it.name);
  }
});

test('allergy change in Hồ sơ applies at once to Hôm nay, vòng quay and Măm chat (guard effectiveAllergens)', async () => {
  const store = createInitialStore();
  const u = await guest(store);
  const tagsOf = id => effectiveAllergens(store.dishes.find(d => d.id === id) || {});
  await api(store, u, 'PATCH', '/api/v1/me/profile', { hard_allergies: [] });
  const before = await api(store, u, 'GET', '/api/v1/suggestions/today');
  assert.equal(before.status, 200);
  await api(store, u, 'PATCH', '/api/v1/me/profile', { hard_allergies: ['fish', 'shrimp', 'shellfish'] });
  const today = await api(store, u, 'GET', '/api/v1/suggestions/today');
  for (const it of today.data.items) assert.ok(!tagsOf(it.dish_id).some(t => ['fish', 'shrimp', 'shellfish'].includes(t)), 'today ' + it.name);
  const spin = await api(store, u, 'GET', '/api/v1/suggestions/spin');
  for (const c of spin.data.candidates || []) assert.ok(!tagsOf(c.dish_id || c.id).some(t => ['fish', 'shrimp', 'shellfish'].includes(t)), 'spin ' + (c.name || c.dish_id));
  const chat = await api(store, u, 'POST', '/api/v1/chat', { query: 'Trưa nay 2 người ăn gì 100k' });
  assert.equal(chat.status, 200);
  for (const o of chat.data.options || []) assert.ok(!tagsOf(o.dish_id).some(t => ['fish', 'shrimp', 'shellfish'].includes(t)), 'chat ' + o.dish_name);
});

test('GET /me/stats: empty says empty; counts, estimated spend and top dishes come from real "Đã ăn" history', async () => {
  const store = createInitialStore();
  assert.equal((await handleApiRequest(store, 'GET', '/api/v1/me/stats', q())).status, 401);
  const u = await login(store, '0900000071');
  let s = await api(store, u, 'GET', '/api/v1/me/stats');
  assert.equal(s.status, 200);
  assert.equal(s.data.empty, true);
  assert.equal(s.data.meals_total, 0);
  assert.equal(s.data.spend_estimate_vnd, null);
  assert.deepEqual(s.data.top_dishes, []);
  await api(store, u, 'PATCH', '/api/v1/me/profile', { hard_allergies: [] });
  for (const id of ['DISH-101', 'DISH-101', 'DISH-104']) assert.equal((await api(store, u, 'POST', '/api/v1/suggestions/feedback', { dish_id: id, action: 'eaten' })).status, 200);
  await api(store, u, 'POST', '/api/v1/suggestions/feedback', { dish_id: 'DISH-102', action: 'liked' });
  await api(store, u, 'POST', '/api/v1/me/collections', { dish_id: 'DISH-102' });
  s = await api(store, u, 'GET', '/api/v1/me/stats');
  assert.equal(s.data.empty, false);
  assert.equal(s.data.meals_total, 3, 'liked is not a meal');
  assert.equal(s.data.meals_30d, 3);
  assert.equal(s.data.distinct_dishes, 2);
  assert.equal(s.data.top_dishes[0].dish_id, 'DISH-101');
  assert.equal(s.data.top_dishes[0].count, 2);
  assert.equal(s.data.saved_count, 1);
  assert.ok(s.data.spend_meals <= 3);
  if (s.data.spend_meals) assert.ok(s.data.spend_estimate_vnd > 0);
  // "Xoá trí nhớ của Măm" sets the history cut-off: stats follow it.
  assert.equal((await api(store, u, 'DELETE', '/api/v1/chat/memory')).status, 200);
  s = await api(store, u, 'GET', '/api/v1/me/stats');
  assert.equal(s.data.meals_total, 0);
  assert.ok(s.data.history_cleared_at);
});

test('buildStats: spend only from priced meals, null when none; ties broken by most recent', () => {
  const ev = [
    { type: 'eaten', at: '2026-12-02T05:00:00Z', dish_id: 'A', dish_name: 'A', spend_vnd: null },
    { type: 'cooked', at: '2026-12-01T05:00:00Z', dish_id: 'B', dish_name: 'B', spend_vnd: 30000 },
    { type: 'liked', at: '2026-12-01T04:00:00Z', dish_id: 'C', dish_name: 'C' },
  ];
  const s = buildStats(ev, { now: Date.parse('2026-12-02T06:00:00Z') });
  assert.equal(s.meals_total, 2);
  assert.equal(s.cooked, 1);
  assert.equal(s.spend_estimate_vnd, 30000);
  assert.equal(s.spend_meals, 1);
  assert.deepEqual(s.top_dishes.map(d => d.dish_id), ['A', 'B']);
  assert.equal(buildStats([{ type: 'eaten', at: '2026-12-02T05:00:00Z', dish_id: 'A', dish_name: 'A', spend_vnd: null }]).spend_estimate_vnd, null);
});

test('avatar: preset, upload (size + magic bytes checked), export, delete with the account', async () => {
  assert.equal(parseAvatarImage('data:image/gif;base64,R0lGOD').status, 400);
  assert.equal(parseAvatarImage('data:image/jpeg;base64,' + Buffer.from('not a jpeg').toString('base64')).status, 400);
  assert.equal(parseAvatarImage(png(AVATAR_MAX_BYTES)).status, 413);
  assert.equal(parseAvatarImage(png(100)).mime, 'image/png');
  const store = createInitialStore();
  const u = await login(store, '0900000072');
  assert.deepEqual((await api(store, u, 'GET', '/api/v1/me/avatar')).data, { kind: null });
  let r = await api(store, u, 'PUT', '/api/v1/me/avatar', { preset: 'la' });
  assert.deepEqual(r.data.avatar, { kind: 'preset', id: 'la' });
  assert.equal((await api(store, u, 'PUT', '/api/v1/me/avatar', { preset: 'nope' })).status, 400);
  assert.equal((await api(store, u, 'PUT', '/api/v1/me/avatar', { image: png(AVATAR_MAX_BYTES + 10) })).status, 413);
  r = await api(store, u, 'PUT', '/api/v1/me/avatar', { image: png(500) });
  assert.equal(r.status, 200);
  assert.equal(r.data.avatar.kind, 'upload');
  assert.match(r.data.avatar.data_url, /^data:image\/png;base64,/);
  assert.equal(r.data.profile.avatar.kind, 'upload');
  // the profile keeps a reference only, never the picture
  const prof = (await api(store, u, 'GET', '/api/v1/me/profile')).data;
  assert.ok(JSON.stringify(prof).length < 2000);
  // a full-profile save (onboarding steps) resends the reference and is accepted
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', prof)).status, 200);
  const ex = (await api(store, u, 'GET', '/api/v1/me/export')).data;
  assert.equal(ex.modules.M1.avatar.length, 1);
  assert.equal((await api(store, u, 'GET', '/api/v1/me/avatar')).data.kind, 'upload');
  r = await api(store, u, 'DELETE', '/api/v1/me/avatar');
  assert.deepEqual(r.data.avatar, { kind: null });
  assert.equal(r.data.profile.avatar, undefined);
  await api(store, u, 'PUT', '/api/v1/me/avatar', { image: png(300) });
  const del = await api(store, u, 'DELETE', '/api/v1/me');
  assert.equal(del.status, 200);
  assert.equal((store.moduleRecords || []).filter(x => x.module === 'M1' && x.owner_id === u.user.id).length, 0);
});

test('consent switch: explicit off stops Măm memory; full-profile saves are not a choice; merge keeps the account choice', async () => {
  const p = defaultProfile('u1');
  let v = validateProfilePatch(p, { ...p, name: 'A' });
  assert.equal(v.profile.consent_at, undefined, 'resending pdpd_consent=false is not a choice');
  assert.equal(personalizationOff(v.profile), false);
  v = validateProfilePatch(p, { pdpd_consent: false });
  assert.ok(v.profile.consent_at, 'switch sent alone = a choice');
  assert.equal(personalizationOff(v.profile), true);
  assert.equal(personalizationOff(validateProfilePatch(v.profile, { pdpd_consent: true }).profile), false);
  const merged = mergeProfile({ ...p, consent_at: 'x', pdpd_consent: false }, { ...defaultProfile('g'), consent_at: 'y', pdpd_consent: true, avatar: { kind: 'preset', id: 'miu' } }, true);
  assert.equal(merged.consent_at, 'x');
  assert.equal(merged.pdpd_consent, false);
  assert.deepEqual(merged.avatar, { kind: 'preset', id: 'miu' });

  const store = createInitialStore();
  const u = await login(store, '0900000073');
  let c = await api(store, u, 'POST', '/api/v1/chat', { query: 'Mình thích ăn cay, trưa nay ăn gì' });
  assert.equal(c.status, 200);
  assert.equal(c.data.memory_persisted, true);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { pdpd_consent: false })).status, 200);
  c = await api(store, u, 'POST', '/api/v1/chat', { query: 'Mình không ăn được hành, tối nay ăn gì' });
  assert.equal(c.status, 200);
  assert.equal(c.data.memory_persisted, false);
  assert.equal(c.data.personalization_off, true);
  const mem = await api(store, u, 'GET', '/api/v1/chat/memory');
  assert.equal(mem.data.personalization_off, true);
  assert.ok(!JSON.stringify(mem.data.facts).includes('hành'), 'nothing learned while off');
});

test('Măm uses "Số người ăn" from Hồ sơ when the message names no party size', async () => {
  const store = createInitialStore();
  const u = await guest(store);
  await api(store, u, 'PATCH', '/api/v1/me/profile', { party_size: 4, hard_allergies: [] });
  const c = await api(store, u, 'POST', '/api/v1/chat', { query: 'Trưa nay ăn gì' });
  assert.equal(c.status, 200);
  assert.equal(c.data.intent.party_size, 4);
  const c2 = await api(store, u, 'POST', '/api/v1/chat', { query: 'Tối nay 2 người ăn gì', new_conversation: true });
  assert.equal(c2.data.intent.party_size, 2, 'stated size wins');
});
