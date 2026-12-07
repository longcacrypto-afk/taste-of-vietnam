// allergen-fix (12/2026): migration 019 adds the missing allergen flags (DISH-105 'fish' …) to a database
// seeded before the fix — only adds (existing flags kept, in order),
// running twice changes nothing, a fresh seed already has them. The Postgres repository also widens
// allergen_tags with recipe-implied allergens, so a stale row never reaches a fish-allergic user.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedCatalog } from '../../src/db/seedCatalog.js';
import { createInitialStore } from '../../src/data/seed.js';
import { demoCatalogDishes } from '../../src/data/demoCatalog.js';
import { handleApiRequest } from '../../src/api/router.js';
import { initRepository } from '../../src/db/repository.js';
import { skip, resetDatabase, rawPool, TEST_DATABASE_URL } from './helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sql19 = fs.readFileSync(path.join(here, '../../src/db/migrations/019_allergen_backfill.sql'), 'utf8');
const ADDED = Object.fromEntries([...sql19.matchAll(/\('(DISH-[\w]+)', ARRAY\[([^\]]*)\]::text\[\]\)/g)]
  .map(m => [m[1], [...m[2].matchAll(/'(\w+)'/g)].map(x => x[1])]));
const dataTags = new Map([...createInitialStore().dishes, ...demoCatalogDishes()].map(d => [d.id, d.allergen_tags]));
let db;
before(async () => { if (skip) return; await resetDatabase(); db = rawPool(); await seedCatalog(db, { log: () => {}, demo: true }); });
after(async () => { if (db) await db.end(); });
const flags = async () => Object.fromEntries((await db.query('SELECT id, allergen_flags FROM dishes ORDER BY id')).rows.map(r => [r.id, r.allergen_flags]));

test('019 lists the 11 dishes the audit fixed, with the seed values', { skip }, async () => {
  assert.equal(Object.keys(ADDED).length, 11);
  for (const [id, add] of Object.entries(ADDED)) for (const t of add) assert.ok(dataTags.get(id).includes(t), `${id} ${t} in the seed data`);
});

test('019 on a pre-fix database: only adds, keeps order and extra flags, idempotent', { skip }, async () => {
  const seeded = await flags();
  // Back to the pre-fix flags: the added ones removed.
  for (const [id, add] of Object.entries(ADDED)) {
    await db.query('UPDATE dishes SET allergen_flags = $2 WHERE id = $1', [id, seeded[id].filter(t => !add.includes(t))]);
  }
  await db.query(`UPDATE dishes SET allergen_flags = ARRAY['dairy','egg'] WHERE id = 'DISH-102'`);   // admin-entered extra flag
  const pre = await flags();
  assert.deepEqual(pre['DISH-105'], []);
  await db.query(sql19);
  const once = await flags();
  await db.query(sql19);
  assert.deepEqual(await flags(), once, 'second run changes nothing');
  assert.deepEqual(once['DISH-105'], ['fish']);
  assert.deepEqual(once['DISH-102'], ['dairy', 'egg', 'fish'], 'existing flags kept in order, missing appended');
  for (const [id, add] of Object.entries(ADDED)) {
    for (const t of pre[id]) assert.ok(once[id].includes(t), `${id} kept ${t}`);
    for (const t of add) assert.ok(once[id].includes(t), `${id} got ${t}`);
  }
  for (const id of Object.keys(once)) if (!ADDED[id]) assert.deepEqual(once[id], pre[id], `${id} untouched`);
});

test('fresh seed already has the flags (019 is a no-op there)', { skip }, async () => {
  await resetDatabase();
  await seedCatalog(db, { log: () => {}, demo: true });
  const fresh = await flags();
  await db.query(sql19);
  assert.deepEqual(await flags(), fresh);
  assert.deepEqual(fresh['DISH-105'], ['fish']);
});

test('Postgres guard: a stale row (DISH-105 flags {}) never reaches a fish-allergic user', { skip }, async () => {
  await db.query(`UPDATE dishes SET allergen_flags = '{}' WHERE id = 'DISH-105'`);
  const store = createInitialStore();
  await initRepository(store, { databaseUrl: TEST_DATABASE_URL, log: () => {} });
  try {
    assert.deepEqual((await store.repo.getDish('DISH-105')).allergen_tags, ['fish'], 'repository widens the stale row');
    const api = (m, p, body, qs = '', h = {}) => handleApiRequest(store, m, p, new URLSearchParams(qs), body, h);
    const g = await api('POST', '/api/v1/auth/guest');
    const h = { authorization: `Bearer ${g.data.access_token}` };
    assert.equal((await api('PUT', '/api/v1/me/profile', { hard_allergies: ['fish'] }, '', h)).status, 200);
    const seen = new Set();
    for (const [m, p, qs, body] of [['GET', '/api/v1/suggestions/today', 'meal_slot=lunch'], ['GET', '/api/v1/suggestions/today', 'meal_slot=dinner&mode=cook'],
      ['POST', '/api/v1/meal-plans/weekly', '', {}], ['GET', '/api/v1/meal-plans/weekly/options', 'slot=dinner'],
      ['POST', '/api/v1/chat', '', { query: 'Tối nay nấu canh chua cá lóc' }], ['GET', '/api/v1/fridge/suggestions', 'limit=12']]) {
      const r = await api(m, p, body, qs, h);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.data).slice(0, 160)}`);
      JSON.stringify(r.data).replace(/"(DISH-[\w-]+)"/g, (_, id) => seen.add(id));
    }
    assert.ok(seen.size > 0);
    assert.ok(!seen.has('DISH-105'), 'DISH-105 offered to a fish-allergic user');
    const fishy = (await db.query(`SELECT id FROM dishes WHERE 'fish' = ANY(allergen_flags)`)).rows.map(r => r.id).filter(id => seen.has(id));
    assert.deepEqual(fishy, []);
  } finally { await store.repo.pool.end(); }
});
