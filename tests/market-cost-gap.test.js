// Dishes with a recipe but no market cost (market_cost_base NULL): the cost is never invented.
// Budget paths keep excluding them; fridge paths (allow_unpriced_recipe) let them through,
// labelled "chưa có giá đi chợ", ranked below priced dishes, price null.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createInitialStore } from '../src/data/seed.js';
import { buildCandidates, UNPRICED_LABEL } from '../src/services/candidatePipeline.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest } from './helpers/auth.js';

const q = (s = '') => new URLSearchParams(s);
function cookStore() {
  const store = createInitialStore();
  store.places = [];
  store.userProfile = { ...store.userProfile, hard_allergies: [], diet_mode: 'balanced' };
  store.suggestionHistory = [];
  return store;
}

test('unpriced recipe: excluded by default (budget paths), allowed with label when opted in', () => {
  const store = cookStore();
  const d110 = store.dishes.find(d => d.id === 'DISH-110');
  d110.market_cost_base = null;
  const strict = buildCandidates(store, { mode: 'cook', meal_slot: 'lunch', budget_min: 0, budget_max: 100000000 });
  assert.ok(!strict.candidates.some(c => c.dish_id === 'DISH-110'), 'no cost → not a priced home recipe');
  const open = buildCandidates(store, { mode: 'cook', meal_slot: 'lunch', budget_min: 0, budget_max: 100000000, allow_unpriced_recipe: true });
  const c = open.candidates.find(x => x.dish_id === 'DISH-110');
  assert.ok(c, 'DISH-110 passes with allow_unpriced_recipe');
  assert.equal(c.price_vnd, null, 'cost never invented');
  assert.equal(c.market_cost_known, false);
  assert.equal(c.market_cost_label, UNPRICED_LABEL);
  assert.equal(UNPRICED_LABEL, 'chưa có giá đi chợ');
  for (const x of open.candidates.filter(x => x.dish_id !== 'DISH-110')) assert.notEqual(x.market_cost_known, false);
  // Allergy hard filter still applies to unpriced dishes.
  store.userProfile.hard_allergies = ['fish'];
  const safe = buildCandidates(store, { mode: 'cook', meal_slot: 'lunch', budget_min: 0, budget_max: 100000000, allow_unpriced_recipe: true });
  assert.ok(!safe.candidates.some(x => x.dish_id === 'DISH-110'));
});

test('M18 use_soon: unpriced dish with an expiring ingredient shows the label', async () => {
  const store = cookStore();
  const fish = store.dishes.find(d => d.id === 'DISH-110');
  fish.market_cost_base = null;
  const a = await guest(store);
  await handleApiRequest(store, 'POST', '/api/v1/fridge/items', q(), { name: 'Cá lóc', quantity: 1, unit: 'con', compartment: 'chill', expires_in_days: 1 }, a.headers);
  const inv = await handleApiRequest(store, 'GET', '/api/v1/fridge/inventory', q(), undefined, a.headers);
  const s = inv.data.use_soon.items.find(x => x.dish_id === 'DISH-110');
  assert.ok(s, 'Canh chua cá lóc suggested from expiring fish');
  assert.equal(s.market_cost_known, false);
  assert.equal(s.market_cost_label, 'chưa có giá đi chợ');
});

test('migration 016 backfills DISH-1xx market_cost_base from seed.js, only where NULL', () => {
  const sql = fs.readFileSync(new URL('../src/db/migrations/016_market_cost_backfill.sql', import.meta.url), 'utf8');
  const seed = createInitialStore();
  for (const d of seed.dishes.filter(x => /^DISH-1\d\d$/.test(x.id))) {
    assert.match(sql, new RegExp(`\\('${d.id}', ${d.market_cost_base}, ${d.base_servings}\\)`), d.id);
  }
  assert.match(sql, /market_cost_base IS NULL/);
});

test('UI M18 use_soon row shows "chưa có giá đi chợ"', () => {
  const src = fs.readFileSync(new URL('../ui-design/src/live/m18.js', import.meta.url), 'utf8');
  assert.match(src, /market_cost_known === false/);
  assert.match(src, /chưa có giá đi chợ/);
});
