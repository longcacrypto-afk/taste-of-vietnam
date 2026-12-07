// sweep-core 02/12: dị ứng lọc cứng mọi đường — a place menu (GET /places, /places/:id) never lists
// a dish with one of the caller's declared allergens, and ordering it is refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';

async function user(store, allergies) {
  const api = (m, p, body = {}, headers = {}) => handleApiRequest(store, m, p, new URLSearchParams(), body, headers);
  const phone = '09000099' + String(Math.floor(Math.random() * 90) + 10);
  const r = await api('POST', '/api/v1/auth/otp/request', { phone });
  const v = await api('POST', '/api/v1/auth/otp/verify', { phone, code: r.data.dev_code });
  const headers = { authorization: `Bearer ${v.data.access_token}` };
  const p = await api('GET', '/api/v1/me/profile', {}, headers);
  const put = await api('PUT', '/api/v1/me/profile', { ...p.data, hard_allergies: allergies }, headers);
  assert.equal(put.status, 200, JSON.stringify(put.data));
  return (m, path, body = {}) => api(m, path, body, headers);
}

test('fish-allergic user: no fish dish in any place menu, hidden count reported, order refused', async () => {
  const store = createInitialStore();
  const call = await user(store, ['fish']);
  const one = await call('GET', '/api/v1/places/PLACE-402');
  assert.equal(one.status, 200);
  assert.ok(!one.data.menu.some(m => m.dish_id === 'DISH-105'), 'Canh chua cá lóc hidden');
  assert.ok(one.data.allergy_hidden_count >= 1);
  const list = await call('GET', '/api/v1/places');
  const dishes = new Map(store.dishes.map(d => [d.id, d]));
  for (const p of list.data.items)
    for (const m of p.menu || []) assert.ok(!(dishes.get(m.dish_id)?.allergen_tags || []).includes('fish'), p.id + ' ' + m.dish_id);
  const order = await call('POST', '/api/v1/orders/redirect', { place_id: 'PLACE-402', dish_id: 'DISH-105', partner: 'grabfood' });
  assert.equal(order.status, 409);
});

test('no declared allergy: the full menu stays', async () => {
  const store = createInitialStore();
  const call = await user(store, []);
  const one = await call('GET', '/api/v1/places/PLACE-402');
  assert.ok(one.data.menu.some(m => m.dish_id === 'DISH-105'));
  assert.equal(one.data.allergy_hidden_count, undefined);
});

test('a dish opened directly names the caller\'s allergens it carries (no silent show)', async () => {
  const store = createInitialStore();
  const call = await user(store, ['fish']);
  const d = await call('GET', '/api/v1/dishes/DISH-105');
  assert.equal(d.status, 200);
  assert.deepEqual(d.data.allergy_conflict, ['fish']);
  const safe = await call('GET', '/api/v1/dishes/DISH-104');
  assert.equal(safe.data.allergy_conflict, undefined);
});
