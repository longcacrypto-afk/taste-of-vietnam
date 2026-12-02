// Recipes & cooking mode (docs/RECIPES_COOKING.md): scaler rounding, time / critical path,
// allergen consistency of every demo recipe, memory seed idempotency + removal, API.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { kitchenRound, scaleIngredient, scaleDuration, computeTiming, normaliseSteps, scaleRecipe, shiftClock, estimateCost, normaliseUnit, displayAmount }
  from '../src/services/recipeScaler.js';
import { allergensForIngredient, allergensForIngredients, dietConflict } from '../src/services/allergenLexicon.js';
import { DEMO_RECIPES } from '../src/data/demoRecipesData.js';
import { DEMO_CATALOG_ROWS } from '../src/data/demoCatalogData.js';
import { applyDemoCatalog, removeDemoCatalog, demoCatalogDishes } from '../src/data/demoCatalog.js';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { ALLERGENS } from './contracts/demoCatalog.js';

// ── scaler rounding ─────────────────────────────────────────────────────────
test('kitchen rounding: g/ml steps of 1/5/10, kg/lít 0.1, spoons 0.5, pieces 0.5 or whole, nhúm', () => {
  assert.deepEqual(kitchenRound(13.4, 'g'), { amount: 13, unit: 'g' });
  assert.deepEqual(kitchenRound(0.3, 'g'), { amount: 1, unit: 'g' });      // never rounds a real quantity to 0
  assert.deepEqual(kitchenRound(47, 'g'), { amount: 45, unit: 'g' });
  assert.deepEqual(kitchenRound(48, 'g'), { amount: 50, unit: 'g' });
  assert.deepEqual(kitchenRound(437.5, 'g'), { amount: 440, unit: 'g' });
  assert.deepEqual(kitchenRound(1250, 'g'), { amount: 1.3, unit: 'kg' });
  assert.deepEqual(kitchenRound(0.75, 'kg'), { amount: 750, unit: 'g' });
  assert.deepEqual(kitchenRound(1.26, 'kg'), { amount: 1.3, unit: 'kg' });
  assert.deepEqual(kitchenRound(0.6, 'lít'), { amount: 600, unit: 'ml' });
  assert.deepEqual(kitchenRound(2.25, 'lít'), { amount: 2.3, unit: 'lít' });
  assert.deepEqual(kitchenRound(1.3, 'muỗng canh'), { amount: 1.5, unit: 'muỗng canh' });
  assert.deepEqual(kitchenRound(0.3, 'muỗng canh'), { amount: 1, unit: 'muỗng cà phê' }); // 0.9 tsp → 1 tsp
  assert.deepEqual(kitchenRound(0.2, 'muỗng cà phê'), { amount: 1, unit: 'nhúm' });
  assert.deepEqual(kitchenRound(0.6, 'muỗng cà phê'), { amount: 0.5, unit: 'muỗng cà phê' });
  assert.deepEqual(kitchenRound(0.3, 'quả'), { amount: 0.5, unit: 'quả' });
  assert.deepEqual(kitchenRound(1.3, 'củ'), { amount: 1.5, unit: 'củ' });
  assert.deepEqual(kitchenRound(2.6, 'tép'), { amount: 3, unit: 'tép' });
  assert.deepEqual(kitchenRound(0.2, 'lá'), { amount: 1, unit: 'lá' });
  assert.deepEqual(kitchenRound(0.4, 'nhúm'), { amount: 1, unit: 'nhúm' });
});

test('"vừa đủ" / missing amounts are never scaled; exact scaled_amount kept beside the kitchen one', () => {
  for (const ing of [{ name: 'Muối', amount: null, unit: 'vừa đủ' }, { name: 'Tiêu', unit: 'g' }, { name: 'Rau', amount: 0, unit: 'g' }, { name: 'Ớt', amount: 2, unit: 'vừa đủ' }]) {
    const s = scaleIngredient(ing, 5);
    assert.equal(s.scaled, false); assert.equal(s.scaled_amount, null); assert.equal(s.display, 'vừa đủ');
  }
  const s = scaleIngredient({ name: 'Thịt', amount: 350, unit: 'g' }, 1.5);
  assert.equal(s.scaled_amount, 525); assert.equal(s.kitchen_amount, 530); assert.equal(s.display, '530g');
  assert.equal(displayAmount({ amount: 0.5, unit: 'quả' }), '½ quả');
  assert.equal(displayAmount({ amount: 1.5, unit: 'muỗng canh' }), '1,5 muỗng canh');
  assert.deepEqual(normaliseUnit('thìa canh', 2), { amount: 2, unit: 'muỗng canh' });
  assert.deepEqual(normaliseUnit('trái', 1), { amount: 1, unit: 'quả' });
  assert.deepEqual(normaliseUnit('tùy khẩu vị', 1), { amount: null, unit: 'vừa đủ' });
});

