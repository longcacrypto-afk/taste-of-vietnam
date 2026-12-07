// Recipes & cooking mode in PostgreSQL (docs/RECIPES_COOKING.md): migration 015, the
// fill-missing `npm run db:seed` path for a database seeded before the recipes existed
// (recipes + allergen union, idempotent, admin edits kept), recipe API, "đã nấu" log, removal.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createInitialStore } from '../../src/data/seed.js';
import { initRepository } from '../../src/db/repository.js';
import { seedCatalog } from '../../src/db/seedCatalog.js';
import { handleApiRequest } from '../../src/api/router.js';
import { DEMO_RECIPES } from '../../src/data/demoRecipesData.js';
import { DEMO_CATALOG_ROWS } from '../../src/data/demoCatalogData.js';
import { rawPool, skip, resetDatabase, TEST_DATABASE_URL } from './helpers.js';

let store, db;
const n = async (sql, p = []) => Number((await db.query(sql, p)).rows[0].n);
const api = (method, path, { query = {}, body = {}, headers = {} } = {}) => handleApiRequest(store, method, path, new URLSearchParams(query), body, headers);
const changes = fs.readFileSync(new URL('../../docs/data/demo-recipes-allergen-changes.csv', import.meta.url), 'utf8').trim().split('\n').slice(1)
  .map(l => l.split(',')).map(([id, , added]) => [id, added.split(';')]);

before(async () => {
  if (skip) return;
  await resetDatabase();
  db = rawPool();
  store = createInitialStore();
  await initRepository(store, { databaseUrl: TEST_DATABASE_URL, log: () => {} });
});
after(async () => { if (db) await db.end(); if (store?.repo) await store.repo.pool.end(); });

test('PG recipes: migration 015 adds dishes.recipe_meta; a fresh demo seed carries every recipe', { skip }, async () => {
  assert.equal(await n("SELECT COUNT(*) n FROM information_schema.columns WHERE table_name = 'dishes' AND column_name = 'recipe_meta'"), 1);
  const first = await seedCatalog(db, { log: () => {}, demo: true });
  assert.equal(first.demo_dishes, DEMO_CATALOG_ROWS.length);
  const ids = Object.keys(DEMO_RECIPES);
  assert.equal(await n("SELECT COUNT(*) n FROM dishes WHERE is_demo AND jsonb_array_length(recipe_steps) > 0"), ids.length);
  assert.equal(await n("SELECT COUNT(*) n FROM dishes WHERE is_demo AND recipe_meta->>'is_demo' = 'true'"), ids.length);
  const d = await store.repo.getDish('DISH-D059');
  assert.equal(d.base_servings, DEMO_RECIPES['DISH-D059'].base_servings);
  assert.equal(d.market_cost_base, DEMO_RECIPES['DISH-D059'].market_cost_base);
  assert.deepEqual(d.recipe_meta.source_urls, DEMO_RECIPES['DISH-D059'].source_urls);
  assert.equal((await store.repo.getDish('DISH-101')).recipe_meta, undefined, 'original rows have no recipe_meta');
});

