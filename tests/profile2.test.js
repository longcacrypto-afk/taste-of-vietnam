// Hồ sơ đợt 2 (03/12): hộ ăn (dị ứng thành viên ăn chung = lọc cứng), nguyên liệu không thích
// (mềm/cứng), Bếp của tôi (thời gian/trình độ/dụng cụ), đồng ý từng mục đích + lịch sử,
// vị trí GPS cần đồng ý, địa chỉ đã lưu, mức hoàn thiện, đăng xuất mọi thiết bị, liên kết tài khoản.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest, login } from './helpers/auth.js';
import { validateProfilePatch, defaultProfile, mergeProfile, effectiveHardAllergies, profileCompleteness } from '../src/services/profileService.js';
import { buildCandidates } from '../src/services/candidatePipeline.js';
import { isDishSafeForUser } from '../src/services/recommender.js';
import { effectiveAllergens } from '../src/services/allergenLexicon.js';
import { cookFit, dislikedIngredientHit, requiredTools, recipeMinutes, difficultyLevel } from '../src/services/kitchenPrefs.js';

const q = () => new URLSearchParams();
const api = (store, u, m, p, body) => handleApiRequest(store, m, p, q(), body, u.headers);
const member = (over = {}) => ({ id: 'hh-na01', name: 'Bé Na', age_group: 'child', allergies: ['shrimp', 'shellfish'], eats_with: true, allergy_consent: true, ...over });
const ids = r => [...(r.data.items || r.data.suggestions || []).map(i => i.dish_id)];

test('hộ ăn: dị ứng của thành viên ăn chung hợp nhất vào hard_allergies; cần xác nhận đồng ý; tắt "ăn chung" bỏ khỏi bộ lọc', async () => {
  const store = createInitialStore();
  const u = await guest(store);
  const spin0 = await api(store, u, 'GET', '/api/v1/suggestions/spin');
  assert.ok(spin0.data.candidates.some(c => effectiveAllergens(store.dishes.find(x => x.id === c.dish_id)).some(t => ['shrimp', 'shellfish'].includes(t))), 'trước: vòng quay có món tôm/hải sản');
  let r = await api(store, u, 'PATCH', '/api/v1/me/profile', { self_allergies: ['peanut'] });
  assert.deepEqual(r.data.hard_allergies, ['peanut']);
  // health data of another person without confirmation → refused
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { household: [member({ allergy_consent: false })] })).status, 400);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { household: [member({ name: '<x>' })] })).status, 400);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { household: [member({ age_group: 'baby' })] })).status, 400);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { household: [member({ allergies: ['cat'] })] })).status, 400);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { household: Array.from({ length: 11 }, (_, i) => member({ id: 'hh-m' + String(i).padStart(3, '0') })) })).status, 400);
  r = await api(store, u, 'PATCH', '/api/v1/me/profile', { household: [member()] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.self_allergies, ['peanut']);
  assert.deepEqual([...r.data.hard_allergies].sort(), ['peanut', 'shellfish', 'shrimp']);
  assert.ok(r.data.household[0].added_at);
  assert.ok(r.data.consent_log.some(l => l.purpose === 'household_health_data' && l.granted === true && l.member_id === 'hh-na01' && l.notice_version));
  // Every suggestion path now avoids shrimp / shellfish (one gate: hard_allergies).
  const today = await api(store, u, 'GET', '/api/v1/suggestions/today');
  assert.equal(today.status, 200);
  for (const it of today.data.items || []) assert.ok(!(it.allergen_tags || []).some(t => ['shrimp', 'shellfish', 'peanut'].includes(t)), it.name);
  assert.deepEqual([...today.data.applied_allergies].sort(), ['peanut', 'shellfish', 'shrimp']);
  const spin = await api(store, u, 'GET', '/api/v1/suggestions/spin');
  for (const c of spin.data.candidates || []) {
    const d = store.dishes.find(x => x.id === c.dish_id);
    assert.ok(!effectiveAllergens(d).some(t => ['shrimp', 'shellfish'].includes(t)), d.name);
  }
  // A full-profile save (screens resend everything) keeps own vs union apart.
  r = await api(store, u, 'PATCH', '/api/v1/me/profile', { ...r.data, regions: ['nam'] });
  assert.deepEqual(r.data.self_allergies, ['peanut']);
  assert.deepEqual([...r.data.hard_allergies].sort(), ['peanut', 'shellfish', 'shrimp']);
  // An older client editing hard_allergies cannot drop a member's allergy (thêm được, bỏ không được).
  r = await api(store, u, 'PATCH', '/api/v1/me/profile', { hard_allergies: ['egg'] });
  assert.deepEqual(r.data.self_allergies, ['egg']);
  assert.deepEqual([...r.data.hard_allergies].sort(), ['egg', 'shellfish', 'shrimp']);
  // The user marks the member as not eating together: the member's allergens leave the filter.
  r = await api(store, u, 'PATCH', '/api/v1/me/profile', { household: [member({ eats_with: false })] });
  assert.deepEqual(r.data.hard_allergies, ['egg']);
  // Removing a member with allergies is logged as a withdrawal.
  r = await api(store, u, 'PATCH', '/api/v1/me/profile', { household: [] });
  assert.ok(r.data.consent_log.some(l => l.purpose === 'household_health_data' && l.granted === false && l.member_id === 'hh-na01'));
  // consent_log is server-owned
  r = await api(store, u, 'PATCH', '/api/v1/me/profile', { consent_log: [] });
  assert.ok(r.data.consent_log.length >= 2);
});

