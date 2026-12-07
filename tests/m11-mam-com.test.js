// M11 "mâm cơm": role rules, tray composition, per-position actions, allergy hard filter,
// costs (unpriced never guessed), groceries from every tray dish, old 1-dish plans still read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { applyDemoCatalog } from '../src/data/demoCatalog.js';
import { handleApiRequest } from '../src/api/router.js';
import { login } from './helpers/auth.js';
import { moduleStore } from '../src/modules/moduleStore.js';
import { roleOf, legacyTray, syncDay, costOf } from '../src/modules/m11_mam.js';

const hit = (store, m, p, who, body = {}, qs = '') => handleApiRequest(store, m, p, new URLSearchParams(qs), body, who?.headers || {});
async function setup(allergies = [], phone = '0912000881') {
  const store = createInitialStore(); applyDemoCatalog(store);
  const u = await login(store, phone);
  assert.equal((await hit(store, 'PUT', '/api/v1/me/profile', u, { hard_allergies: allergies })).status, 200);
  const plan = (await hit(store, 'GET', '/api/v1/meal-plans/weekly', u)).data;
  return { store, u, plan, byId: new Map(store.dishes.map(d => [d.id, d])) };
}
const slotOf = (day, s) => day.slots.find(x => x.slot === s);

test('roleOf: canh/súp → canh, rau/gỏi/nộm → rau, kho/chiên/nướng… → mặn, một tô → món đơn, chè → tráng miệng, đồ uống → none', () => {
  const r = name => roleOf({ name });
  assert.equal(r('Canh chua cá lóc'), 'canh'); assert.equal(r('Súp cua'), 'canh');
  assert.equal(r('Rau muống xào tỏi'), 'rau'); assert.equal(r('Gỏi đu đủ khô bò'), 'rau'); assert.equal(r('Nộm bò khô'), 'rau'); assert.equal(r('Dưa cải chua'), 'rau');
  for (const n of ['Cá kho tộ', 'Thịt kho hột vịt', 'Gà chiên nước mắm', 'Sườn nướng', 'Tôm rim', 'Đậu hũ sốt cà', 'Trứng chiên']) assert.equal(r(n), 'man', n);
  for (const n of ['Phở bò', 'Bún bò Huế', 'Mì Quảng', 'Hủ tiếu Nam Vang', 'Bánh mì thịt', 'Xôi xéo', 'Cơm tấm', 'Bánh canh cua']) assert.equal(r(n), 'don', n);
  assert.equal(r('Chè đậu xanh'), 'trang_mieng'); assert.equal(r('Bánh flan'), 'trang_mieng');
  assert.equal(roleOf({ name: 'Trà đá', category: 'drink' }), null);
  assert.equal(roleOf({ name: 'Phở bò', meal_role: 'man' }), 'man', 'an entered role wins');
});

test('a new week: lunch/dinner are trays (mặn + canh + rau, never two soups, no dish twice in a meal), breakfast one dish, no drinks', async () => {
  const { store, u, byId } = await setup([]);
  const p3 = (await hit(store, 'POST', '/api/v1/meal-plans/weekly', u, { meals_per_day: 3 })).data;
  for (const day of p3.days) {
    assert.deepEqual(slotOf(day, 'breakfast').positions.map(p => p.role), ['don']);
    for (const s of ['lunch', 'dinner']) {
      const sl = slotOf(day, s);
      assert.deepEqual(sl.positions.map(p => p.role), ['man', 'canh', 'rau']);
      const ids = sl.positions.map(p => p.meal?.dish_id).filter(Boolean);
      assert.equal(new Set(ids).size, ids.length, 'no duplicate dish in one meal');
      for (const p of sl.positions) {
        if (!p.meal) { assert.match(p.note, /^Chưa có món/); continue; }
        const d = byId.get(p.meal.dish_id);
        assert.notEqual(d.category, 'drink');
        assert.equal(roleOf(d), p.role, d.name + ' fits its position');
      }
    }
    // day.meals stays readable (main dish) for older readers
    assert.equal(day.meals.lunch?.dish_id ?? null, slotOf(day, 'lunch').positions.find(p => p.meal)?.meal.dish_id ?? null);
  }
});

