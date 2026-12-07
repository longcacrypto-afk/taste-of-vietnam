// Migration 018 (backlog-3): the món rau/gỏi/luộc + canh added to the demo catalogue reach a
// database whose demo catalogue was seeded before them — with exactly the values the seed
// inserts; re-running changes nothing; a database without the demo catalogue gets nothing.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedCatalog } from '../../src/db/seedCatalog.js';
import { skip, resetDatabase, rawPool } from './helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sql18 = fs.readFileSync(path.join(here, '../../src/db/migrations/018_demo_vegetable_dishes.sql'), 'utf8');
const spec = JSON.parse(fs.readFileSync(path.join(here, '../../docs/data/demo-dishes-added.json'), 'utf8'));
const ids = spec.dishes.map(d => d.row.id);
const COLS = `id, name, unaccented_name, region, meal_slots, diet_flags, allergen_flags, spice_level, calories, estimated_price_vnd,
  ingredients, recipe_steps, description, tags, weather_fit, base_servings, is_soup, category, market_cost_base, prep_time_minutes,
  difficulty, recipe_meta, is_demo`;
let db;
before(async () => { if (skip) return; await resetDatabase(); db = rawPool(); });
after(async () => { if (db) await db.end(); });
const rows = async () => (await db.query(`SELECT ${COLS} FROM dishes WHERE id = ANY($1) ORDER BY id`, [ids])).rows;

test('018 does nothing on a database without the demo catalogue', { skip }, async () => {
  await db.query(sql18);
  assert.equal((await rows()).length, 0);
});

test('018 inserts the new demo dishes exactly as the seed does; idempotent; edits kept', { skip }, async () => {
  await seedCatalog(db, { log: () => {}, demo: true });
  const seeded = await rows();
  assert.equal(seeded.length, ids.length);
  assert.ok(seeded.every(r => r.is_demo && r.market_cost_base > 0 && r.recipe_steps.length > 0));
  // A database seeded before backlog-3: these rows are missing.
  await db.query('DELETE FROM dishes WHERE id = ANY($1)', [ids]);
  await db.query(sql18);
  assert.deepEqual(await rows(), seeded);
  await db.query(`UPDATE dishes SET description = 'admin edit' WHERE id = $1`, [ids[0]]);
  await db.query(sql18);
  const again = await rows();
  assert.equal(again.length, ids.length);
  assert.equal(again[0].description, 'admin edit');
});
