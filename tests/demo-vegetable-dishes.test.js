// Backlog-3: món rau/gỏi/luộc + canh added to the demo catalogue (docs/data/demo-dishes-added.json,
// scripts/add-demo-dishes.mjs) — sourced recipe, tray role, sourced market cost, allergens from every
// ingredient, migration 018 carries them, and the catalogue/recipe copies agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEMO_CATALOG_ROWS } from '../src/data/demoCatalogData.js';
import { DEMO_RECIPES } from '../src/data/demoRecipesData.js';
import { roleOf } from '../src/modules/m11_mam.js';
import { estimateCost } from '../src/services/recipeScaler.js';
import { costSanity, COVERAGE_MIN } from '../src/services/marketCostSanity.js';
import { allergensForIngredient } from '../src/services/allergenLexicon.js';
import { rowLine } from '../scripts/add-demo-dishes.mjs';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const spec = JSON.parse(read('docs/data/demo-dishes-added.json'));
const prices = JSON.parse(read('docs/data/market-prices.json'));
const byId = Object.fromEntries(DEMO_CATALOG_ROWS.map(r => [r.id, r]));

test('10 new demo dishes: 7 rau/gỏi/luộc + 3 canh, each with a sourced recipe and an estimated market cost', () => {
  assert.equal(spec.dishes.length, 10);
  const roles = spec.dishes.map(s => roleOf(byId[s.row.id]));
  assert.equal(roles.filter(r => r === 'rau').length, 7);
  assert.equal(roles.filter(r => r === 'canh').length, 3);
  for (const s of spec.dishes) {
    const row = byId[s.row.id], rec = DEMO_RECIPES[s.row.id];
    assert.ok(row && rec, s.row.id);
    assert.equal(row.category, 'dish'); assert.equal(row.source_url, s.source_url);
    assert.deepEqual(rec.source_urls, [s.source_url]);
    assert.match(s.source_url, /^https:\/\//);
    assert.ok(rec.steps.length >= 4 && rec.ingredients.length >= 3, s.row.id);
    const e = estimateCost(rec.ingredients, prices);
    assert.equal(e.total, rec.market_cost_base, s.row.id);
    assert.ok(e.coverage >= COVERAGE_MIN, s.row.id);
    assert.ok(costSanity(row, e.total, rec.base_servings).ok, s.row.id);
    assert.equal(row.ref_price, Math.max(1000, Math.round(e.total / rec.base_servings / 1000) * 1000), 'ref_price = cost/person');
    assert.equal(row.price_basis, 'estimate');
    // Allergens: every ingredient the recipe names carries its tag (hard filter relies on it).
    for (const i of s.structured.ingredients) for (const t of allergensForIngredient(i.name)) assert.ok(row.allergen_tags.includes(t), `${row.name}: ${i.name} → ${t}`);
    assert.equal(row.is_soup, roleOf(row) === 'canh');
  }
  assert.ok(byId['DISH-D112'].allergen_tags.includes('peanut') && byId['DISH-D112'].allergen_tags.includes('shrimp'));
});

test('migration 018 inserts exactly the spec dishes, only into a seeded demo catalogue, idempotently', () => {
  const sql = read('src/db/migrations/018_demo_vegetable_dishes.sql');
  for (const s of spec.dishes) assert.match(sql, new RegExp(`\\('${s.row.id}', '${s.row.name}'`));
  assert.equal([...sql.matchAll(/\('DISH-D\d+', '/g)].length, spec.dishes.length);
  assert.match(sql, /WHERE EXISTS \(SELECT 1 FROM dishes WHERE is_demo\)/);
  assert.match(sql, /ON CONFLICT \(id\) DO NOTHING/);
});

test('data module lines keep the generator format', () => {
  const src = read('src/data/demoCatalogData.js');
  for (const r of DEMO_CATALOG_ROWS) assert.ok(src.includes(rowLine(r) + ',\n') || src.includes(rowLine(r) + '\n'), r.id);
});
