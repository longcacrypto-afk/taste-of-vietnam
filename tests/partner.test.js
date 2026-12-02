// "Đối tác quán" (partner, 12/2026): claim with evidence → admin approval → owner; 403 for every
// place the caller does not manage; new dishes need allergen labels and pass the existing hard
// allergy filter; owner opening hours decide "Đang mở" in suggestions; delivery links feed M5;
// promotions with an end date; bookings confirm/reject; review replies; real place statistics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { buildCandidates, placeEligibility } from '../src/services/candidatePipeline.js';
import { getPlaceOpenStatus } from '../src/services/placeHours.js';
import { eventsFor, shownPlaceIds } from '../src/services/placeStats.js';
import { login, loginMerchant, loginAdmin, guest } from './helpers/auth.js';

const q = (s = '') => new URLSearchParams(s);
const api = (store, who, method, path, body = {}, search = '') => handleApiRequest(store, method, '/api/v1' + path, q(search), body, who?.headers || {});
const vnDay = (plus = 0) => new Date(Date.now() + 7 * 3600000 + plus * 86400000).toISOString().slice(0, 10);
const EV = { contact_name: 'Nguyễn Thị Xuân', place_phone: '0251 3999 111' };   // = PLACE-403's catalogue phone
const STAFF = '0900000003';
const LONELY = '0900000019';   // merchant role from MERCHANT_PHONES, no place
process.env.MERCHANT_PHONES = [process.env.MERCHANT_PHONES, LONELY].filter(Boolean).join(',');

/** A normal account (not MERCHANT_PHONES) claims PLACE-403, the admin approves it. */
async function ownerOf403(store, phone = '0933000403') {
  const admin = await loginAdmin(store);
  const u = await login(store, phone);
  const c = await api(store, u, 'POST', '/merchant/claim', { place_id: 'PLACE-403', note: 'Tôi đứng tên quán', evidence: EV });
  assert.equal(c.status, 201, JSON.stringify(c.data));
  const ok = await api(store, admin, 'POST', `/merchant/admin/claims/${c.data.id}/approve`);
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  return { u, admin, claim: c.data };
}

