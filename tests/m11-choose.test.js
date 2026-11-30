// M11-S01 "chọn món": the user sets a meal (PATCH a slot with dish_id), pins it, empties a slot,
// asks "Gợi ý khác" for one slot; regenerating the week keeps chosen dishes; picker options
// come from the safe catalogue (allergy hard filter, never drinks); unsafe choices are refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { login } from './helpers/auth.js';
import { moduleStore } from '../src/modules/moduleStore.js';

const q = (s = '') => new URLSearchParams(s);
const hit = (store, m, p, who, body = {}, qs = '') => handleApiRequest(store, m, p, q(qs), body, who?.headers || {});

async function setup(allergies = ['egg']) {
  const store = createInitialStore();
  const u = await login(store, '0912000177');
  assert.equal((await hit(store, 'PUT', '/api/v1/me/profile', u, { hard_allergies: allergies })).status, 200);
  const plan = (await hit(store, 'GET', '/api/v1/meal-plans/weekly', u)).data;
  return { store, u, plan, byId: new Map(store.dishes.map(d => [d.id, d])) };
}

test('picker options: safe catalogue only (allergy, no drinks), search, region and meal filters', async () => {
  const { store, u, byId } = await setup(['egg']);
  const all = await hit(store, 'GET', '/api/v1/meal-plans/weekly/options', u, {}, 'meal=all&limit=50');
  assert.equal(all.status, 200);
  assert.ok(all.data.total >= 3);
  for (const it of all.data.items) {
    const d = byId.get(it.dish_id);
    assert.ok(d, it.dish_id);
    assert.notEqual(d.category, 'drink');
    assert.ok(!(d.allergen_tags || []).includes('egg'), it.name);
  }
  const lunch = await hit(store, 'GET', '/api/v1/meal-plans/weekly/options', u, {}, 'slot=lunch&limit=50');
  assert.ok(lunch.data.items.every(i => i.meal_slots.includes('lunch')));
  const bac = await hit(store, 'GET', '/api/v1/meal-plans/weekly/options', u, {}, 'meal=all&region=bac&limit=50');
  assert.ok(bac.data.items.length && bac.data.items.every(i => i.region === 'bac'));
  const first = all.data.items[0].name;
  const found = await hit(store, 'GET', '/api/v1/meal-plans/weekly/options', u, {}, 'meal=all&q=' + encodeURIComponent(first.slice(0, 4).toLowerCase()));
  assert.ok(found.data.items.some(i => i.name === first));
  assert.equal((await hit(store, 'GET', '/api/v1/meal-plans/weekly/options', u, {}, 'meal=brunch')).status, 400);
  const drinks = store.dishes.filter(d => d.category === 'drink').map(d => d.id);
  assert.ok(!all.data.items.some(i => drinks.includes(i.dish_id)));
});

test('set a slot (locked), unpin/pin, allergy and drink rejected, unknown 404', async () => {
  const { store, u, plan, byId } = await setup(['egg']);
  const date = plan.days[2].date;
  const opts = (await hit(store, 'GET', '/api/v1/meal-plans/weekly/options', u, {}, 'meal=all&limit=50')).data.items;
  const pickId = opts.find(o => o.dish_id !== plan.days[2].meals.lunch?.dish_id).dish_id;
  const set = await hit(store, 'PATCH', '/api/v1/meal-plans/weekly', u, { days: [{ date, meals: { lunch: pickId } }] });
  assert.equal(set.status, 200);
  assert.equal(set.data.days[2].meals.lunch.dish_id, pickId);
  assert.equal(set.data.days[2].meals.lunch.locked, true, 'a chosen dish is pinned');
  assert.ok(set.data.locked_meals >= 1);
  const unpin = await hit(store, 'PATCH', '/api/v1/meal-plans/weekly', u, { days: [{ date, meals: { lunch: { locked: false } } }] });
  assert.equal(unpin.data.days[2].meals.lunch.locked, false);
  assert.equal(unpin.data.days[2].meals.lunch.dish_id, pickId);
  const pin = await hit(store, 'PATCH', '/api/v1/meal-plans/weekly', u, { days: [{ date, meals: { lunch: { locked: true } } }] });
  assert.equal(pin.data.days[2].meals.lunch.locked, true);
  const eggDish = store.dishes.find(d => (d.allergen_tags || []).includes('egg') && d.category !== 'drink');
  const bad = await hit(store, 'PATCH', '/api/v1/meal-plans/weekly', u, { days: [{ date, meals: { dinner: eggDish.id } }] });
  assert.equal(bad.status, 422, 'allergen dish refused');
  const drink = store.dishes.find(d => d.category === 'drink');
  if (drink) assert.equal((await hit(store, 'PATCH', '/api/v1/meal-plans/weekly', u, { days: [{ date, meals: { dinner: drink.id } }] })).status, 422, 'a drink is not a meal');
  assert.equal((await hit(store, 'PATCH', '/api/v1/meal-plans/weekly', u, { days: [{ date, meals: { dinner: 'DISH-NOPE' } }] })).status, 404);
  const after = (await hit(store, 'GET', '/api/v1/meal-plans/weekly', u)).data;
  assert.equal(after.days[2].meals.lunch.dish_id, pickId, 'persisted');
  assert.ok(!(byId.get(after.days[2].meals.dinner?.dish_id)?.allergen_tags || []).includes('egg'));
});

