// Măm photo chat on PostgreSQL (demo catalogue): mocked vision provider, the daily image cap
// lives in the session row (survives a restart), nothing image-like is stored, confirmed
// ingredients give catalogue dishes only (allergy filter, no drinks), "Lưu vào tủ lạnh" = M18 rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip, resetDatabase, TEST_DATABASE_URL } from './helpers.js';
import { createPool } from '../../src/db/connection.js';
import { PostgresRepository } from '../../src/db/repository.js';
import { createInitialStore } from '../../src/data/seed.js';
import { handleApiRequest } from '../../src/api/router.js';
import { resetLlmStatus } from '../../src/services/llmClient.js';

const q = () => new URLSearchParams();
const pgStore = pool => { const s = createInitialStore(); s.repo = new PostgresRepository(pool); return s; };
const JPEG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(300, 9)]).toString('base64');
const ENV = ['SEED_DEMO_CATALOG', 'LLM_DISABLED', 'LLM_API_KEY', 'LLM_BASE_URL', 'MAM_IMAGE_DAILY_LIMIT', 'LLM_VISION_MODEL', 'LLM_RATE_PER_HOUR'];

test('Măm vision over Postgres: cap persisted, no image stored, catalogue-only dishes, fridge save', { skip }, async () => {
  const saved = Object.fromEntries(ENV.map(k => [k, process.env[k]]));
  Object.assign(process.env, { SEED_DEMO_CATALOG: 'true', LLM_API_KEY: 'sk-test', LLM_BASE_URL: 'https://llm.test/v1', MAM_IMAGE_DAILY_LIMIT: '3' });
  delete process.env.LLM_DISABLED; delete process.env.LLM_VISION_MODEL; delete process.env.LLM_RATE_PER_HOUR;
  resetLlmStatus();
  const realFetch = globalThis.fetch;
  let visionCalls = 0;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (!Array.isArray(body.messages[1].content)) return { ok: false, status: 503, text: async () => '{}' };
    visionCalls++;
    return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content:
      '{"type":"fridge","items":[{"name_vi":"Cà chua","qty_estimate":3,"unit":"quả"},{"name_vi":"Trứng gà","qty_estimate":4,"unit":"quả"},{"name_vi":"Tôm","qty_estimate":200,"unit":"g"}],"summary_vi":"Ngăn\nmát tủ lạnh"}' } }],
      usage: { prompt_tokens: 1300, completion_tokens: 90, total_tokens: 1390 } }) };
  };
  await resetDatabase();
  const pool = createPool(TEST_DATABASE_URL);
  try {
    const store = pgStore(pool);
    const g = await handleApiRequest(store, 'POST', '/api/v1/auth/guest', q());
    const h = { authorization: `Bearer ${g.data.access_token}` };
    await handleApiRequest(store, 'PUT', '/api/v1/me/profile', q(), { hard_allergies: ['shrimp', 'shellfish'] }, h);
    const r = await handleApiRequest(store, 'POST', '/api/v1/chat', q(), { query: 'tủ còn gì nấu được?', images: [JPEG, JPEG] }, h);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.vision.type, 'fridge');
    assert.deepEqual(r.data.vision.items.find(i => i.name_vi === 'Tôm').allergy, ['tôm', 'hải sản có vỏ']);
    // the cap is in the session row: a new store (restart) still counts 2 of 3
    const store2 = pgStore(pool);
    const over = await handleApiRequest(store2, 'POST', '/api/v1/chat', q(), { images: [JPEG, JPEG] }, h);
    assert.equal(over.status, 429); assert.equal(over.data.vision.used, 2);
    assert.equal(visionCalls, 1);
    const all = JSON.stringify((await pool.query('SELECT data FROM module_records')).rows);
    assert.doesNotMatch(all, /base64|data:image|\/9j\//, 'no image bytes anywhere in module_records');
    const sess = (await pool.query("SELECT data FROM module_records WHERE module='M3' AND kind='chat_session'")).rows[0].data;
    assert.equal(sess.image_count, 2); assert.equal(sess.turns.at(-1).vision_type, 'fridge'); assert.equal(sess.turns.at(-1).images, 2);
    // confirm → catalogue dishes, allergy filter, never drinks
    const items = r.data.vision.items.map(i => i.name_vi);
    const s = await handleApiRequest(store2, 'POST', '/api/v1/chat/ingredients', q(), { items }, h);
    assert.equal(s.status, 200);
    const dishes = new Map((await pool.query('SELECT id, category, allergen_flags FROM dishes')).rows.map(d => [d.id, d]));
    assert.ok(s.data.suggestions.length > 0);
    for (const x of s.data.suggestions) {
      const d = dishes.get(x.dish_id);
      assert.ok(d, `${x.dish_id} is a catalogue dish`);
      assert.notEqual(d.category, 'drink');
      assert.ok(!(d.allergen_flags || []).some(t => ['shrimp', 'shellfish', 'shrimp_paste'].includes(t)), x.dish_id);
    }
    // "Lưu vào tủ lạnh" uses the M18 API (what the chat button calls)
    for (const it of r.data.vision.items) {
      const f = await handleApiRequest(store2, 'POST', '/api/v1/fridge/inventory', q(), { name: it.name_vi, quantity: it.qty_estimate, unit: it.unit, compartment: 'chill' }, h);
      assert.equal(f.status, 201);
    }
    const fridge = (await pool.query("SELECT data FROM module_records WHERE module='M18' AND kind='item'")).rows.map(x => x.data.name);
    for (const n of items) assert.ok(fridge.includes(n), n);
  } finally {
    globalThis.fetch = realFetch;
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    resetLlmStatus();
    await pool.end();
  }
});