test('allergy hard filter covers every tray position and the role picker', async () => {
  const { store, u, plan, byId } = await setup(['fish', 'shellfish']);
  for (const day of plan.days) for (const sl of day.slots) for (const p of sl.positions) if (p.meal) {
    const tags = byId.get(p.meal.dish_id).allergen_tags || [];
    assert.ok(!tags.includes('fish') && !tags.includes('shellfish'), p.meal.name);
  }
  const canh = (await hit(store, 'GET', '/api/v1/meal-plans/weekly/options', u, {}, 'meal=lunch&role=canh&limit=50')).data;
  assert.ok(canh.items.every(i => i.role === 'canh' && !(byId.get(i.dish_id).allergen_tags || []).some(t => t === 'fish' || t === 'shellfish')));
  const fishDish = [...byId.values()].find(d => (d.allergen_tags || []).includes('fish') && roleOf(d) === 'canh');
  const day = plan.days[1], pos = slotOf(day, 'lunch').positions.find(p => p.role === 'canh');
  const bad = await hit(store, 'POST', `/api/v1/meal-plans/weekly/days/${day.date}/meals/lunch`, u, { action: 'set', pos: pos.pos, dish_id: fishDish.id });
  assert.equal(bad.status, 422);
});

test('per position: set (pinned), unlock/lock, suggest, off/on, add (no 2nd canh) and remove; regenerate keeps pins and switched-off', async () => {
  const { store, u, plan } = await setup([]);
  const day = plan.days[2], url = `/api/v1/meal-plans/weekly/days/${day.date}/meals/dinner`;
  const rau = slotOf(day, 'dinner').positions.find(p => p.role === 'rau');
  const canh = slotOf(day, 'dinner').positions.find(p => p.role === 'canh');
  const opts = (await hit(store, 'GET', '/api/v1/meal-plans/weekly/options', u, {}, 'meal=dinner&role=canh&limit=50')).data.items;
  const pickC = opts.find(o => o.dish_id !== canh.meal?.dish_id) || opts[0];
  let r = await hit(store, 'POST', url, u, { action: 'set', pos: canh.pos, dish_id: pickC.dish_id });
  assert.equal(r.status, 200);
  const cpos = () => slotOf(r.data.days[2], 'dinner').positions.find(p => p.pos === canh.pos);
  assert.equal(cpos().meal.dish_id, pickC.dish_id); assert.equal(cpos().meal.locked, true);
  r = await hit(store, 'POST', url, u, { action: 'unlock', pos: canh.pos }); assert.equal(cpos().meal.locked, false);
  r = await hit(store, 'POST', url, u, { action: 'lock', pos: canh.pos }); assert.equal(cpos().meal.locked, true);
  r = await hit(store, 'POST', url, u, { action: 'off', pos: rau.pos });
  const rp = () => slotOf(r.data.days[2], 'dinner').positions.find(p => p.pos === rau.pos);
  assert.equal(rp().off, true); assert.equal(rp().meal, null);
  assert.equal((await hit(store, 'POST', url, u, { action: 'add', role: 'canh' })).status, 400, 'never two soups');
  r = await hit(store, 'POST', url, u, { action: 'add', role: 'trang_mieng' });
  assert.equal(r.status, 200);
  const sweet = slotOf(r.data.days[2], 'dinner').positions.find(p => p.role === 'trang_mieng');
  assert.ok(sweet.meal || sweet.note);
  // 🔄 Cả ngày: pinned canh and switched-off rau stay
  r = await hit(store, 'POST', `/api/v1/meal-plans/weekly/days/${day.date}/regenerate`, u, {});
  assert.equal(cpos().meal.dish_id, pickC.dish_id); assert.equal(rp().off, true);
  // week regenerate keeps them too
  r = await hit(store, 'POST', '/api/v1/meal-plans/weekly', u, {});
  assert.equal(cpos().meal.dish_id, pickC.dish_id); assert.equal(rp().off, true);
  r = await hit(store, 'POST', url, u, { action: 'on', pos: rau.pos }); assert.ok(!rp().off);
  r = await hit(store, 'POST', url, u, { action: 'remove', pos: sweet.pos });
  assert.ok(!slotOf(r.data.days[2], 'dinner').positions.some(p => p.pos === sweet.pos));
  const man = slotOf(r.data.days[2], 'dinner').positions.find(p => p.role === 'man');
  r = await hit(store, 'POST', url, u, { action: 'suggest', pos: man.pos });
  assert.equal(r.status, 200);
  assert.ok(slotOf(r.data.days[2], 'dinner').positions.find(p => p.pos === man.pos).meal.dish_id !== man.meal.dish_id || r.data.note);
  assert.equal((await hit(store, 'POST', url, u, { action: 'jump', pos: man.pos })).status, 400);
  assert.equal((await hit(store, 'POST', url, u, { action: 'off', pos: 'P-NOPE' })).status, 404);
});