test('scaleRecipe: servings 1–10 only, factor, cost scales, base recipe untouched', () => {
  const dish = { id: 'X', base_servings: 4, market_cost_base: 120000, ingredients: [{ name: 'Gạo', amount: 400, unit: 'g' }],
    steps: [{ step: 1, title: 'Nấu', instruction: 'Nấu cơm', duration_min: 20, type: 'passive' }] };
  const before = JSON.stringify(dish);
  for (const bad of [0, 11, 2.5, -1, NaN]) assert.equal(scaleRecipe(dish, bad), null);
  const r = scaleRecipe(dish, 2);
  assert.equal(r.factor, 0.5); assert.equal(r.ingredients[0].kitchen_amount, 200); assert.equal(r.scaled_market_cost_vnd, 60000);
  assert.equal(scaleRecipe(dish, 10).scaled_market_cost_vnd, 300000);
  assert.equal(scaleRecipe(dish, null).servings, 4);
  assert.equal(JSON.stringify(dish), before);
  assert.equal(scaleRecipe({ id: 'Y', ingredients: [{ name: 'A' }], steps: [] }, 2).has_recipe, false);
  assert.equal(scaleRecipe({ id: 'Y', ingredients: [{ name: 'A' }], steps: [] }, 2).message, 'Chưa có công thức cho món này.');
  assert.equal(scaleRecipe({ id: 'Z', ingredients: [{ name: 'A', amount: 1, unit: 'g' }], steps: [{ text: 'x' }] }, 2).scaled_market_cost_vnd, null);
});

// ── time ────────────────────────────────────────────────────────────────────
test('durations: prep scales sublinearly, cook less, wait/passive (ướp, ninh) not at all', () => {
  assert.equal(scaleDuration(10, 'prep', 2), 16);
  assert.equal(scaleDuration(10, 'cook', 2), 13);
  assert.equal(scaleDuration(120, 'passive', 5), 120);
  assert.equal(scaleDuration(30, 'wait', 0.25), 30);
  assert.equal(scaleDuration(10, 'prep', 0.5), 6);
  assert.equal(scaleDuration(1, 'cook', 0.1), 1);
  assert.equal(scaleDuration(null, 'cook', 2), null);
  for (let f = 0.1; f <= 10; f += 0.3) assert.ok(scaleDuration(40, 'prep', f) >= scaleDuration(40, 'cook', f) === f >= 1 || f < 1);
});

test('critical path: passive steps free the cook, parallel_ok steps overlap, others wait for all before', () => {
  const steps = normaliseSteps([
    { title: 'Sơ chế xương', duration_min: 10, type: 'prep' },
    { title: 'Ninh xương', duration_min: 60, type: 'passive' },          // parallel_ok forced (passive)
    { title: 'Thái rau', duration_min: 15, type: 'prep', parallel_ok: true },
    { title: 'Làm nước chấm', duration_min: 5, type: 'prep', parallel_ok: true },
    { title: 'Trụng bún, chan nước', duration_min: 5, type: 'cook' }
  ]);
  const t = computeTiming(steps);
  assert.equal(t.total_min, 95);
  assert.equal(t.active_min, 35); assert.equal(t.passive_min, 60);
  // 0–10 prep, 10–70 simmer; 10–25 herbs, 25–30 sauce (one cook); serve after everything: 70–75
  assert.deepEqual(t.schedule.map(s => [s.start_min, s.end_min]), [[0, 10], [10, 70], [10, 25], [25, 30], [70, 75]]);
  assert.equal(t.critical_path_min, 75); assert.equal(t.saved_by_parallel_min, 20);
  // Two active parallel steps still share one cook; two waits can overlap each other.
  const w = computeTiming(normaliseSteps([{ text: 'ướp', duration_min: 30, type: 'wait' }, { text: 'ngâm', duration_min: 20, type: 'wait' }, { text: 'nướng', duration_min: 5, type: 'cook' }]));
  assert.equal(w.critical_path_min, 35);
  // No parallel marks → sequential sum.
  const seq = computeTiming(normaliseSteps([{ text: 'a', duration_min: 3, type: 'prep' }, { text: 'b', duration_min: 4, type: 'cook' }]));
  assert.equal(seq.critical_path_min, 7);
  // Unknown durations are counted, never guessed.
  assert.equal(computeTiming(normaliseSteps([{ text: 'a' }, { text: 'b', duration_min: 5 }])).unknown_duration_steps, 1);
});