test('PG recipes: npm run db:seed on an OLD database fills missing recipes + adds allergen flags, idempotently', { skip }, async () => {
  // Simulate a database seeded before the recipes: demo rows without steps/meta and the old flags.
  await db.query(`UPDATE dishes SET recipe_steps = '[]', recipe_meta = NULL, market_cost_base = NULL WHERE is_demo`);
  for (const [id, added] of changes) {
    await db.query('UPDATE dishes SET allergen_flags = ARRAY(SELECT unnest(allergen_flags) EXCEPT SELECT unnest($2::text[])) WHERE id = $1', [id, added]);
  }
  // An admin took one demo recipe over (still demo) and one row out of demo: both are kept.
  await db.query(`UPDATE dishes SET recipe_steps = '[{"step":1,"title":"Admin","text":"admin"}]' WHERE id = 'DISH-D002'`);
  await db.query(`UPDATE dishes SET is_demo = FALSE WHERE id = 'DISH-D003'`);
  const r = await seedCatalog(db, { log: () => {}, demo: true });
  assert.equal(r.demo_dishes, 0, 'insert-only: nothing duplicated');
  const expected = Object.keys(DEMO_RECIPES).filter(id => !['DISH-D002', 'DISH-D003'].includes(id)).length;
  assert.equal(r.demo_recipes_filled, expected);
  assert.equal(r.demo_allergens_added, changes.filter(([id]) => id !== 'DISH-D003').length);
  for (const [id, added] of changes) {
    const flags = (await db.query('SELECT allergen_flags FROM dishes WHERE id = $1', [id])).rows[0].allergen_flags;
    if (id === 'DISH-D003') assert.ok(!added.every(t => flags.includes(t)), 'non-demo row untouched');
    else for (const t of added) assert.ok(flags.includes(t), `${id} ${t}`);
    const row = DEMO_CATALOG_ROWS.find(x => x.id === id);
    if (id !== 'DISH-D003') for (const t of row.allergen_tags) assert.ok(flags.includes(t), `${id} keeps ${t}`);
  }
  assert.equal((await db.query("SELECT recipe_steps FROM dishes WHERE id = 'DISH-D002'")).rows[0].recipe_steps[0].title, 'Admin');
  assert.equal(await n("SELECT jsonb_array_length(recipe_steps) n FROM dishes WHERE id = 'DISH-D003'"), 0);
  const again = await seedCatalog(db, { log: () => {}, demo: true });
  assert.equal(again.demo_recipes_filled, 0); assert.equal(again.demo_allergens_added, 0); assert.equal(again.demo_dishes, 0);
  await db.query(`UPDATE dishes SET is_demo = TRUE WHERE id = 'DISH-D003'`);
});

test('PG recipes: allergy filter stays hard with the added flags (search + recipe conflicts)', { skip }, async () => {
  const g = await api('POST', '/api/v1/auth/guest');
  const headers = { authorization: `Bearer ${g.data.access_token}` };
  await api('PATCH', '/api/v1/me/profile', { body: { hard_allergies: ['shellfish'] }, headers });
  const list = await api('GET', '/api/v1/dishes', { query: { limit: '100', q: 'bún chả' }, headers });
  assert.ok(!list.data.items.some(d => d.id === 'DISH-D001'), 'bún chả (dầu hào → shellfish) filtered');
  const rec = await api('GET', '/api/v1/dishes/DISH-D001/recipe', { query: { servings: '5' }, headers });
  assert.equal(rec.status, 200); assert.deepEqual(rec.data.allergy_conflicts, ['shellfish']);
});

test('PG recipes: recipe API + "đã nấu" persisted; demo removal removes every demo recipe', { skip }, async () => {
  const g = await api('POST', '/api/v1/auth/guest');
  const headers = { authorization: `Bearer ${g.data.access_token}` };
  const r = await api('GET', '/api/v1/dishes/DISH-D059/recipe', { query: { servings: '4', start: '17:15' }, headers });
  assert.equal(r.status, 200); assert.equal(r.data.servings, 4); assert.equal(r.data.is_demo, true);
  assert.ok(r.data.timing.ready_at.time > '17:15'); assert.ok(r.data.sources[0].url.startsWith('https://'));
  const c = await api('POST', '/api/v1/dishes/DISH-D059/cooked', { body: { servings: 4 }, headers });
  assert.equal(c.status, 201);
  assert.equal(await n("SELECT COUNT(*) n FROM suggestion_history WHERE id = $1 AND action = 'eaten' AND place_id IS NULL", [c.data.recorded.id]), 1);
  assert.equal(await n("SELECT COUNT(*) n FROM module_records WHERE module = 'M2' AND kind = 'cook_log' AND NOT is_demo"), 1);
  assert.equal((await api('GET', '/api/v1/me/cooked', { headers })).data.streak_days, 1);
  await db.query('DELETE FROM place_dishes WHERE is_demo');
  await db.query('DELETE FROM dishes WHERE is_demo');
  assert.equal(await n("SELECT COUNT(*) n FROM dishes WHERE recipe_meta IS NOT NULL"), 0);
  assert.equal((await api('GET', '/api/v1/dishes/DISH-D059/recipe', { headers })).status, 404);
});
