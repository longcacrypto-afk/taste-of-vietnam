// Sweep "plan" (02/12/2026 chiều): M8 thông báo, M13 đặt bàn phía khách ↔ Cổng Quán, M15 trail,
// M16 dịch — the fixes found by rà soát màn.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { login, loginMerchant } from './helpers/auth.js';

const q = (s = '') => new URLSearchParams(s);
const api = (store, who, method, path, body = {}, search = '') => handleApiRequest(store, method, '/api/v1' + path, q(search), body, who?.headers || {});
const dishOf = async (store, id) => (await api(store, null, 'GET', '/dishes/' + id)).data;
const vnDay = (plus = 0) => new Date(Date.now() + 7 * 3600000 + plus * 86400000).toISOString().slice(0, 10);

test('M13 ↔ Cổng Quán: the customer sees pending → confirmed / rejected (reason kept), and M8 inbox gets one note per answer', async () => {
  const store = createInitialStore();
  const m = await loginMerchant(store);
  const c = await login(store, '0933100001');
  const date = vnDay(3);
  const b1 = await api(store, c, 'POST', '/bookings', { place_id: 'PLACE-401', date, time: '18:00', party_size: 2 });
  const b2 = await api(store, c, 'POST', '/bookings', { place_id: 'PLACE-401', date, time: '19:00', party_size: 2 });
  assert.equal(b1.status, 200, JSON.stringify(b1.data));
  assert.equal(b1.data.place_status, 'pending');
  assert.equal(b1.data.place_status_label, 'Chờ quán xác nhận');
  assert.notEqual(b1.data.confirmation.mode, 'instant', 'no longer claims instant confirmation');
  assert.match(b1.data.confirmation.note, /xác nhận/);

  assert.equal((await api(store, m, 'POST', `/merchant/bookings/${b1.data.id}/confirm`)).status, 200);
  assert.equal((await api(store, m, 'POST', `/merchant/bookings/${b2.data.id}/reject`, { reason: 'Quán kín bàn giờ này' })).status, 200);

  const mine = await api(store, c, 'GET', '/bookings');
  assert.equal(mine.status, 200);
  const act = new Map(mine.data.active.map(b => [b.id, b]));
  assert.equal(act.get(b1.data.id).place_status, 'confirmed');
  assert.equal(act.get(b2.data.id).place_status, 'rejected', 'a rejection stays visible to the customer');
  assert.equal(act.get(b2.data.id).place_reason, 'Quán kín bàn giờ này');
  assert.equal(act.get(b2.data.id).is_upcoming, false);
  assert.ok(!mine.data.upcoming.some(b => b.id === b2.data.id));

  // M8: one in-app note per answer, idempotent, outside the 2/day reminder cap.
  const n1 = await api(store, c, 'GET', '/notifications');
  const bk = n1.data.inbox.filter(n => n.slot === 'booking');
  assert.equal(bk.length, 2);
  assert.ok(bk.some(n => /đã xác nhận/.test(n.title) && n.booking.place_status === 'confirmed'));
  const rej = bk.find(n => n.booking.place_status === 'rejected');
  assert.match(rej.body, /Quán kín bàn giờ này/);
  assert.equal(n1.data.sent_today, 0, 'booking notes do not use the anti-fatigue cap');
  const n2 = await api(store, c, 'GET', '/notifications');
  assert.equal(n2.data.inbox.filter(n => n.slot === 'booking').length, 2, 'written once');
  const one = await api(store, c, 'GET', `/notifications/${rej.id}`);
  assert.equal(one.status, 200);
  assert.equal(one.data.booking.code, b2.data.code);
  assert.equal((await api(store, c, 'POST', `/notifications/${rej.id}/read`)).data.read_at != null, true);
  // Another user never sees them.
  const other = await login(store, '0933100002');
  assert.equal((await api(store, other, 'GET', '/notifications')).data.inbox.filter(n => n.slot === 'booking').length, 0);
  assert.equal((await api(store, other, 'GET', `/notifications/${rej.id}`)).status, 403);
});

test('M15: open status only from verified hours; the stop dish never recommended against the user allergy', async () => {
  const store = createInitialStore();
  const u = await login(store, '0933100003');
  const anon = await api(store, null, 'GET', '/tourism/trails');
  const t0 = anon.data.items.find(x => x.id === 'TRAIL-BH-1NGAY');
  for (const s of t0.stops) {
    assert.ok(['open', 'closed', 'unknown', 'stale'].includes(s.open_status));
    if (s.open_now) assert.equal(s.open_status, 'open');
    assert.equal(s.allergy_conflict, false, 'no profile → no conflict');
  }
  // Cơm tấm (DISH-102) has egg; a user allergic to egg gets a conflict + a real safe dish or none.
  assert.equal((await api(store, u, 'PUT', '/me/profile', { hard_allergies: ['egg'] })).status, 200);
  const r = await api(store, u, 'GET', '/tourism/trails/TRAIL-BH-1NGAY');
  assert.equal(r.status, 200);
  const trua = r.data.stops.find(s => s.dish_id === 'DISH-102');
  assert.equal(trua.allergy_conflict, true);
  assert.ok(trua.allergy_conflict_tags.includes('egg'));
  assert.ok(trua.allergen_tags.includes('egg'));
  if (trua.safe_alternative) {
    const place = store.places.find(p => p.id === trua.place_id);
    const item = place.menu.find(x => x.dish_id === trua.safe_alternative.dish_id);
    assert.ok(item && item.available === true, 'alternative comes from the real place menu');
    const d = await dishOf(store, trua.safe_alternative.dish_id);
    assert.ok(Array.isArray(d.allergen_tags) && !d.allergen_tags.includes('egg') && !/^DISH-DR/.test(d.id));
  }
  assert.equal(r.data.allergy_conflicts, r.data.stops.filter(s => s.allergy_conflict).length);
  assert.deepEqual(r.data.applied_allergies, ['egg']);
});