test('claim: normal account → evidence → pending → admin approves → merchant owner of that place only', async () => {
  const store = createInitialStore();
  const admin = await loginAdmin(store);
  const u = await login(store, '0933000401');
  assert.equal(u.role, 'user');
  // Before: a normal account sees its claim state (200) but no owner API (403).
  const me = await api(store, u, 'GET', '/merchant/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.places.length, 0);
  assert.equal(me.data.can_claim, true);
  assert.ok(me.data.claim_rules);
  assert.equal((await api(store, u, 'GET', '/merchant/overview')).status, 403);
  // Search places to claim.
  const found = await api(store, u, 'GET', '/merchant/claimable', {}, 'q=bun bo');
  assert.equal(found.status, 200);
  assert.ok(found.data.items.some(p => p.id === 'PLACE-403'));
  assert.equal(found.data.items.find(p => p.id === 'PLACE-403').has_owner, false);
  // Evidence is required and validated.
  assert.equal((await api(store, u, 'POST', '/merchant/claim', { place_id: 'PLACE-403' })).status, 400);
  assert.equal((await api(store, u, 'POST', '/merchant/claim', { place_id: 'PLACE-403', evidence: { contact_name: 'Xuân' } })).status, 400);
  assert.equal((await api(store, u, 'POST', '/merchant/claim', { place_id: 'PLACE-403', evidence: { contact_name: 'Xuân', links: ['http://x.vn/a'] } })).status, 400);
  const c = await api(store, u, 'POST', '/merchant/claim', { place_id: 'PLACE-403', evidence: { ...EV, license_no: '47A8-000111', links: ['https://drive.google.com/file/d/abc'] } });
  assert.equal(c.status, 201);
  assert.equal(c.data.status, 'pending_review');
  assert.equal(c.data.checks.place_phone_matches, true);
  assert.equal(c.data.checks.place_has_owner, false);
  // The admin queue (unchanged API) shows the evidence inside the claim note.
  const queue = await api(store, admin, 'GET', '/merchant/admin/claims');
  const item = queue.data.items.find(i => i.id === c.data.id);
  assert.match(item.note, /SĐT quán khai: 02513999111 \(khớp/);
  assert.match(item.note, /GPKD: 47A8-000111/);
  // Still no access while pending; the claimant can withdraw and re-send.
  assert.equal((await api(store, u, 'GET', '/merchant/menu', {}, 'place_id=PLACE-403')).status, 403);
  const w = await api(store, u, 'DELETE', `/merchant/claims/${c.data.id}`);
  assert.equal(w.data.status, 'withdrawn');
  assert.equal((await api(store, u, 'DELETE', `/merchant/claims/${c.data.id}`)).status, 409);
  const c2 = await api(store, u, 'POST', '/merchant/claim', { place_id: 'PLACE-403', evidence: EV });
  assert.equal(c2.status, 201);
  const other = await login(store, '0933000499');
  assert.equal((await api(store, other, 'DELETE', `/merchant/claims/${c2.data.id}`)).status, 403);
  // Approve → the account becomes a merchant and owns PLACE-403 (and nothing else).
  const ok = await api(store, admin, 'POST', `/merchant/admin/claims/${c2.data.id}/approve`);
  assert.equal(ok.status, 200);
  const authMe = await api(store, u, 'GET', '/auth/me');
  assert.equal(authMe.data.role, 'merchant');
  const me2 = await api(store, u, 'GET', '/merchant/me');
  assert.deepEqual(me2.data.places.map(p => [p.id, p.role]), [['PLACE-403', 'owner']]);
  assert.equal(me2.data.claims.find(x => x.id === c2.data.id).status_label, 'Đã duyệt · bạn là chủ quán');
  assert.equal((await api(store, u, 'GET', '/merchant/overview', {}, 'place_id=PLACE-403')).status, 200);
  assert.equal((await api(store, u, 'GET', '/merchant/overview', {}, 'place_id=PLACE-401')).status, 403);
  // A guest session cannot claim.
  const g = await guest(store);
  assert.equal((await api(store, g, 'POST', '/merchant/claim', { place_id: 'PLACE-402', evidence: EV })).status, 403);
  assert.equal((await api(store, null, 'GET', '/merchant/me')).status, 401);
});

test('403: every owner API refuses customers, guests and owners of another place', async () => {
  const store = createInitialStore();
  const { u: owner403 } = await ownerOf403(store);
  const demo = await loginMerchant(store);                // owns PLACE-401 / PLACE-405 (demo)
  const customer = await login(store, '0933000777');
  const g = await guest(store);
  const GETS = ['/merchant/overview', '/merchant/menu', '/merchant/branches', '/merchant/bookings', '/merchant/reviews', '/merchant/stats',
    '/merchant/promotions', '/merchant/analytics', '/merchant/staff', '/merchant/places/PLACE-401', '/merchant/places/PLACE-401/photos', '/merchant/dishes'];
  for (const p of GETS) {
    assert.equal((await api(store, customer, 'GET', p, {}, 'place_id=PLACE-401')).status, 403, 'customer ' + p);
    assert.equal((await api(store, g, 'GET', p, {}, 'place_id=PLACE-401')).status, 403, 'guest ' + p);
    assert.equal((await api(store, null, 'GET', p, {}, 'place_id=PLACE-401')).status, 401, 'anonymous ' + p);
    if (p.includes('PLACE-401') || p === '/merchant/branches' || p === '/merchant/dishes') continue;
    assert.equal((await api(store, owner403, 'GET', p, {}, 'place_id=PLACE-401')).status, 403, 'other owner ' + p);
    assert.equal((await api(store, owner403, 'GET', p, {}, 'place_id=PLACE-403')).status, 200, 'own place ' + p);
  }
  assert.equal((await api(store, owner403, 'GET', '/merchant/places/PLACE-401')).status, 403);
  assert.equal((await api(store, owner403, 'PUT', '/merchant/places/PLACE-401', { hours_text: '06:00 – 22:00' })).status, 403);
  assert.equal((await api(store, owner403, 'POST', '/merchant/places/PLACE-401/photos', {})).status, 403);
  assert.equal((await api(store, owner403, 'POST', '/merchant/menu', { place_id: 'PLACE-401', name: 'Phở', price_vnd: 1, dish_id: 'DISH-101' })).status, 403);
  assert.equal((await api(store, owner403, 'PATCH', '/merchant/menu/M6-MENU-401-101', { price_vnd: 1 })).status, 403);
  assert.equal((await api(store, owner403, 'POST', '/merchant/reviews/REV-DEMO-401A/reply', { text: 'Cảm ơn' })).status, 403);
  assert.equal((await api(store, demo, 'POST', '/merchant/reviews/REV-DEMO-403A/reply', { text: 'Cảm ơn' })).status, 403);
  // Ads: the new owner only sees and acts on campaigns of its own place.
  const ads = await api(store, owner403, 'GET', '/ads/campaigns');
  assert.equal(ads.status, 200);
  assert.ok(ads.data.items.every(c => c.place_id === 'PLACE-403'));
  assert.equal((await api(store, owner403, 'GET', '/ads/campaigns/CMP-702/analytics')).status, 403, 'CMP-702 runs at PLACE-401');
  assert.equal((await api(store, customer, 'GET', '/ads/campaigns')).status, 403);
});

test('new dish: allergen labels are required; draft until reviewed; then the hard allergy filter runs on it', async () => {
  const store = createInitialStore();
  const { u, admin } = await ownerOf403(store);
  const base = { place_id: 'PLACE-403', name: 'Bún riêu cua đồng', price_vnd: 45000, meal_slots: ['lunch'] };
  const r0 = await api(store, u, 'POST', '/merchant/menu', base);
  assert.equal(r0.status, 400);
  assert.equal(r0.data.code, 'ALLERGENS_REQUIRED');
  assert.equal((await api(store, u, 'POST', '/merchant/menu', { ...base, allergen_tags: [] })).status, 400);
  assert.equal((await api(store, u, 'POST', '/merchant/menu', { ...base, allergen_tags: ['xyz'] })).status, 400);
  assert.equal((await api(store, u, 'POST', '/merchant/menu', { ...base, allergen_tags: ['egg'], no_allergens: true })).status, 400);
  // Declared "fish" only; the name says "cua" → shellfish is added (labels are only ever added).
  const r = await api(store, u, 'POST', '/merchant/menu', { ...base, allergen_tags: ['fish'], ingredients: ['bún', 'cua đồng', 'mắm tôm'] });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.status, 'pending_review');
  assert.equal(r.data.review_kind, 'new_dish');
  for (const t of ['fish', 'shellfish', 'shrimp_paste', 'shrimp']) assert.ok(r.data.allergen_tags.includes(t), t);
  const dishId = r.data.dish_id;
  const dish = store.dishes.find(d => d.id === dishId);
  assert.equal(dish.cms.status, 'draft');
  assert.equal(dish.safety_status, 'pending');
  assert.equal(dish.cms.merchant.place_id, 'PLACE-403');
  // Not public yet: customers never see it, the catalogue menu is untouched.
  assert.equal((await api(store, null, 'GET', `/dishes/${dishId}`)).status, 404);
  assert.ok(!store.places.find(p => p.id === 'PLACE-403').menu.some(m => m.dish_id === dishId));
  // M9 review publishes it (existing admin API: verify needs a recipe and a source).
  const ver = dish.cms.version;
  const upd = await api(store, admin, 'PUT', `/admin/dishes/${dishId}`, { version: ver, reason: 'Bổ sung công thức quán',
    steps: [{ title: 'Nấu riêu cua, chan bún' }], ingredients: [{ name: 'cua đồng', amount: 200, unit: 'g' }, { name: 'mắm tôm', amount: 10, unit: 'g' }] });
  assert.equal(upd.status, 200, JSON.stringify(upd.data));
  const v = await api(store, admin, 'POST', `/admin/dishes/${dishId}/verify`, { version: upd.data.cms.version, allergen_verified: true, diet_verified: true, evidence: 'Đối chiếu với chủ quán', reason: 'Duyệt' });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  const pub = await api(store, admin, 'POST', `/admin/dishes/${dishId}/publish`, { version: v.data.cms.version, reason: 'Xuất bản' });
  assert.equal(pub.status, 200, JSON.stringify(pub.data));
  // The owner's menu notices the review and puts the item on the app's menu.
  const menu = await api(store, u, 'GET', '/merchant/menu', {}, 'place_id=PLACE-403');
  const it = menu.data.items.find(i => i.dish_id === dishId);
  assert.equal(it.status, 'published');
  assert.equal(it.on_recommendations, true);
  assert.deepEqual(store.places.find(p => p.id === 'PLACE-403').menu.find(m => m.dish_id === dishId), { dish_id: dishId, name: 'Bún riêu cua đồng', price: 45000, available: true });
  // Hard allergy filter (the same buildCandidates every suggestion path uses).
  const pick = allergies => buildCandidates({ ...store, userProfile: { ...store.userProfile, hard_allergies: allergies, diet_mode: 'balanced' } },
    { mode: 'eat_out', meal_slot: 'lunch', budget_min: 0, budget_max: 100000 }).candidates.map(c => c.dish_id);
  assert.ok(pick([]).includes(dishId), 'shown to someone without allergies');
  assert.ok(!pick(['shellfish']).includes(dishId), 'hidden for shellfish (inferred label)');
  assert.ok(!pick(['fish']).includes(dishId), 'hidden for fish (declared label)');
  // Hide the item → off the app's menu.
  const hide = await api(store, u, 'PATCH', `/merchant/menu/${it.id}`, { hidden: true });
  assert.equal(hide.status, 200);
  assert.equal(store.places.find(p => p.id === 'PLACE-403').menu.find(m => m.dish_id === dishId).available, false);
  assert.ok(!pick([]).includes(dishId));
});

test('catalogue dish: owner links a library dish with a price → on the app menu; a second item for the same dish stays portal-only', async () => {
  const store = createInitialStore();
  const { u } = await ownerOf403(store);
  const s = await api(store, u, 'GET', '/merchant/dishes', {}, 'q=banh xeo&place_id=PLACE-403');
  assert.equal(s.status, 200);
  const bx = s.data.items.find(d => d.id === 'DISH-109');
  assert.ok(bx && Array.isArray(bx.allergen_tags));
  assert.equal((await api(store, u, 'POST', '/merchant/menu', { place_id: 'PLACE-403', name: 'X', price_vnd: 1, dish_id: 'DISH-NOPE' })).status, 400);
  const a = await api(store, u, 'POST', '/merchant/menu', { place_id: 'PLACE-403', name: 'Bánh xèo tôm thịt', price_vnd: 60000, dish_id: 'DISH-109' });
  assert.equal(a.status, 201);
  assert.equal(a.data.linked_to_suggestions, true);
  assert.equal(store.places.find(p => p.id === 'PLACE-403').menu.find(m => m.dish_id === 'DISH-109').price, 60000);
  const b = await api(store, u, 'POST', '/merchant/menu', { place_id: 'PLACE-403', name: 'Bánh xèo size lớn', price_vnd: 80000, dish_id: 'DISH-109' });
  assert.equal(b.data.linked_to_suggestions, false);
  assert.equal(store.places.find(p => p.id === 'PLACE-403').menu.find(m => m.dish_id === 'DISH-109').price, 60000);
  const p = await api(store, u, 'PATCH', `/merchant/menu/${a.data.id}`, { price_vnd: 65000 });
  assert.equal(p.data.synced_to_catalogue, true);
  assert.equal(store.places.find(x => x.id === 'PLACE-403').menu.find(m => m.dish_id === 'DISH-109').price, 65000);
});

test('opening hours from the owner decide "Đang mở" and suggestion eligibility', async () => {
  const store = createInitialStore();
  const { u } = await ownerOf403(store);
  const place = () => store.places.find(p => p.id === 'PLACE-403');
  assert.equal(getPlaceOpenStatus(place()).status, 'unknown', 'seed place has no verified hours');
  const today = new Date(Date.now() + 7 * 3600000).getUTCDay();
  const allDay = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [['00:00', '24:00']]]));
  assert.equal((await api(store, u, 'PUT', '/merchant/places/PLACE-403', { hours: { weekly: { ...allDay, 3: [['25:00', '26:00']] } } })).status, 400);
  assert.equal((await api(store, u, 'PUT', '/merchant/places/PLACE-403', { hours: { weekly: { 1: [['06:00', '22:00']] } } })).status, 400, '7 days needed');
  assert.equal((await api(store, u, 'PUT', '/merchant/places/PLACE-403', { hours_text: '06:00 – 22:00', closed_days: [0, 1, 2, 3, 4, 5, 6] })).status, 400);
  const open = await api(store, u, 'PUT', '/merchant/places/PLACE-403', { hours: { weekly: allDay } });
  assert.equal(open.status, 200, JSON.stringify(open.data));
  assert.equal(open.data.hours_applied, true);
  assert.equal(open.data.open_status.status, 'open');
  assert.equal(getPlaceOpenStatus(place()).label, 'Đang mở');
  assert.equal(placeEligibility(place()), true);
  const view = await api(store, null, 'GET', '/places/PLACE-403');
  assert.equal(view.data.open_status?.status ?? getPlaceOpenStatus(place()).status, 'open');
  // Closed today (yesterday ends at 24:00, no overnight spill) → closed, out of suggestions.
  const closed = await api(store, u, 'PUT', '/merchant/places/PLACE-403', { hours: { weekly: { ...allDay, [today]: [] } } });
  assert.equal(closed.data.open_status.status, 'closed');
  assert.equal(placeEligibility(place()), false);
  const pick = buildCandidates({ ...store, userProfile: { ...store.userProfile, hard_allergies: [] } },
    { mode: 'eat_out', meal_slot: 'lunch', budget_min: 0, budget_max: 200000 });
  assert.ok(pick.candidates.every(c => c.nearest_place?.place_id !== 'PLACE-403' && !(c.open_places || []).some(p => p.place_id === 'PLACE-403')));
  // A manager may set hours; staff may not.
  const staffAdd = await api(store, u, 'POST', '/merchant/staff', { place_id: 'PLACE-403', name: 'Thu ngân', phone: '0933000555', role: 'staff' });
  assert.equal(staffAdd.status, 201);
  const st = await login(store, '0933000555');
  await api(store, st, 'GET', '/merchant/me');
  assert.equal((await api(store, st, 'PUT', '/merchant/places/PLACE-403', { hours: { weekly: allDay } })).status, 403);
});