test('clock helpers: "xong lúc" and "bắt đầu lúc" incl. crossing midnight', () => {
  assert.deepEqual(shiftClock('18:30', 75), { time: '19:45', day_offset: 0 });
  assert.deepEqual(shiftClock('23:30', 45), { time: '00:15', day_offset: 1 });
  assert.deepEqual(shiftClock('07:00', -480), { time: '23:00', day_offset: -1 });
  assert.equal(shiftClock('7:00', 5), null); assert.equal(shiftClock('24:00', 5), null);
  const r = scaleRecipe({ id: 'X', base_servings: 2, ingredients: [{ name: 'A', amount: 1, unit: 'g' }], steps: [{ text: 'a', duration_min: 90, type: 'passive' }] }, 2, { start: '17:00', eatAt: '19:00' });
  assert.deepEqual(r.timing.ready_at, { time: '18:30', day_offset: 0 });
  assert.deepEqual(r.timing.start_by, { time: '17:30', day_offset: 0 });
});

test('cost estimate: longest keyword wins, water free, spoons ignored for coverage', () => {
  const prices = { items: [{ key: 'chicken', match: ['gà'], per_kg: 150000 }, { key: 'egg', match: ['trứng gà'], per_unit: { unit: 'quả', vnd: 4000 } },
    { key: 'fish_sauce', match: ['nước mắm'], per_kg: 70000 }, { key: 'water', match: ['nước'], per_kg: 0 }] };
  const c = estimateCost([{ name: 'Gà ta', amount: 500, unit: 'g' }, { name: 'Trứng gà', amount: 2, unit: 'quả' },
    { name: 'Nước mắm', amount: 2, unit: 'muỗng canh' }, { name: 'Nước lọc', amount: 1, unit: 'lít' }, { name: 'Muối', amount: null, unit: 'vừa đủ' }], prices);
  assert.equal(c.total, 86000); // 75 000 + 8 000 + 2 100 = 85 100 → rounded up to 1 000
  assert.equal(c.coverage, 1);
  assert.equal(estimateCost([{ name: 'Gà', amount: 500, unit: 'g' }, { name: 'Lá lạ', amount: 500, unit: 'g' }], prices).coverage, 0.5);
});

// ── allergen lexicon + every demo recipe ────────────────────────────────────
test('allergen lexicon: Vietnamese ingredient words → tags (and the false friends)', () => {
  const t = (n) => allergensForIngredient(n).sort();
  assert.deepEqual(t('Dầu hào'), ['shellfish']);
  assert.deepEqual(t('Mắm tôm'), ['shellfish', 'shrimp', 'shrimp_paste']);
  assert.deepEqual(t('Ruốc khô'), ['shellfish', 'shrimp', 'shrimp_paste']);
  assert.deepEqual(t('Ruốc thịt heo'), []);             // Northern meat floss
  assert.deepEqual(t('Tép tỏi'), []);
  assert.deepEqual(t('Nước cốt dừa'), []); assert.deepEqual(t('Sữa đặc'), ['dairy']);
  assert.deepEqual(t('Bơ đậu phộng'), ['peanut']); assert.deepEqual(t('Quả bơ'), []);
  assert.deepEqual(t('Nước tương'), ['gluten', 'soy']); assert.deepEqual(t('Đậu hũ non'), ['soy']);
  assert.deepEqual(t('Cà chua'), []); assert.deepEqual(t('Cá lóc'), ['fish']); assert.deepEqual(t('Nước mắm chay'), []);
  assert.deepEqual(t('Mì Quảng'), []); assert.deepEqual(t('Mì trứng'), ['egg', 'gluten']);
  assert.equal(dietConflict('Chả lụa chay'), null); assert.equal(dietConflict('Nấm đùi gà'), null);
  assert.equal(dietConflict('Thịt ba chỉ'), 'meat'); assert.equal(dietConflict('Trứng gà'), 'egg_dairy');
});