test('regenerate the week keeps locked meals and emptied slots; "Gợi ý khác" changes only that slot', async () => {
  const { store, u, plan } = await setup(['egg']);
  const d1 = plan.days[1].date, d3 = plan.days[3].date;
  const opts = (await hit(store, 'GET', '/api/v1/meal-plans/weekly/options', u, {}, 'meal=all&limit=50')).data.items;
  const chosen = opts[opts.length - 1].dish_id;
  assert.equal((await hit(store, 'PATCH', '/api/v1/meal-plans/weekly', u, { days: [{ date: d1, meals: { dinner: chosen } }, { date: d3, meals: { lunch: null } }] })).status, 200);
  for (let i = 0; i < 3; i++) {
    const re = await hit(store, 'POST', '/api/v1/meal-plans/weekly', u, {});
    assert.equal(re.status, 200);
    const day1 = re.data.days.find(d => d.date === d1), day3 = re.data.days.find(d => d.date === d3);
    assert.equal(day1.meals.dinner.dish_id, chosen, 'locked dish kept on regenerate');
    assert.equal(day1.meals.dinner.locked, true);
    assert.equal(day3.meals.lunch, null, 'emptied slot stays empty');
    assert.deepEqual(day3.skipped, ['lunch']);
  }
  // GET (reconcile) does not refill the emptied slot
  assert.equal((await hit(store, 'GET', '/api/v1/meal-plans/weekly', u)).data.days[3].meals.lunch, null);
  // regenerate the whole day skips the pinned dinner
  const day = await hit(store, 'POST', `/api/v1/meal-plans/weekly/days/${d1}/regenerate`, u, {});
  assert.equal(day.data.days[1].meals.dinner.dish_id, chosen);
  // "Gợi ý khác" for that slot replaces it (and unpins), the other slot unchanged
  const lunchBefore = day.data.days[1].meals.lunch?.dish_id;
  const other = await hit(store, 'POST', `/api/v1/meal-plans/weekly/days/${d1}/regenerate`, u, { slot: 'dinner' });
  assert.notEqual(other.data.days[1].meals.dinner.dish_id, chosen);
  assert.equal(other.data.days[1].meals.dinner.locked, false);
  assert.equal(other.data.days[1].meals.lunch?.dish_id, lunchBefore);
  // "+ Thêm món" into the empty slot via "Gợi ý khác" fills it
  const fill = await hit(store, 'POST', `/api/v1/meal-plans/weekly/days/${d3}/regenerate`, u, { slot: 'lunch' });
  assert.ok(fill.data.days[3].meals.lunch?.dish_id);
  assert.deepEqual(fill.data.days[3].skipped, []);
  // keep_locked:false → a fully fresh week
  const fresh = await hit(store, 'POST', '/api/v1/meal-plans/weekly', u, { keep_locked: false });
  assert.equal(fresh.data.locked_meals, 0);
});

test('chosen dish from another meal list stays (no safety swap); becomes unsafe → replaced', async () => {
  const { store, u, plan } = await setup([]);
  const date = plan.days[4].date;
  const bf = (await hit(store, 'GET', '/api/v1/meal-plans/weekly/options', u, {}, 'meal=breakfast&limit=50')).data.items
    .find(i => !i.meal_slots.includes('dinner'));
  if (!bf) return;
  assert.equal((await hit(store, 'PATCH', '/api/v1/meal-plans/weekly', u, { days: [{ date, meals: { dinner: bf.dish_id } }] })).status, 200);
  const g = (await hit(store, 'GET', '/api/v1/meal-plans/weekly', u)).data;
  assert.equal(g.days[4].meals.dinner.dish_id, bf.dish_id);
  assert.equal(g.replaced_for_safety, 0);
  const tag = (store.dishes.find(d => d.id === bf.dish_id).allergen_tags || [])[0];
  if (!tag) return;
  await hit(store, 'PUT', '/api/v1/me/profile', u, { hard_allergies: [tag] });
  const g2 = (await hit(store, 'GET', '/api/v1/meal-plans/weekly', u)).data;
  assert.notEqual(g2.days[4].meals.dinner?.dish_id, bf.dish_id, 'new allergy → the pinned dish is swapped out');
});

test('groceries (M18 fridge deduction) follow the chosen dishes', async () => {
  const { store, u, plan, byId } = await setup([]);
  const today = plan.days[0];
  const opts = (await hit(store, 'GET', '/api/v1/meal-plans/weekly/options', u, {}, 'meal=all&limit=50')).data.items;
  const chosen = opts.find(o => byId.get(o.dish_id).ingredients?.length && !Object.values(today.meals).some(m => m?.dish_id === o.dish_id));
  const r = await hit(store, 'PATCH', '/api/v1/meal-plans/weekly', u, { days: [{ date: today.date, meals: { lunch: chosen.dish_id } }] });
  const ing = byId.get(chosen.dish_id).ingredients[0].name;
  const line = r.data.groceries.items.find(i => i.name === ing);
  assert.ok(line && line.dishes.includes(chosen.name), 'chosen dish ingredients are in the grocery list');
  await moduleStore(store).insert({ module: 'M18', kind: 'item', ownerId: u.user.id, data: { name: ing, quantity: 5, unit: 'kg', compartment: 'chill', expires_at: null, barcode: null } });
  const g = (await hit(store, 'GET', '/api/v1/groceries/consolidated', u)).data;
  assert.ok(g.items.find(i => i.name === ing).in_fridge, 'fridge item deducted');
});