test('costs: meal = sum of known market costs × servings, unpriced dishes counted and never guessed; day/week totals and budget', async () => {
  const { store, u, byId } = await setup([]);
  const plan = (await hit(store, 'POST', '/api/v1/meal-plans/weekly', u, { servings: 3, weekly_budget_vnd: 300000 })).data;
  for (const day of plan.days) {
    let dayTotal = 0;
    for (const sl of day.slots) {
      const sum = sl.positions.filter(p => p.meal && p.meal.cost_vnd != null).reduce((s, p) => s + p.meal.cost_vnd, 0);
      assert.equal(sl.cost_vnd, sum);
      for (const p of sl.positions) if (p.meal?.cost_vnd != null) {
        const d = byId.get(p.meal.dish_id);
        assert.equal(p.meal.cost_vnd, Math.round(d.market_cost_base / d.base_servings * 3 / 1000) * 1000);
      }
      dayTotal += sl.cost_vnd;
    }
    assert.equal(day.est_market_cost_vnd, dayTotal);
  }
  assert.equal(plan.total_cost_vnd, plan.days.reduce((s, d) => s + d.est_market_cost_vnd, 0));
  assert.equal(plan.over_budget, plan.total_cost_vnd > 300000);
  // An unpriced recipe chosen by the user shows "chưa có giá đi chợ" and adds nothing.
  const unpriced = [...byId.values()].find(d => d.category !== 'drink' && d.steps?.length && d.market_cost_base == null && roleOf(d) === 'don' && (d.meal_slots || []).includes('breakfast') && !(d.allergen_tags || []).length);
  if (unpriced) {
    const p3 = (await hit(store, 'POST', '/api/v1/meal-plans/weekly', u, { meals_per_day: 3 })).data;
    const day = p3.days[0], pos = slotOf(day, 'breakfast').positions[0];
    const r = await hit(store, 'POST', `/api/v1/meal-plans/weekly/days/${day.date}/meals/breakfast`, u, { action: 'set', pos: pos.pos, dish_id: unpriced.id });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const m = slotOf(r.data.days[0], 'breakfast').positions[0].meal;
    assert.equal(m.cost_vnd, null); assert.equal(m.cost_label, 'chưa có giá đi chợ');
    assert.ok(r.data.unpriced_count >= 1); assert.match(r.data.cost_note, /chưa có giá đi chợ/);
  }
  assert.deepEqual(costOf([{ cost_vnd: 10000 }, { cost_vnd: null }]), { cost_vnd: 10000, unpriced_count: 1 });
});

test('groceries merge ingredients of every dish in the trays', async () => {
  const { store, u, plan, byId } = await setup([]);
  const g = (await hit(store, 'GET', '/api/v1/groceries/consolidated', u)).data;
  const sl = slotOf(plan.days[0], 'lunch');
  for (const p of sl.positions.filter(x => x.meal)) {
    const d = byId.get(p.meal.dish_id);
    if (d.ingredients?.length) assert.ok(g.items.some(i => i.dishes.includes(d.name)), d.name + ' in the grocery list');
  }
});

