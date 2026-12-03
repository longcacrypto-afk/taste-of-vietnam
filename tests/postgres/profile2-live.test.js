// Hồ sơ đợt 2 over PostgreSQL: household allergies saved in users.profile apply to the next
// instance's suggestions; dislikes/kitchen/consent log persist; revoke-others holds across stores.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip, resetDatabase, TEST_DATABASE_URL } from './helpers.js';
import { createPool } from '../../src/db/connection.js';
import { PostgresRepository } from '../../src/db/repository.js';
import { createInitialStore } from '../../src/data/seed.js';
import { handleApiRequest } from '../../src/api/router.js';
import { effectiveAllergens } from '../../src/services/allergenLexicon.js';

test('Hồ sơ đợt 2 over Postgres: hộ ăn lọc cứng, không thích, bếp, lịch sử đồng ý, đăng xuất thiết bị khác', { skip }, async () => {
  await resetDatabase();
  const pool = createPool(TEST_DATABASE_URL);
  try {
    const fresh = () => { const s = createInitialStore(); s.repo = new PostgresRepository(pool); return s; };
    const call = (st, m, p, body, h) => handleApiRequest(st, m, p, new URLSearchParams(), body, h);
    const store = fresh();
    const req = await call(store, 'POST', '/api/v1/auth/otp/request', { phone: '0900000088' });
    const ver = await call(store, 'POST', '/api/v1/auth/otp/verify', { phone: '0900000088', code: req.data.dev_code });
    const h = { authorization: `Bearer ${ver.data.access_token}` };
    let r = await call(store, 'PATCH', '/api/v1/me/profile', {
      household: [{ id: 'hh-pg0001', name: 'Bà nội', age_group: 'senior', allergies: ['shrimp', 'shellfish', 'fish'], eats_with: true, allergy_consent: true }],
      disliked_ingredients: ['rau mùi'], dislike_mode: 'hard', cook_max_minutes: 45, cook_skill: 'home', kitchen_tools: ['steamer']
    }, h);
    assert.equal(r.status, 200);
    const prof = (await call(fresh(), 'GET', '/api/v1/me/profile', undefined, h)).data;
    assert.deepEqual([...prof.hard_allergies].sort(), ['fish', 'shellfish', 'shrimp']);
    assert.deepEqual(prof.self_allergies, []);
    assert.equal(prof.household[0].name, 'Bà nội');
    assert.equal(prof.consent_log.at(-1).purpose, 'household_health_data');
    assert.deepEqual(prof.kitchen_tools, ['steamer']);
    for (const path of ['/api/v1/suggestions/today', '/api/v1/suggestions/spin']) {
      const t = await call(fresh(), 'GET', path, undefined, h);
      assert.equal(t.status, 200, path);
      const list = path.endsWith('today') ? t.data.items.map(i => i.dish_id) : t.data.candidates.map(c => c.dish_id);
      const dishes = await new PostgresRepository(pool).listDishes();
      for (const id of list) assert.ok(!effectiveAllergens(dishes.find(d => d.id === id)).some(a => ['fish', 'shellfish', 'shrimp'].includes(a)), path + ' ' + id);
    }
    // revoke other sessions: the old token is refused by another instance too
    const second = await call(store, 'POST', '/api/v1/auth/otp/request', { phone: '0900000088' });
    const v2 = await call(store, 'POST', '/api/v1/auth/otp/verify', { phone: '0900000088', code: second.data.dev_code });
    const h2 = { authorization: `Bearer ${v2.data.access_token}` };
    await new Promise(res => setTimeout(res, 5));
    const rv = await call(fresh(), 'POST', '/api/v1/me/sessions/revoke-others', {}, h2);
    assert.equal(rv.status, 200);
    assert.equal((await call(fresh(), 'GET', '/api/v1/me/profile', undefined, h)).status, 401);
    const h3 = { authorization: `Bearer ${rv.data.access_token}` };
    const after = await call(fresh(), 'GET', '/api/v1/me/profile', undefined, h3);
    assert.equal(after.status, 200);
    assert.equal(after.data.household.length, 1); // revoke keeps the rest of the profile
    // export carries household + consent history
    const ex = await call(fresh(), 'GET', '/api/v1/me/export', undefined, h3);
    assert.ok(ex.data.profile.consent_log.length >= 1);
    assert.equal(ex.data.profile.household.length, 1);
  } finally { await pool.end(); }
});