test('every demo recipe: ingredients covered by the dish allergen_flags; vegan/vegetarian rows have no conflicting ingredient', () => {
  const rows = new Map(DEMO_CATALOG_ROWS.map(r => [r.id, r]));
  for (const [id, rec] of Object.entries(DEMO_RECIPES)) {
    const row = rows.get(id);
    assert.ok(row, id);
    for (const tag of allergensForIngredients(rec.ingredients)) assert.ok(row.allergen_tags.includes(tag), `${id} ${row.name}: recipe implies ${tag}`);
    for (const i of rec.ingredients) {
      assert.equal(i.is_allergen, allergensForIngredient(i.name).length > 0, `${id} ${i.name} is_allergen`);
      assert.ok(row.allergen_tags.every(t => ALLERGENS.includes(t)));
      if (row.diet_flags.length) {
        const c = dietConflict(i.name);
        assert.ok(c !== 'meat' && !(c === 'egg_dairy' && row.diet_flags.includes('vegan')), `${id} ${row.name} (${row.diet_flags}) has ${i.name}`);
      }
    }
  }
});

test('every demo recipe: well-formed, sourced, demo-flagged, honest about estimates', () => {
  const ids = Object.keys(DEMO_RECIPES);
  assert.ok(ids.filter(id => /^DISH-D\d{3}$/.test(id)).length >= 100, 'dish coverage');
  for (const [id, r] of Object.entries(DEMO_RECIPES)) {
    assert.ok(Number.isInteger(r.base_servings) && r.base_servings >= 1 && r.base_servings <= 20, id);
    assert.equal(typeof r.base_servings_is_estimate, 'boolean', id);
    assert.ok(r.ingredients.length >= 2 && r.steps.length >= 2, id);
    for (const i of r.ingredients) {
      assert.ok(i.name && typeof i.group === 'string' && i.group, `${id} ${i.name}`);
      assert.ok(i.amount === null ? i.unit === 'vừa đủ' : Number(i.amount) > 0 && i.unit, `${id} ${i.name}`);
    }
    r.steps.forEach((s, k) => {
      assert.equal(s.step, k + 1, id);
      assert.ok(s.instruction && s.title, id);
      assert.ok(['prep', 'cook', 'wait', 'passive'].includes(s.type), id);
      assert.equal(typeof s.parallel_ok, 'boolean'); assert.equal(typeof s.duration_is_estimate, 'boolean');
      assert.ok(s.duration_min === null || (Number.isInteger(s.duration_min) && s.duration_min > 0), id);
    });
    assert.ok(r.source_urls.length && r.source_urls.every(u => /^https:\/\//.test(u)), id);
    assert.equal(r.market_cost_is_estimate, true, id);
    assert.ok(r.market_cost_base === null || (Number.isInteger(r.market_cost_base) && r.market_cost_base > 0), id);
  }
  // Reviewable copy and the app copy agree.
  const review = JSON.parse(fs.readFileSync(new URL('../docs/data/demo-recipes.json', import.meta.url), 'utf8'));
  assert.deepEqual(review.recipes.filter(x => x.status === 'ok').map(x => x.dish_id).sort(), ids.sort());
  for (const x of review.recipes.filter(x => x.status !== 'ok')) assert.ok(!DEMO_RECIPES[x.dish_id] && x.reason, x.dish_id);
});

test('allergen changes report: every added flag is on the catalogue row (add-only)', () => {
  const lines = fs.readFileSync(new URL('../docs/data/demo-recipes-allergen-changes.csv', import.meta.url), 'utf8').trim().split('\n').slice(1);
  assert.ok(lines.length > 0);
  for (const l of lines) {
    const [id, , added] = l.split(',');
    const row = DEMO_CATALOG_ROWS.find(r => r.id === id);
    for (const t of added.split(';')) assert.ok(row.allergen_tags.includes(t), `${id} ${t}`);
  }
});

// ── memory seed ─────────────────────────────────────────────────────────────
test('memory seed: idempotent, fills a missing recipe + allergen union on demo rows only, removable', () => {
  const store = createInitialStore();
  applyDemoCatalog(store);
  const n = store.dishes.length;
  assert.deepEqual(applyDemoCatalog(store), { dishes: 0, links: 0 });
  assert.equal(store.dishes.length, n);
  // An old store: demo row without recipe and without a newer flag → filled; a non-demo row untouched.
  const old = store.dishes.find(d => d.id === 'DISH-D001');
  Object.assign(old, { steps: [], ingredients: [{ name: 'Bún tươi' }], allergen_tags: ['fish'] });
  const original = store.dishes.find(d => d.id === 'DISH-101');
  const snap = JSON.stringify(original);
  const r = applyDemoCatalog(store);
  assert.equal(r.recipes, 1);
  assert.ok(old.steps.length > 0 && old.allergen_tags.includes('shellfish') && old.allergen_tags.includes('fish'));
  assert.equal(JSON.stringify(original), snap);
  // An admin-edited recipe on a demo row is never overwritten.
  old.steps = [{ step: 1, title: 'Admin', text: 'admin' }];
  applyDemoCatalog(store);
  assert.equal(old.steps[0].title, 'Admin');
  assert.equal(removeDemoCatalog(store), DEMO_CATALOG_ROWS.length);
  assert.deepEqual(store.dishes, createInitialStore().dishes);
  assert.ok(demoCatalogDishes().filter(d => d.steps.length).every(d => d.recipe_meta?.is_demo === true && d.recipe_meta.source_urls.length));
});

// ── API ─────────────────────────────────────────────────────────────────────
function apiFor() {
  const store = createInitialStore();
  applyDemoCatalog(store);
  const api = (method, path, { query = {}, body = {}, headers = {} } = {}) => handleApiRequest(store, method, path, new URLSearchParams(query), body, headers);
  const guest = async (patch) => {
    const g = await api('POST', '/api/v1/auth/guest');
    const headers = { authorization: `Bearer ${g.data.access_token}` };
    if (patch) await api('PATCH', '/api/v1/me/profile', { body: patch, headers });
    return headers;
  };
  return { api, guest, store };
}

test('GET /dishes/:id/recipe: scaled view, timing, clock helpers, validation, 404, allergy conflicts', async () => {
  const { api, guest } = apiFor();
  const h = await guest({ hard_allergies: ['shellfish'] });
  const r = await api('GET', '/api/v1/dishes/DISH-D001/recipe', { query: { servings: '2', start: '18:00', eat_at: '19:30' }, headers: h });
  assert.equal(r.status, 200);
  assert.equal(r.data.is_demo, true); assert.equal(r.data.has_recipe, true); assert.equal(r.data.servings, 2);
  assert.equal(r.data.base_servings, DEMO_RECIPES['DISH-D001'].base_servings);
  assert.ok(r.data.ingredients.every(i => typeof i.display === 'string'));
  assert.equal(r.data.ingredients.length, DEMO_RECIPES['DISH-D001'].ingredients.length);
  assert.ok(r.data.timing.critical_path_min > 0 && r.data.timing.critical_path_min <= r.data.timing.total_min);
  assert.equal(r.data.timing.active_min + r.data.timing.passive_min, r.data.timing.total_min);
  assert.equal(r.data.timing.ready_at.time, shiftClock('18:00', r.data.timing.critical_path_min).time);
  assert.equal(r.data.timing.start_by.time, shiftClock('19:30', -r.data.timing.critical_path_min).time);
  assert.deepEqual(r.data.allergy_conflicts, ['shellfish']); assert.equal(r.data.safe_for_user, false);
  assert.equal(r.data.market_cost_is_estimate, true);
  assert.ok(r.data.sources[0].url.startsWith('https://'));
  for (const q of [{ servings: '0' }, { servings: '11' }, { servings: '2.5' }, { servings: 'abc' }, { servings: '02' }, { start: '7:00' }, { eat_at: '24:10' }])
    assert.equal((await api('GET', '/api/v1/dishes/DISH-D001/recipe', { query: q, headers: h })).status, 400, JSON.stringify(q));
  assert.equal((await api('GET', '/api/v1/dishes/DISH-NOPE/recipe', { headers: h })).status, 404);
  // The original catalogue's recipes work too (no type → treated as active cooking).
  const pho = await api('GET', '/api/v1/dishes/DISH-101/recipe', { query: { servings: '4' }, headers: h });
  assert.equal(pho.status, 200); assert.equal(pho.data.ingredients[0].scaled_amount, 700); assert.equal(pho.data.is_demo, undefined);
  // Missing recipe: honest message, nothing invented.
  const noRecipe = DEMO_CATALOG_ROWS.find(x => !DEMO_RECIPES[x.id]);
  const n = await api('GET', `/api/v1/dishes/${noRecipe.id}/recipe`, { headers: h });
  assert.equal(n.data.has_recipe, false); assert.equal(n.data.steps.length, 0); assert.equal(n.data.message, 'Chưa có công thức cho món này.');
});

test('every demo recipe answers 1–10 servings with monotone amounts and cost', async () => {
  const { api, guest } = apiFor();
  const h = await guest();
  for (const id of Object.keys(DEMO_RECIPES).slice(0, 40)) {
    let prevCost = -1;
    for (let s = 1; s <= 10; s++) {
      const r = await api('GET', `/api/v1/dishes/${id}/recipe`, { query: { servings: String(s) }, headers: h });
      assert.equal(r.status, 200);
      if (r.data.scaled_market_cost_vnd !== null) { assert.ok(r.data.scaled_market_cost_vnd >= prevCost, id); prevCost = r.data.scaled_market_cost_vnd; }
      for (const i of r.data.ingredients) if (i.scaled) assert.ok(i.kitchen_amount > 0, `${id} ${i.name}`);
    }
  }
});

test('M2 detail keeps its contract and adds kitchen display / has_recipe', async () => {
  const { api, guest } = apiFor();
  const h = await guest();
  const d = await api('GET', '/api/v1/dishes/DISH-D002', { query: { servings: '3' }, headers: h });
  assert.equal(d.status, 200);
  const toTaste = d.data.scaled_ingredients.find(i => i.unit === 'vừa đủ');
  assert.ok(toTaste); assert.equal(toTaste.scaled_amount, null); assert.equal(toTaste.display, 'vừa đủ');
  assert.equal(d.data.has_recipe, true); assert.ok(d.data.recipe_time_min > 0);
});

test('POST /dishes/:id/cooked logs "đã nấu" to history (M12 streak) + own cook log; auth, 409 without recipe', async () => {
  const { api, guest } = apiFor();
  assert.equal((await api('POST', '/api/v1/dishes/DISH-D059/cooked', { body: { servings: 2 } })).status, 401);
  const h = await guest();
  const r = await api('POST', '/api/v1/dishes/DISH-D059/cooked', { body: { servings: 3 }, headers: h });
  assert.equal(r.status, 201);
  assert.equal(r.data.recorded.action, 'eaten'); assert.equal(r.data.recorded.place_id, null);
  assert.equal(r.data.cook_log.servings, 3); assert.equal(r.data.home_cook.total, 1); assert.equal(r.data.home_cook.streak_days, 1);
  const hist = await api('GET', '/api/v1/suggestions/history', { headers: h });
  assert.ok(hist.data.items.some(x => x.id === r.data.recorded.id));
  // Feeds the M12 streak / badges (meal history, action eaten).
  const g = await api('GET', '/api/v1/me/gamification', { headers: h });
  assert.equal(g.status, 200); assert.equal(g.data.current_streak_days, 1); assert.equal(g.data.total_meals, 1);
  assert.equal((await api('POST', '/api/v1/dishes/DISH-D059/cooked', { body: { servings: 11 }, headers: h })).status, 400);
  const noRecipe = DEMO_CATALOG_ROWS.find(x => !DEMO_RECIPES[x.id]);
  assert.equal((await api('POST', `/api/v1/dishes/${noRecipe.id}/cooked`, { body: {}, headers: h })).status, 409);
  assert.equal((await api('POST', '/api/v1/dishes/DISH-NOPE/cooked', { body: {}, headers: h })).status, 404);
  const me = await api('GET', '/api/v1/me/cooked', { headers: h });
  assert.equal(me.data.total, 1);
  // Other users never see it; PDPD export carries it.
  assert.equal((await api('GET', '/api/v1/me/cooked', { headers: await guest() })).data.total, 0);
  const exp = await api('GET', '/api/v1/me/export', { headers: h });
  assert.equal(exp.data.modules.M2.cook_log.length, 1);
});

test('home cooking: demo dishes with a recipe + cost can be offered as "tự nấu"; allergy filter stays hard', async () => {
  const { api, guest } = apiFor();
  const h = await guest({ hard_allergies: ['fish', 'shellfish', 'shrimp'], budget_min: 0, budget_max: 200000 });
  const s = await api('GET', '/api/v1/suggestions/today', { query: { mode: 'cook' }, headers: h });
  assert.equal(s.status, 200);
  for (const it of s.data.items || []) {
    const d = (await api('GET', `/api/v1/dishes/${it.dish_id}`, { headers: h })).data;
    assert.ok(!(d.allergen_tags || []).some(t => ['fish', 'shellfish', 'shrimp'].includes(t)), it.dish_id);
  }
});

test('M11 grocery list + M18 fridge consume the real demo amounts; "vừa đủ" lines carry no invented quantity', async () => {
  const { login } = await import('./helpers/auth.js');
  const { moduleStore } = await import('../src/modules/moduleStore.js');
  const store = createInitialStore();
  applyDemoCatalog(store);
  const hit = (m, p, who, body = {}) => handleApiRequest(store, m, p, new URLSearchParams(), body, who?.headers || {});
  const u = await login(store, '0912000777');
  await hit('PATCH', '/api/v1/me/profile', u, { hard_allergies: [] });
  const p = await hit('GET', '/api/v1/meal-plans/weekly', u);
  const put = await hit('PUT', '/api/v1/meal-plans/weekly', u, { days: [{ date: p.data.days[0].date, meals: { lunch: 'DISH-D059' } }] });
  assert.equal(put.status, 200, JSON.stringify(put.data));
  const ms = moduleStore(store);
  await ms.insert({ module: 'M18', kind: 'item', ownerId: u.user.id, data: { name: 'Nước mắm', quantity: 20, unit: 'lít', compartment: 'door', expires_at: new Date(Date.now() + 90 * 86400000).toISOString(), barcode: null } });
  const g = await hit('GET', '/api/v1/groceries/consolidated', u);
  assert.equal(g.status, 200);
  const plan = (await hit('GET', '/api/v1/meal-plans/weekly', u)).data;
  const scale = plan.servings / DEMO_RECIPES['DISH-D059'].base_servings;
  const fish = g.data.items.find(i => /^Cá basa/.test(i.name));
  assert.ok(fish, 'main ingredient listed');
  const base = DEMO_RECIPES['DISH-D059'].ingredients.find(i => /^Cá basa/.test(i.name));
  // Every tray position with the dish counts (a mâm cơm can hold it on another day too).
  const times = plan.days.flatMap(d => d.slots.flatMap(s => s.positions)).filter(p => p.meal?.dish_id === 'DISH-D059').length;
  assert.ok(times >= 1);
  assert.ok(Math.abs(fish.amount - Math.round(base.amount * 1000 * scale * times / 10) * 10) <= 10 || fish.unit === 'kg', JSON.stringify(fish));
  const sauce = g.data.items.find(i => i.name === 'Nước mắm' && i.dishes.includes('Cá kho tộ'));
  assert.equal(sauce.in_fridge, true, 'fridge subtracts the real amount');
  for (const i of g.data.items) if (i.unit === 'vừa đủ') assert.equal(i.amount, null, i.name);
  // M18 suggestions still read ingredient names of the richer recipes.
  const f = await hit('GET', '/api/v1/fridge/suggestions', u);
  assert.equal(f.status, 200);
  assert.ok(JSON.stringify(f.data).includes('DISH-D'), 'a demo recipe uses a fridge item');
});