test('old 1-dish-per-meal plans are read (soft migration) and keep the user\'s dish; legacyTray/syncDay', async () => {
  const { store, u, byId } = await setup([], '0912000882');
  const ms = moduleStore(store);
  const [row] = await ms.list('M11', 'plan', { ownerId: u.user.id });
  // Rewrite the stored plan in the old shape: one dish per meal, no trays, one emptied meal.
  const oldMeal = (id, slot, locked) => ({ slot, locked, slot_label: slot, dish_id: id, name: byId.get(id).name, calories: 0, cost_vnd: 10000, per_serving_vnd: 5000 });
  await ms.update(row.id, x => ({ ...x, days: x.days.map((d, i) => ({ date: d.date,
    meals: { lunch: i === 0 ? oldMeal('DISH-D059', 'lunch', true) : i === 1 ? oldMeal('DISH-101', 'lunch', false) : null, dinner: oldMeal('DISH-105', 'dinner', false) },
    ...(i >= 2 ? { skipped: ['lunch'] } : {}) })) }));
  const r = await hit(store, 'GET', '/api/v1/meal-plans/weekly', u);
  assert.equal(r.status, 200);
  const d0 = r.data.days[0], d1 = r.data.days[1], d2 = r.data.days[2];
  const l0 = slotOf(d0, 'lunch').positions;
  assert.equal(l0.find(p => p.role === 'man').meal.dish_id, 'DISH-D059', 'old pinned dish kept in its role');
  assert.equal(l0.find(p => p.role === 'man').meal.locked, true);
  assert.deepEqual(slotOf(d1, 'lunch').positions.map(p => p.role), ['don'], 'a one-bowl dish is not forced into a tray');
  assert.equal(slotOf(d1, 'lunch').positions[0].meal.dish_id, 'DISH-101');
  assert.ok(slotOf(d2, 'lunch').positions.every(p => p.off), 'an emptied meal stays empty');
  assert.equal(slotOf(d0, 'dinner').positions.find(p => p.role === 'canh').meal.dish_id, 'DISH-105');
  const day = { meals: { lunch: null }, skipped: ['lunch'] };
  day.trays = { lunch: legacyTray(day, 'lunch', byId) };
  assert.ok(day.trays.lunch.every(p => p.off));
  syncDay(day); assert.deepEqual(day.skipped, ['lunch']);
});

test('UI M11-S01 renders tray positions with per-position actions (no new screen)', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../ui-design/src/live/m11.js', import.meta.url), 'utf8');
  for (const s of ['posAct', 'posAdd', 'data-m11-pos', '+ Thêm món', 'chưa có giá đi chợ', '🔄 Cả ngày', '📌', '🎲']) assert.ok(src.includes(s), s);
});

test('backlog-3: a week has many priced rau/canh dishes, none repeated more than twice (no allergies)', async () => {
  const { store, u, byId } = await setup([], '0912000882');
  const p = (await hit(store, 'POST', '/api/v1/meal-plans/weekly', u, { meals_per_day: 3 })).data;
  const count = { rau: new Map(), canh: new Map() };
  for (const day of p.days) for (const sl of day.slots) for (const pos of sl.positions) {
    if (!pos.meal || !count[pos.role]) continue;
    count[pos.role].set(pos.meal.dish_id, (count[pos.role].get(pos.meal.dish_id) || 0) + 1);
    assert.ok(byId.get(pos.meal.dish_id).market_cost_base > 0, pos.meal.name + ' has a market cost');
  }
  assert.ok(count.rau.size >= 6, `rau distinct ${count.rau.size}`);
  assert.ok(count.canh.size >= 5, `canh distinct ${count.canh.size}`);
  for (const m of Object.values(count)) for (const [id, n] of m) assert.ok(n <= 2, `${byId.get(id).name} ×${n}`);
});
