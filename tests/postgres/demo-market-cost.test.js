// Migration 017 (backlog-3): demo dishes seeded before the sourced price table get their
// ESTIMATED market_cost_base — only demo rows still NULL; re-running changes nothing; a cost an
// admin entered and the original catalogue are never touched; another base_servings is rescaled.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedCatalog } from '../../src/db/seedCatalog.js';
import { DEMO_RECIPES } from '../../src/data/demoRecipesData.js';
import { skip, resetDatabase, rawPool } from './helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sql17 = fs.readFileSync(path.join(here, '../../src/db/migrations/017_demo_market_cost.sql'), 'utf8');
const ids17 = [...sql17.matchAll(/\('(DISH-[\w]+)', \d+, \d+\)/g)].map(m => m[1]);
let db;
before(async () => {
  if (skip) return;
  await resetDatabase();
  db = rawPool();
  await seedCatalog(db, { log: () => {}, demo: true });
});
after(async () => { if (db) await db.end(); });

const snapshot = async () => (await db.query('SELECT id, market_cost_base, base_servings FROM dishes ORDER BY id')).rows;

test('017 fills demo costs only where NULL; running twice changes nothing', { skip }, async () => {
  assert.equal(ids17.length, 24);
  // A database seeded before backlog-3: these demo rows have no cost yet.
  await db.query('UPDATE dishes SET market_cost_base = NULL WHERE id = ANY($1)', [ids17]);
  await db.query("UPDATE dishes SET market_cost_base = 99000 WHERE id = 'DISH-D004'");          // admin-entered cost
  await db.query("UPDATE dishes SET base_servings = 4 WHERE id = 'DISH-D025'");                 // Bún bò Nam Bộ: 169 000/2 → 4 people
  await db.query("UPDATE dishes SET market_cost_base = NULL WHERE id = 'DISH-101'");            // original catalogue row
  await db.query("UPDATE dishes SET is_demo = FALSE, market_cost_base = NULL WHERE id = 'DISH-D005'"); // taken over by an admin
  await db.query(sql17);
  const once = await snapshot();
  await db.query(sql17);
  assert.deepEqual(await snapshot(), once, 'idempotent');
  const by = Object.fromEntries(once.map(r => [r.id, r]));
  assert.equal(by['DISH-D004'].market_cost_base, 99000, 'edited cost kept');
  assert.equal(by['DISH-D025'].market_cost_base, 338000, 'rescaled to the row\'s own servings');
  assert.equal(by['DISH-101'].market_cost_base, null, 'not a demo row');
  assert.equal(by['DISH-D005'].market_cost_base, null, 'no longer a demo row');
  for (const id of ids17.filter(x => !['DISH-D004', 'DISH-D025', 'DISH-D005'].includes(x))) {
    assert.equal(by[id].market_cost_base, DEMO_RECIPES[id].market_cost_base, id);
  }
});

test('fresh seed already carries the same costs (017 is a no-op there)', { skip }, async () => {
  await resetDatabase();
  await seedCatalog(db, { log: () => {}, demo: true });
  const before17 = await snapshot();
  await db.query(sql17);
  assert.deepEqual(await snapshot(), before17);
  const r = (await db.query("SELECT market_cost_base, base_servings FROM dishes WHERE id = 'DISH-D025'")).rows[0];
  assert.deepEqual(r, { market_cost_base: 169000, base_servings: 2 });
});