test('hộ ăn: effectiveHardAllergies chỉ cộng thêm; mergeProfile (khách → tài khoản) giữ hộ ăn và dị ứng', () => {
  assert.deepEqual(effectiveHardAllergies({ hard_allergies: ['fish'] }), ['fish']); // legacy profile: own = hard
  assert.deepEqual(effectiveHardAllergies({ self_allergies: [], household: [member(), member({ id: 'hh-off1', allergies: ['egg'], eats_with: false })] }).sort(), ['shellfish', 'shrimp']);
  const guestP = { ...defaultProfile('gst-1'), self_allergies: ['soy'], hard_allergies: ['soy', 'shrimp', 'shellfish'], household: [member()], disliked_ingredients: ['rau mùi'] };
  const acc = { ...defaultProfile('usr-1'), hard_allergies: ['peanut'], consent_log: [{ purpose: 'ai_personalization', granted: true }] };
  const m = mergeProfile(acc, guestP, false);
  assert.deepEqual([...m.hard_allergies].sort(), ['peanut', 'shellfish', 'shrimp', 'soy']);
  assert.equal(m.household.length, 1);
  assert.deepEqual(m.disliked_ingredients, ['rau mùi']);
  assert.equal(m.consent_log.length, 1);
});

test('nguyên liệu không thích: khớp nguyên từ (giữ dấu); mềm = xếp sau, cứng = ẩn ở mọi đường', () => {
  const dish = { id: 'DISH-X', name: 'Bún chả', ingredients: [{ name: 'Rau mùi' }, { name: 'Hành tím' }] };
  assert.equal(dislikedIngredientHit(dish, ['rau mùi']), 'rau mùi');
  assert.equal(dislikedIngredientHit(dish, ['hành']), 'hành');
  assert.equal(dislikedIngredientHit(dish, ['mùi tàu']), null);
  assert.equal(dislikedIngredientHit({ name: 'Chành chành' }, ['hành']), null); // word boundary
  assert.equal(dislikedIngredientHit({ name: 'Ngó sen' }, ['ngò']), null); // accents kept
  const store = createInitialStore();
  const pho = store.dishes.find(d => /Phở Bò/.test(d.name));
  const base = { ...defaultProfile('u'), budget_max: 1000000, disliked_ingredients: ['thịt bò tái & nạm'.split(' ')[1]] }; // "bò"
  const run = p => buildCandidates({ ...store, userProfile: p }, { meal_slot: 'lunch' });
  const plain = run({ ...defaultProfile('u'), budget_max: 1000000 });
  const soft = run({ ...base, dislike_mode: 'soft' });
  const hard = run({ ...base, dislike_mode: 'hard' });
  const inPlain = plain.candidates.find(c => c.dish_id === pho.id);
  const inSoft = soft.candidates.find(c => c.dish_id === pho.id);
  assert.ok(inPlain && inSoft, 'phở bò còn ở chế độ mềm');
  assert.equal(inSoft.score, inPlain.score - 25);
  assert.equal(inSoft.disliked_ingredient, 'bò');
  assert.ok(!hard.candidates.some(c => c.dish_id === pho.id));
  assert.ok(hard.reasons.some(r => r.code === 'disliked_ingredient'));
  assert.equal(isDishSafeForUser(pho, { ...base, dislike_mode: 'hard' }), false);
  assert.equal(isDishSafeForUser(pho, { ...base, dislike_mode: 'soft' }), true);
  // validation: ≤30 items, ≤40 chars, no markup; normalised
  assert.deepEqual(validateProfilePatch(defaultProfile('u'), { disliked_ingredients: ['  Rau  Mùi ', 'rau mùi'] }).profile.disliked_ingredients, ['rau mùi']);
  assert.ok(validateProfilePatch(defaultProfile('u'), { disliked_ingredients: ['<b>'] }).error);
  assert.ok(validateProfilePatch(defaultProfile('u'), { dislike_mode: 'maybe' }).error);
});

