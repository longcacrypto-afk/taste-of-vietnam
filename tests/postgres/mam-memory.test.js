// Măm memory + eating history on PostgreSQL: facts survive a restart, users are isolated,
// "Xoá trí nhớ" clears and cuts off history, M2 cook_log rows (recipes branch contract)
// feed the eating history, account deletion removes everything. Provider disabled.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip, resetDatabase, TEST_DATABASE_URL } from './helpers.js';
import { createPool } from '../../src/db/connection.js';
import { PostgresRepository } from '../../src/db/repository.js';
import { createInitialStore } from '../../src/data/seed.js';
import { handleApiRequest } from '../../src/api/router.js';
import { resetLlmStatus } from '../../src/services/llmClient.js';
import { moduleStore } from '../../src/modules/moduleStore.js';

const q = () => new URLSearchParams();
const pgStore = pool => { const s = createInitialStore(); s.repo = new PostgresRepository(pool); return s; };
const chat = (store, s, query) => handleApiRequest(store, 'POST', '/api/v1/chat', q(), { query }, s.headers);
async function login(store, phone) {
  const r = await handleApiRequest(store, 'POST', '/api/v1/auth/otp/request', q(), { phone });
  const v = await handleApiRequest(store, 'POST', '/api/v1/auth/otp/verify', q(), { phone, code: r.data.dev_code });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  return { headers: { authorization: `Bearer ${v.data.access_token}` }, user: { id: v.data.user.id } };
}
const get = (store, s, p) => handleApiRequest(store, 'GET', p, q(), {}, s.headers);

test('Măm memory over Postgres: persisted, isolated, cleared, cook_log in eating history, deleted with the account', { skip }, async () => {
  const saved = process.env.LLM_DISABLED;
  process.env.LLM_DISABLED = 'true'; resetLlmStatus();
  await resetDatabase();
  const pool = createPool(TEST_DATABASE_URL);
  try {
    const store = pgStore(pool);
    const a = await login(store, '0922000001'), b = await login(store, '0922000002');
    const r = await chat(store, a, 'tôi tên Long, tôi ghét hành và đang giảm cân');
    assert.equal(r.data.kind, 'intro');
    await chat(store, b, 'mình thích bánh xèo lắm');
    // Restart: a new store reads the same rows.
    const store2 = pgStore(pool);
    const ma = (await get(store2, a, '/api/v1/chat/memory')).data;
    assert.deepEqual(ma.facts.map(f => f.label).sort(), ['Không thích: hành', 'Tên gọi: Long', 'Đang giảm cân'].sort());
    assert.ok(!(await get(store2, b, '/api/v1/chat/memory')).data.facts.some(f => /hành|Long/.test(f.label)));
    const rows = (await pool.query("SELECT owner_id, data FROM module_records WHERE module='M3' AND kind='memory'")).rows;
    assert.equal(rows.length, 2);
    assert.doesNotMatch(JSON.stringify(rows), /0922000001|\+84/);
    assert.match((await chat(store2, a, 'xin chào')).data.reply, /Long/);

    // Eating history: core feedback + an M2 cook_log written the way the recipes branch does.
    const dish = (await store2.repo.listDishes())[0];
    const place = (await store2.repo.listPlaces())[0];
    for (let i = 0; i < 2; i++) await handleApiRequest(store2, 'POST', '/api/v1/suggestions/feedback', q(), { dish_id: dish.id, place_id: place.id, action: 'eaten' }, a.headers);
    const histId = `hist-${Date.now()}-cook`;
    await store2.repo.addHistory(a.user.id, { id: histId, dish_id: dish.id, dish_name: dish.name, place_id: null, place_name: null, price_vnd: 60000, action: 'eaten', skip_reason: null, created_at: new Date().toISOString() });
    await moduleStore(store2.repo).insert({ module: 'M2', kind: 'cook_log', ownerId: a.user.id, data: { dish_id: dish.id, dish_name: dish.name, servings: 3, cooked_at: new Date().toISOString(), history_id: histId, est_cost_vnd: 90000, cost_is_estimate: true } });
    const h = (await get(store2, a, '/api/v1/me/eating-history')).data;
    assert.equal(h.items.filter(e => e.type === 'eaten').length, 2);
    const cooked = h.items.find(e => e.type === 'cooked');
    assert.equal(cooked.party_size, 3); assert.equal(cooked.spend_vnd, 90000); assert.equal(cooked.mode, 'cook');
    assert.equal(h.insights.meals_total, 3);
    assert.equal((await get(store2, b, '/api/v1/me/eating-history')).data.items.length, 0, 'isolated');
    const map = (await get(store2, a, '/api/v1/me/food-map')).data;
    assert.equal(map.items[0].place_id, place.id); assert.equal(map.items[0].visits, 2);

    // Clear memory: facts gone, history before the cut-off no longer used.
    assert.equal((await handleApiRequest(store2, 'DELETE', '/api/v1/chat/memory', q(), {}, a.headers)).status, 200);
    assert.equal((await get(store2, a, '/api/v1/chat/memory')).data.facts.length, 0);
    assert.equal((await get(store2, a, '/api/v1/me/eating-history')).data.items.length, 0);
    assert.ok((await get(store2, b, '/api/v1/chat/memory')).data.facts.length > 0);

    // Account deletion removes the memory row and the chat session.
    assert.equal((await handleApiRequest(store2, 'DELETE', '/api/v1/me', q(), {}, b.headers)).status, 200);
    const left = (await pool.query("SELECT count(*)::int AS n FROM module_records WHERE module='M3' AND owner_id=$1", [b.user.id])).rows[0].n;
    assert.equal(left, 0);
  } finally {
    await pool.end();
    if (saved === undefined) delete process.env.LLM_DISABLED; else process.env.LLM_DISABLED = saved;
    resetLlmStatus();
  }
});