test('delivery links: https on the partner domain, not the home page; saved links open M5 ordering', async () => {
  const store = createInitialStore();
  const { u } = await ownerOf403(store);
  for (const bad of ['http://food.grab.com/vn/vi/restaurant/x', 'https://food.grab.com/', 'https://grab.evil.com/vn/x', 'https://food.grab.com:8443/vn/x', 'javascript:alert(1)'])
    assert.equal((await api(store, u, 'PUT', '/merchant/places/PLACE-403', { links: { grabfood: bad } })).status, 400, bad);
  assert.equal((await api(store, u, 'PUT', '/merchant/places/PLACE-403', { links: { shopeefood: 'https://food.grab.com/vn/x' } })).status, 400, 'host per partner');
  const ok = await api(store, u, 'PUT', '/merchant/places/PLACE-403', { links: { grabfood: 'https://food.grab.com/vn/vi/restaurant/bun-bo-o-xuan-moi', shopeefood: '' } });
  assert.equal(ok.status, 200);
  const core = store.places.find(p => p.id === 'PLACE-403');
  assert.equal(core.links.grabfood, 'https://food.grab.com/vn/vi/restaurant/bun-bo-o-xuan-moi');
  assert.equal(core.links.shopeefood, undefined, 'empty removes the link');
  const cust = await login(store, '0933000888');
  const r = await api(store, cust, 'POST', '/orders/redirect', { place_id: 'PLACE-403', dish_id: 'DISH-103', partner: 'grabfood' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.match(r.data.target_deeplink || r.data.redirect_url || JSON.stringify(r.data), /bun-bo-o-xuan-moi/);
});

test('promotions have an end date; expired ones cannot be switched back on', async () => {
  const store = createInitialStore();
  const m = await loginMerchant(store);
  const post = b => api(store, m, 'POST', '/merchant/promotions', { title: 'Giảm 10% bữa trưa', discount_pct: 10, ...b });
  assert.equal((await post({})).status, 400, 'no end date');
  assert.equal((await post({ valid_until: vnDay(-1) })).status, 400, 'end in the past');
  assert.equal((await post({ valid_from: vnDay(5), valid_until: vnDay(2) })).status, 400);
  assert.equal((await post({ valid_until: vnDay(400) })).status, 400, 'max 180 days');
  const later = await post({ valid_from: vnDay(3), valid_until: vnDay(10) });
  assert.equal(later.status, 200);
  assert.equal(later.data.state, 'scheduled');
  const now = await post({ valid_until: vnDay(7) });
  assert.equal(now.data.state, 'running');
  assert.match(now.data.period_label, /→/);
  // Expire it (as if the end date passed) → "Hết hạn"; reactivation refused until extended.
  const rec = store.moduleRecords.find(r => r.id === now.data.id);
  rec.data.valid_from = vnDay(-10); rec.data.valid_until = vnDay(-1); rec.data.active = false;
  const list = await api(store, m, 'GET', '/merchant/promotions');
  assert.equal(list.data.promotions.find(p => p.id === now.data.id).state, 'expired');
  assert.equal((await api(store, m, 'PATCH', `/merchant/promotions/${now.data.id}`, { active: true })).status, 409);
  const ext = await api(store, m, 'PATCH', `/merchant/promotions/${now.data.id}`, { valid_until: vnDay(5), active: true });
  assert.equal(ext.status, 200);
  assert.equal(ext.data.state, 'running');
});

test('bookings: the place confirms or rejects (table released, customer sees it); staff may answer; other places 403', async () => {
  const store = createInitialStore();
  const m = await loginMerchant(store);
  const date = vnDay(1);
  const c1 = await login(store, '0933100001'), c2 = await login(store, '0933100002');
  const b1 = await api(store, c1, 'POST', '/bookings', { place_id: 'PLACE-401', date, time: '18:00', party_size: 4, note: 'Có em bé' });
  const b2 = await api(store, c2, 'POST', '/bookings', { place_id: 'PLACE-401', date, time: '18:00', party_size: 2 });
  assert.equal(b1.status, 200); assert.equal(b2.status, 200);
  assert.equal(b1.data.place_status, 'pending');
  const slots = async () => (await api(store, c1, 'GET', '/bookings/slots', {}, `place_id=PLACE-401&date=${date}`)).data.slots.find(s => s.time === '18:00').remaining_tables;
  const before = await slots();
  const list = await api(store, m, 'GET', '/merchant/bookings', {}, 'place_id=PLACE-401');
  assert.equal(list.status, 200);
  assert.equal(list.data.counts.waiting, 2);
  assert.ok(!JSON.stringify(list.data).includes('933100001'), 'customer phone masked');
  assert.ok(list.data.items.every(b => !('owner_id' in b)));
  const ok = await api(store, m, 'POST', `/merchant/bookings/${b1.data.id}/confirm`);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.place_status, 'confirmed');
  assert.equal((await api(store, c1, 'GET', `/bookings/${b1.data.id}`)).data.place_status_label, 'Quán đã xác nhận');
  assert.equal((await api(store, m, 'POST', `/merchant/bookings/${b2.data.id}/reject`, { reason: '' })).status, 400);
  const staff = await login(store, STAFF);
  await api(store, staff, 'GET', '/merchant/me');
  const rej = await api(store, staff, 'POST', `/merchant/bookings/${b2.data.id}/reject`, { reason: 'Quán kín bàn giờ này' });
  assert.equal(rej.status, 200, JSON.stringify(rej.data));
  assert.equal(rej.data.status, 'rejected_by_place');
  assert.equal(await slots(), before + 1, 'table released');
  const seen = await api(store, c2, 'GET', `/bookings/${b2.data.id}`);
  assert.equal(seen.data.place_status, 'rejected');
  assert.equal(seen.data.place_reason, 'Quán kín bàn giờ này');
  assert.equal(seen.data.is_upcoming, false);
  assert.equal((await api(store, c2, 'DELETE', `/bookings/${b2.data.id}`)).status, 409);
  assert.equal((await api(store, m, 'POST', `/merchant/bookings/${b2.data.id}/confirm`)).status, 409);
  // Another place's owner and a customer cannot touch it.
  const { u: o403 } = await ownerOf403(store);
  assert.equal((await api(store, o403, 'POST', `/merchant/bookings/${b1.data.id}/reject`, { reason: 'abc' })).status, 403);
  assert.equal((await api(store, c1, 'POST', `/merchant/bookings/${b1.data.id}/confirm`)).status, 403);
});

test('reviews: owner/manager replies, the public review list shows it; staff cannot reply', async () => {
  const store = createInitialStore();
  const m = await loginMerchant(store);
  const list = await api(store, m, 'GET', '/merchant/reviews', {}, 'place_id=PLACE-401');
  assert.equal(list.status, 200);
  assert.ok(list.data.items.length >= 2);
  assert.equal(list.data.can_reply, true);
  const id = list.data.items[0].id;
  assert.equal((await api(store, m, 'POST', `/merchant/reviews/${id}/reply`, { text: 'a' })).status, 400);
  const r = await api(store, m, 'POST', `/merchant/reviews/${id}/reply`, { text: 'Cảm ơn anh chị đã ghé quán!' });
  assert.equal(r.status, 200);
  const pub = await api(store, null, 'GET', '/places/PLACE-401/reviews');
  const shown = pub.data.items.find(x => x.id === id);
  assert.equal(shown.reply.text, 'Cảm ơn anh chị đã ghé quán!');
  assert.equal(shown.reply.label, 'Phản hồi của quán');
  const staff = await login(store, STAFF);
  await api(store, staff, 'GET', '/merchant/me');
  assert.equal((await api(store, staff, 'POST', `/merchant/reviews/${id}/reply`, { text: 'Sửa lời' })).status, 403);
  const del = await api(store, m, 'DELETE', `/merchant/reviews/${id}/reply`);
  assert.equal(del.data.reply, null);
  assert.equal((await api(store, null, 'GET', '/places/PLACE-401/reviews')).data.items.find(x => x.id === id).reply, null);
});

test('statistics are real: empty says empty; views, suggestion impressions, saves and bookings are counted', async () => {
  const store = createInitialStore();
  const { u } = await ownerOf403(store);
  const s0 = await api(store, u, 'GET', '/merchant/stats', {}, 'place_id=PLACE-403');
  assert.equal(s0.status, 200);
  assert.equal(s0.data.empty, true);
  assert.match(s0.data.message, /Chưa có/);
  assert.equal(s0.data.is_demo, false);
  assert.equal(s0.data.daily.length, 7);
  const cust = await login(store, '0933200001');
  await api(store, cust, 'GET', '/places/PLACE-403');
  await api(store, null, 'GET', '/places/PLACE-403');
  await api(store, null, 'GET', '/places/PLACE-NOPE');
  const fb = await api(store, cust, 'POST', '/suggestions/feedback', { dish_id: 'DISH-103', place_id: 'PLACE-403', action: 'liked' });
  assert.equal(fb.status, 200);
  await api(store, cust, 'POST', '/suggestions/feedback', { dish_id: 'DISH-103', place_id: 'PLACE-403', action: 'eaten' });
  await api(store, cust, 'POST', '/bookings', { place_id: 'PLACE-403', date: vnDay(2), time: '12:00', party_size: 2 });
  const today = await api(store, null, 'GET', '/suggestions/today', {}, 'mode=eat_out');
  const shown403 = (today.data.items || []).filter(i => i.nearest_place?.place_id === 'PLACE-403').length > 0;
  const s1 = await api(store, u, 'GET', '/merchant/stats', {}, 'place_id=PLACE-403&days=30');
  assert.equal(s1.data.days, 30);
  assert.equal(s1.data.totals.views, 2);
  assert.equal(s1.data.totals.saves, 1);
  assert.equal(s1.data.totals.bookings, 1);
  assert.equal(s1.data.totals.impressions, shown403 ? 1 : 0);
  assert.equal(s1.data.empty, false);
  assert.equal(s1.data.daily.at(-1).views, 2);
  // Pure helpers.
  assert.deepEqual([...shownPlaceIds({ items: [{ nearest_place: { place_id: 'P1' } }, { nearest_place: { place_id: 'P1' } }, { x: { nearest_place: { place_id: 'P2' } } }] })], ['P1', 'P2']);
  assert.deepEqual(eventsFor('GET', '/api/v1/places/P1', {}, { status: 404, data: {} }), []);
  assert.deepEqual(eventsFor('POST', '/api/v1/suggestions/feedback', {}, { status: 200, data: { recorded: { action: 'eaten', place_id: 'P1' } } }), []);
});

test('photos: owner uploads (pending review, owner-only), size/type/limit checks', async () => {
  const store = createInitialStore();
  const { u } = await ownerOf403(store);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  assert.equal((await api(store, u, 'POST', '/merchant/places/PLACE-403/photos', { data_url: png })).status, 400, 'rights confirmation');
  assert.equal((await api(store, u, 'POST', '/merchant/places/PLACE-403/photos', { data_url: 'data:text/html;base64,PGI+', rights_confirmed: true })).status, 400);
  assert.equal((await api(store, u, 'POST', '/merchant/places/PLACE-403/photos', { data_url: 'data:image/png;base64,' + 'A'.repeat(700001), rights_confirmed: true })).status, 413);
  const ids = [];
  for (let i = 0; i < 6; i++) {
    const r = await api(store, u, 'POST', '/merchant/places/PLACE-403/photos', { data_url: png, caption: 'Mặt tiền ' + i, rights_confirmed: true });
    assert.equal(r.status, 201);
    assert.equal(r.data.status, 'pending_review');
    ids.push(r.data.id);
  }
  assert.equal((await api(store, u, 'POST', '/merchant/places/PLACE-403/photos', { data_url: png, rights_confirmed: true })).status, 409);
  const m = await loginMerchant(store);
  assert.equal((await api(store, m, 'DELETE', `/merchant/photos/${ids[0]}`)).status, 403);
  assert.equal((await api(store, u, 'DELETE', `/merchant/photos/${ids[0]}`)).status, 200);
  assert.equal((await api(store, u, 'GET', '/merchant/places/PLACE-403/photos')).data.items.length, 5);
});

test('ads: an owner with an approved place promotes its own dish; submit waits for admin review (Tài trợ, ≤1/3)', async () => {
  const store = createInitialStore();
  const { u, admin } = await ownerOf403(store);
  const b = await api(store, u, 'GET', '/ads/campaigns/builder');
  assert.equal(b.status, 200);
  assert.ok(b.data.dishes.length > 0);
  assert.ok(b.data.dishes.every(d => d.place_id === 'PLACE-403'));
  assert.equal(b.data.account.is_demo, false);
  const sub = await api(store, u, 'POST', '/ads/campaigns/builder/submit', { dish_id: 'DISH-103', place_id: 'PLACE-403', plan: 'ctx30', meal_slots: ['lunch'], weather: ['any'], radius_m: 3000 });
  assert.equal(sub.status, 201, JSON.stringify(sub.data));
  assert.equal(sub.data.campaign.status, 'pending_review');
  assert.equal(sub.data.campaign.badge_label, 'Tài trợ');
  // A merchant without a place has nothing to promote.
  const lonely = await login(store, LONELY);
  assert.equal(lonely.role, 'merchant');
  const la = await api(store, lonely, 'GET', '/ads/campaigns');
  assert.equal(la.status, 200);
  assert.equal(la.data.items.length, 0, 'no demo campaigns of other places');
  assert.equal(la.data.account.no_place, true);
  assert.equal((await api(store, lonely, 'GET', '/ads/campaigns/builder')).data.dishes.length, 0);
  const mod = await api(store, admin, 'POST', `/admin/ads/${sub.data.campaign.id}/moderate`, { decision: 'active', reason: 'Đạt tiêu chí' });
  assert.equal(mod.status, 200, JSON.stringify(mod.data));
  const today = await api(store, null, 'GET', '/suggestions/today', {}, 'mode=eat_out');
  const items = today.data.items || [];
  const sponsored = items.filter(i => i.is_sponsored);
  assert.ok(sponsored.length <= Math.floor(items.length / 3) || sponsored.length <= 1);
  assert.ok(sponsored.every(i => i.badge_label === 'Tài trợ'));
});