test('Bếp của tôi: quá thời gian / người mới với món khó / thiếu dụng cụ → không gợi ý tự nấu (quán vẫn được)', () => {
  const recipe = (over = {}) => ({ id: 'DISH-T', name: 'Gà nướng', ingredients: [{ name: 'Gà' }], steps: [{ title: 'Nướng', text: 'Cho gà vào lò nướng 200 độ 40 phút.' }],
    base_servings: 2, market_cost_base: 80000, recipe_meta: { prep_time: 15, cook_time: 40, wait_time: 0 }, difficulty: 'Khó', ...over });
  assert.equal(recipeMinutes(recipe()), 55);
  assert.equal(recipeMinutes({ prep_minutes: 25 }), 25);
  assert.equal(recipeMinutes({}), null);
  assert.equal(difficultyLevel(recipe()), 3);
  assert.deepEqual(requiredTools(recipe()), ['oven']);
  assert.deepEqual(requiredTools(recipe({ steps: [{ text: 'Nướng bằng lò nướng hoặc chảo.' }] })), []);
  assert.equal(cookFit(recipe(), { cook_max_minutes: 45 }).reason, 'time');
  assert.equal(cookFit(recipe(), { cook_max_minutes: 60, cook_skill: 'beginner' }).reason, 'skill');
  assert.equal(cookFit(recipe({ difficulty: 'Dễ' }), { kitchen_tools: ['microwave'] }).reason, 'tools');
  assert.equal(cookFit(recipe({ difficulty: 'Dễ' }), { kitchen_tools: ['oven'], cook_max_minutes: 60 }).ok, true);
  assert.equal(cookFit(recipe(), {}).ok, true); // nothing set: unchanged behaviour
  assert.equal(cookFit({ ...recipe({ difficulty: 'Dễ', steps: [] }), recipe_meta: null }, { cook_max_minutes: 15 }).ok, true); // unknown time never blocks
  // Through the shared gate, mode cook.
  const store = createInitialStore();
  const prof = { ...defaultProfile('u'), budget_max: 1000000 };
  const cookable = buildCandidates({ ...store, userProfile: prof }, { mode: 'cook', meal_slot: 'lunch' }).candidates;
  assert.ok(cookable.length > 0);
  const quick = buildCandidates({ ...store, userProfile: { ...prof, cook_max_minutes: 15 } }, { mode: 'cook', meal_slot: 'lunch' });
  for (const c of quick.candidates) { const m = recipeMinutes(c.dish); assert.ok(m === null || m <= 15, c.dish.name + ' ' + m); }
  if (quick.candidates.length < cookable.length) assert.ok(quick.reasons.some(r => r.code === 'cook_prefs'));
  // eat_out keeps places whatever the kitchen settings
  const out = buildCandidates({ ...store, userProfile: { ...prof, cook_max_minutes: 15, cook_skill: 'beginner', kitchen_tools: [] } }, { mode: 'eat_out', meal_slot: 'lunch' });
  const out0 = buildCandidates({ ...store, userProfile: prof }, { mode: 'eat_out', meal_slot: 'lunch' });
  assert.equal(out.candidates.length, out0.candidates.length);
  // validation
  const p = defaultProfile('u');
  assert.ok(validateProfilePatch(p, { cook_max_minutes: 20 }).error);
  assert.equal(validateProfilePatch(p, { cook_max_minutes: null }).profile.cook_max_minutes, null);
  assert.ok(validateProfilePatch(p, { kitchen_tools: ['robot'] }).error);
  assert.ok(validateProfilePatch(p, { cook_skill: 'chef' }).error);
});