test('M16: phrase cards and the sample menu skip dishes that hit the user allergy; a pasted menu flags them', async () => {
  const store = createInitialStore();
  const u = await login(store, '0933100004');
  assert.equal((await api(store, u, 'PUT', '/me/profile', { hard_allergies: ['shrimp'] })).status, 200);
  const ph = await api(store, u, 'GET', '/translate/phrases', {}, 'lang=EN');
  assert.equal(ph.status, 200);
  const orders = ph.data.items.filter(p => p.kind === 'order' && p.dish_id);
  assert.ok(orders.length > 0);
  for (const o of orders) {
    const d = await dishOf(store, o.dish_id);
    assert.ok(Array.isArray(d.allergen_tags) && !d.allergen_tags.includes('shrimp') && !/^DISH-DR/.test(d.id), o.dish_id);
  }
  assert.ok(ph.data.items.some(p => p.id === 'my-allergies'));
  assert.ok(!ph.data.items.some(p => p.id === 'allergy-shrimp-peanut'), 'fixed example replaced by the user own card');

  const sample = await api(store, u, 'POST', '/translate/menu', { target_lang: 'EN' });
  assert.equal(sample.status, 200);
  assert.ok(sample.data.hidden_for_allergies > 0);
  assert.ok(sample.data.items.every(i => !i.user_allergy_conflict));
  assert.ok(sample.data.items.every(i => !(i.allergen_tags || []).includes('shrimp')));

  const pasted = await api(store, u, 'POST', '/translate/menu', { target_lang: 'EN', lines: ['Bún riêu cua tôm 40.000đ', 'Cơm chiên trứng 35.000đ'] });
  assert.equal(pasted.status, 200);
  const riêu = pasted.data.items[0];
  assert.equal(riêu.user_allergy_conflict, true);
  assert.match(riêu.user_allergy_warning_vi, /dị ứng của anh/);
  assert.equal(pasted.data.user_conflicts >= 1, true);
  // Anonymous: no profile, nothing hidden.
  const anon = await api(store, null, 'POST', '/translate/menu', { target_lang: 'EN' });
  assert.equal(anon.data.hidden_for_allergies, 0);
});

test('UI wiring: M13 shows the place answer, M8 booking note opens Đặt bàn, M15/M16 render conflicts', () => {
  const m13 = fs.readFileSync(new URL('../ui-design/src/live/m13.js', import.meta.url), 'utf8');
  assert.ok(!/Xác nhận tức thì/.test(m13), 'no instant-confirmation claim');
  assert.match(m13, /mine\.active/);
  assert.match(m13, /data-m13-place-status/);
  assert.match(m13, /placeInfo/);
  assert.match(m13, /window\.confirm\("Huỷ lượt đặt bàn/);
  const m8 = fs.readFileSync(new URL('../ui-design/src/live/m8.js', import.meta.url), 'utf8');
  assert.match(m8, /booking: "Đặt bàn"/);
  assert.match(m8, /goScreen\('M13-S01'\)/);
  const m15 = fs.readFileSync(new URL('../ui-design/src/live/m15.js', import.meta.url), 'utf8');
  assert.match(m15, /data-m15-conflict/);
  assert.match(m15, /Giờ chưa xác minh/);
  const m16 = fs.readFileSync(new URL('../ui-design/src/live/m16.js', import.meta.url), 'utf8');
  assert.match(m16, /data-m16-conflict/);
});

test('UI wiring: fresh re-fetch on entry for screens others change; header buttons labelled', () => {
  const rt = fs.readFileSync(new URL('../ui-design/src/product_runtime.js', import.meta.url), 'utf8');
  assert.match(rt, /async function revalidate\(id\)/);
  assert.match(rt, /screen\(id\)\?\.fresh\) revalidate\(id\)/);
  for (const [f, id] of [['m13', 'M13-S01'], ['m8', 'M8-S01'], ['m12', 'M12-S01'], ['m12', 'M12-S03']]) {
    const src = fs.readFileSync(new URL(`../ui-design/src/live/${f}.js`, import.meta.url), 'utf8');
    assert.match(src, new RegExp(`"${id}": \\{\\n\\s+fresh: true`), id);
  }
  const kit = fs.readFileSync(new URL('../ui-design/src/ui_kit.js', import.meta.url), 'utf8');
  assert.match(kit, /aria-label="Quay lại"/);
  assert.match(kit, /aria-label="Hỏi Măm"/);
  const m14 = fs.readFileSync(new URL('../ui-design/src/live/m14.js', import.meta.url), 'utf8');
  assert.match(m14, /P2\.dish\('/);
  assert.match(m14, /M14-S02 · \$\{d\.title\}/);
});