test('đồng ý từng mục đích: GPS cần đồng ý; rút lại → bỏ tọa độ GPS + địa chỉ lưu từ GPS; lịch sử đồng ý; AI ghi log', async () => {
  const store = createInitialStore();
  const u = await guest(store);
  let r = await api(store, u, 'PATCH', '/api/v1/me/profile', { lat: 10.95, lng: 106.82, location_source: 'gps', area_name: 'Vị trí GPS' });
  assert.equal(r.status, 400);
  r = await api(store, u, 'PATCH', '/api/v1/me/profile', { gps_consent: true });
  assert.equal(r.data.gps_consent, true);
  assert.ok(r.data.gps_consent_at);
  r = await api(store, u, 'PATCH', '/api/v1/me/profile', { lat: 10.95, lng: 106.82, location_source: 'gps', area_name: 'Vị trí GPS',
    saved_places: [{ id: 'home', name: 'Nhà', lat: 10.95, lng: 106.82, source: 'gps' }, { id: 'work', name: 'P. Tân Hiệp', lat: 10.96, lng: 106.86, source: 'area' }] });
  assert.equal(r.status, 200);
  assert.equal(r.data.location_set, true);
  r = await api(store, u, 'PATCH', '/api/v1/me/profile', { gps_consent: false });
  assert.equal(r.data.location_set, false);
  assert.equal(r.data.location_source, 'default');
  assert.deepEqual(r.data.saved_places.map(s => s.id), ['work']);
  assert.deepEqual(r.data.consent_log.filter(l => l.purpose === 'precise_location').map(l => l.granted), [true, false]);
  r = await api(store, u, 'PATCH', '/api/v1/me/profile', { pdpd_consent: true });
  assert.ok(r.data.consent_log.some(l => l.purpose === 'ai_personalization' && l.granted === true));
  // saved places validation
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { saved_places: [{ id: 'home', name: 'Nhà', lat: 10, lng: 106, source: 'gps' }] })).status, 400); // GPS place without consent
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { saved_places: [{ id: 'gym', name: 'X', lat: 10, lng: 106, source: 'area' }] })).status, 400);
  assert.equal((await api(store, u, 'PATCH', '/api/v1/me/profile', { saved_places: [{ id: 'home', name: 'A', lat: 10, lng: 106, source: 'area' }, { id: 'home', name: 'B', lat: 10, lng: 106, source: 'area' }] })).status, 400);
  // the export carries the consent history
  const ex = await api(store, u, 'GET', '/api/v1/me/export');
  assert.ok(ex.data.profile.consent_log.length >= 3);
});

test('mức hoàn thiện hồ sơ: tính từ dữ liệu thật, mỗi mục chỉ tới màn sửa', async () => {
  const p = defaultProfile('u');
  const c0 = profileCompleteness(p);
  assert.equal(c0.done, 0);
  assert.equal(c0.total, 8);
  assert.ok(c0.items.every(i => /^M1-S\d\d$/.test(i.screen)));
  const c1 = profileCompleteness({ ...p, name: 'Long', allergies_reviewed: true, regions: ['nam'], budget_max: 60000, location_set: true, party_size: 2, cook_skill: 'home', avatar: { kind: 'preset', id: 'mam' } });
  assert.equal(c1.percent, 100);
  const store = createInitialStore();
  const u = await guest(store);
  const r = await api(store, u, 'GET', '/api/v1/me/completeness');
  assert.equal(r.status, 200);
  assert.equal(r.data.total, 8);
  assert.equal((await handleApiRequest(store, 'GET', '/api/v1/me/completeness', q(), {}, {})).status, 401);
});

test('đăng xuất mọi thiết bị khác: token cũ hết hiệu lực, thiết bị này nhận token mới; /auth/me có liên kết tài khoản', async () => {
  const store = createInitialStore();
  const a = await login(store, '0900000077');
  const b = await login(store, '0900000077'); // second device
  let me = await api(store, a, 'GET', '/api/v1/auth/me');
  assert.equal(me.data.linked.phone, true);
  assert.equal(me.data.linked.google, false);
  assert.equal(me.data.linked.zalo, false);
  await new Promise(r => setTimeout(r, 5));
  const r = await api(store, a, 'POST', '/api/v1/me/sessions/revoke-others');
  assert.equal(r.status, 200);
  assert.ok(r.data.access_token);
  assert.equal((await api(store, b, 'GET', '/api/v1/me/profile')).status, 401);
  assert.equal((await api(store, a, 'GET', '/api/v1/me/profile')).status, 401);
  const fresh = { headers: { authorization: `Bearer ${r.data.access_token}` } };
  assert.equal((await api(store, fresh, 'GET', '/api/v1/me/profile')).status, 200);
  // sessions_valid_after is server-owned (a PATCH cannot reopen old tokens)
  await api(store, fresh, 'PATCH', '/api/v1/me/profile', { sessions_valid_after: 0 });
  assert.equal((await api(store, b, 'GET', '/api/v1/me/profile')).status, 401);
  const g = await guest(store);
  assert.equal((await api(store, g, 'POST', '/api/v1/me/sessions/revoke-others')).status, 400);
});
