// M11 — Thực đơn tuần & đi chợ (M11-S01 7-day plan, M11-S02 consolidated grocery list,
// M11-S03 "Tủ lạnh có gì nấu nấy").
// The plan is built from the real catalogue through the shared candidate gate
// (src/services/candidatePipeline.js buildCandidates, mode 'cook'): allergy hard filter,
// disliked dishes, diet mode, spice cap and the per-serving budget of the user's profile.
// Stored per user as module 'M11', kind 'plan' (one active plan, rolling 7 days from its start).
// Fridge items come from the M18 contract: ms.list('M18', 'item', { ownerId }).
import crypto from 'node:crypto';
import { buildCandidates } from '../services/candidatePipeline.js';
import { localDate, addDays, isDate, dayDiff, weekdayLabel, shortDate, norm, ALLERGY_VI } from './m11m13_shared.js';
import { roleOf, ROLES, ROLE_LABEL, ROLE_EMPTY, UNPRICED_LABEL, SINGLE_ROLES, MAX_POSITIONS, defaultRoles, newPos, trayMeals, legacyTray, syncDay, costOf } from './m11_mam.js';

const M = 'M11';
const SLOT_LABEL = { breakfast: 'Sáng', lunch: 'Trưa', dinner: 'Tối' };
const slotsFor = mpd => (mpd === 3 ? ['breakfast', 'lunch', 'dinner'] : ['lunch', 'dinner']);
const round1000 = n => Math.round(n / 1000) * 1000;
const hash = s => parseInt(crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 8), 16);

// ---------------------------------------------------------------------------
// Candidate pools (shared gate; the 72h "đã ăn" cooldown is a Today rule, not a
// rule for a plan that runs a week ahead, so history is not passed in).
// ---------------------------------------------------------------------------
const ALL_SLOTS = ['breakfast', 'lunch', 'dinner'];
function pools(view, slots) {
  const out = {};
  let reasons = [];
  const any = new Map(); // dish_id → candidate: safe + cookable for at least one meal (user picks)
  // Recipes without a market cost are allowed (shown "chưa có giá đi chợ", never priced);
  // auto picks prefer priced dishes. 'snack' feeds the dessert position only.
  const OPT = { allow_unpriced_recipe: true };
  for (const slot of [...ALL_SLOTS, 'snack']) {
    if (slots.includes(slot)) continue;
    const r = buildCandidates({ ...view, suggestionHistory: [] }, { mode: 'cook', meal_slot: slot, budget_min: 0, ...OPT });
    if (slot === 'snack') out.snack = r.candidates;
    for (const c of r.candidates) if (!any.has(c.dish_id)) any.set(c.dish_id, c);
  }
  for (const slot of slots) {
    const r = buildCandidates({ ...view, suggestionHistory: [] }, { mode: 'cook', meal_slot: slot, budget_min: 0, ...OPT });
    out[slot] = r.candidates;
    if (!r.context.valid) return { invalid: true, pools: {}, any: new Map(), reasons: r.reasons };
    for (const c of r.candidates) any.set(c.dish_id, c);
    reasons = reasons.concat(r.reasons.filter(x => x.code !== 'insufficient_candidates').map(x => ({ ...x, slot })));
  }
  return { pools: out, any, reasons };
}

function mealOf(c, slot, servings, locked = false) {
  const d = c.dish;
  const priced = c.price_vnd !== null && c.price_vnd !== undefined && Number.isFinite(Number(c.price_vnd));
  return { slot, locked: Boolean(locked), slot_label: SLOT_LABEL[slot], dish_id: d.id, name: d.name, img_key: d.img_key || null,
    role: roleOf(d), calories: Number(d.calories) || 0, prep_minutes: d.prep_minutes ?? null,
    cost_vnd: priced ? round1000(c.price_vnd * servings) : null, per_serving_vnd: priced ? Math.round(c.price_vnd) : null,
    cost_known: priced, ...(priced ? {} : { cost_label: UNPRICED_LABEL }),
    vegetarian: (d.diet_flags || []).some(f => f === 'vegetarian' || f === 'vegan') };
}

/** Pick one candidate: priced first, least used this week (the plan's cooldown), not already in this
 * meal or today, not the previous pick, fits the budget share. */
function pick(pool, { uses, dayUsed, prev, target, seed, servings, exclude, trayUsed = new Set() }) {
  let list = pool.filter(c => !dayUsed.has(c.dish_id) && c.dish_id !== prev && c.dish_id !== exclude);
  if (!list.length) list = pool.filter(c => !dayUsed.has(c.dish_id) && c.dish_id !== exclude);
  // A side dish may come back at the other meal of the day; never twice in one meal.
  if (!list.length) list = pool.filter(c => !trayUsed.has(c.dish_id) && c.dish_id !== exclude);
  if (!list.length) return null;
  const unp = c => (c.price_vnd == null ? 1 : 0);
  const fits = c => (target == null || c.price_vnd == null || c.price_vnd * servings <= target ? 0 : 1);
  return [...list].sort((a, b) => unp(a) - unp(b) || (uses.get(a.dish_id) || 0) - (uses.get(b.dish_id) || 0) || fits(a) - fits(b)
    || (hash(a.dish_id + seed) % 7) - (hash(b.dish_id + seed) % 7) || b.score - a.score || a.dish_id.localeCompare(b.dish_id))[0];
}

/** Safe candidates of one role for one meal (desserts may come from snack dishes). */
function rolePool(pl, any, slot, role) {
  const base = role === 'trang_mieng' ? [...(pl[slot] || []), ...(pl.snack || []), ...(any ? any.values() : [])] : (pl[slot] || []);
  const seen = new Set();
  return base.filter(c => roleOf(c.dish) === role && !seen.has(c.dish_id) && seen.add(c.dish_id));
}

/** Fill the empty, switched-on positions of one tray; refill = also replace unpinned dishes. */
function fillTray(tray, slot, st, { pl, any, servings, seed, refill = false, onlyPos = null }) {
  let changed = 0;
  for (const p of tray) {
    if (p.off || (onlyPos && p.pos !== onlyPos)) continue;
    if (p.meal && (p.meal.locked || (!refill && !onlyPos))) continue;
    const old = p.meal;
    const c = pick(rolePool(pl, any, slot, p.role), { uses: st.uses, dayUsed: st.dayUsed, prev: st.prev, target: st.target?.() ?? null,
      seed: seed + p.pos, servings, exclude: old?.dish_id, trayUsed: new Set(trayMeals(tray).map(m => m.dish_id)) });
    if (!c) { if (!old) p.missing = true; continue; }
    delete p.missing;
    if (old) { st.dayUsed.delete(old.dish_id); st.uses.set(old.dish_id, Math.max(0, (st.uses.get(old.dish_id) || 1) - 1)); }
    p.meal = mealOf(c, slot, servings);
    if (p.meal.dish_id !== old?.dish_id) changed++;
    st.dayUsed.add(c.dish_id); st.uses.set(c.dish_id, (st.uses.get(c.dish_id) || 0) + 1); st.prev = c.dish_id;
    if (p.meal.cost_vnd) st.spent = (st.spent || 0) + p.meal.cost_vnd;
  }
  return changed;
}

const weekUses = days => {
  const uses = new Map();
  for (const d of days) for (const t of Object.values(d.trays || {})) for (const m of trayMeals(t)) uses.set(m.dish_id, (uses.get(m.dish_id) || 0) + 1);
  return uses;
};
const dayUsedOf = day => new Set(Object.values(day.trays || {}).flatMap(t => trayMeals(t).map(m => m.dish_id)));

/** Make sure every slot of a stored day has a tray (soft migration of the 1-dish shape). */
function ensureTrays(day, slots, dishesById) {
  let changed = false;
  day.trays = day.trays || {};
  for (const slot of slots) if (!Array.isArray(day.trays[slot])) { day.trays[slot] = legacyTray(day, slot, dishesById); changed = true; }
  for (const slot of Object.keys(day.trays)) if (!slots.includes(slot)) { delete day.trays[slot]; delete day.meals[slot]; changed = true; }
  for (const slot of slots) if (!(slot in day.meals)) day.meals[slot] = null;
  return changed;
}

/** keep: the old plan's days — pinned dishes (still safe), switched-off and added positions stay. */
function generateDays(pl, settings, start, seed, keep = null, any = null, dishesById = new Map()) {
  const slots = slotsFor(settings.meals_per_day);
  const kept = new Map((keep || []).map(d => [d.date, structuredClone(d)]));
  const uses = new Map();
  const positions = 7 * slots.reduce((s, sl) => s + defaultRoles(sl).length, 0);
  const st0 = { spent: 0, n: 0 };
  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    const old = kept.get(date);
    const day = { date, meals: {}, trays: {} };
    for (const slot of slots) {
      let tray;
      if (old) { ensureTrays(old, Object.keys(old.meals || {}), dishesById); tray = old.trays[slot]; }
      tray = (tray || defaultRoles(slot).map(r => newPos(r))).map(p => {
        const lockedMeal = p.meal?.locked ? p.meal : null;
        const safe = lockedMeal && any && any.get(lockedMeal.dish_id);
        return { pos: p.pos, role: p.role, meal: safe ? mealOf(safe, slot, settings.servings, true) : null, ...(p.off ? { off: true } : {}) };
      });
      day.trays[slot] = tray;
    }
    const st = { uses, dayUsed: dayUsedOf(day), prev: null, spent: st0.spent,
      target: () => (settings.weekly_budget_vnd ? (settings.weekly_budget_vnd - st.spent) / Math.max(1, positions - st0.n) : null) };
    for (const m of Object.values(day.trays).flatMap(trayMeals)) { uses.set(m.dish_id, (uses.get(m.dish_id) || 0) + 1); st.spent += m.cost_vnd || 0; }
    for (const slot of slots) { fillTray(day.trays[slot], slot, st, { pl, any, servings: settings.servings, seed: seed + ':' + i + slot }); st0.n += day.trays[slot].length; }
    st0.spent = st.spent;
    days.push(syncDay(day));
  }
  return days;
}

function readSettings(src, base = {}) {
  const num = (v, lo, hi) => (v === undefined || v === null || v === '' ? undefined
    : Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Math.round(Number(v)) : NaN);
  const servings = num(src.servings ?? src.family_size, 1, 12);
  const mpd = num(src.meals_per_day, 2, 3);
  const budget = src.weekly_budget_vnd === null ? null : num(src.weekly_budget_vnd ?? src.budget_week, 50000, 20000000);
  if ([servings, mpd, budget].some(v => Number.isNaN(v))) return { error: 'servings 1–12, meals_per_day 2–3, weekly_budget_vnd 50.000–20.000.000' };
  return { servings: servings ?? base.servings ?? 2, meals_per_day: mpd ?? base.meals_per_day ?? 2,
    weekly_budget_vnd: budget === undefined ? (base.weekly_budget_vnd ?? null) : budget };
}

// ---------------------------------------------------------------------------
// Groceries: merge recipe ingredients of the remaining days, minus fridge items.
// ---------------------------------------------------------------------------
const UNIT = { g: ['g', 1], gr: ['g', 1], gram: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], l: ['ml', 1000], lit: ['ml', 1000] };
const baseUnit = (u, amount) => {
  const k = UNIT[norm(u).replace(/\s/g, '')];
  return k ? { unit: k[0], amount: Number(amount) * k[1] } : { unit: String(u || '').trim(), amount: Number(amount) };
};
const showAmount = (unit, a) => {
  if (unit === 'vừa đủ') return { amount: null, unit: 'vừa đủ' }; // "to taste" lines have no quantity to buy
  if (unit === 'g') return a >= 1000 ? { amount: Math.round(a / 100) / 10, unit: 'kg' } : { amount: Math.round(a / 10) * 10 || Math.round(a), unit: 'g' };
  if (unit === 'ml') return a >= 1000 ? { amount: Math.round(a / 100) / 10, unit: 'lít' } : { amount: Math.round(a / 10) * 10 || Math.round(a), unit: 'ml' };
  return { amount: Math.ceil(a - 1e-9), unit }; // countable units (ổ, quả, gói…) are bought whole
};
const AISLES = [
  ['dry', 'Tinh bột & Đồ khô', /^(banh|bun|mi|gao|mien|bot|soi|o banh|com)\b/],
  ['condiment', 'Gia vị & Nước dùng', /^(nuoc|do chua|me vat|gia vi|tuong|mam)\b/],
  ['produce', 'Quầy Rau củ', /^(rau|hanh|gung|sa|ca chua|ca rot|khoai|thom|gia|nam|ngo|dua|bac ha|dau bap|bap chuoi|ot|toi|chanh|hat sen|cai)\b/],
  ['protein', 'Quầy Thịt & Cá tươi', /\b(thit|bo|heo|ga|ca|tom|cua|suon|gio|cha|trung|vit|muc)\b/],
  ['produce', 'Quầy Rau củ', /\b(rau|hanh|gung|sa|khoai|thom|gia|nam|ngo|dua|bac ha|dau bap|bap chuoi|ot|toi|chanh|hat sen)\b/]
];
const aisleOf = name => {
  const n = norm(name);
  for (const [id, , re] of AISLES) if (re.test(n)) return id;
  return 'other';
};
const AISLE_LABEL = { ...Object.fromEntries(AISLES.map(([id, label]) => [id, label])), other: 'Khác', extra: 'Tự thêm' };
const keyOf = s => 'G-' + crypto.createHash('sha1').update(s).digest('hex').slice(0, 10).toUpperCase();

/** Fridge item covers a grocery line when its name is a whole-word phrase of the ingredient
 * ("Thịt bò" ⊂ "Thịt bò tái & nạm"), or one part of the ingredient is a phrase of the fridge name. */
export function fridgeMatches(fridgeName, ingredientName) {
  const f = norm(fridgeName), g = norm(ingredientName);
  if (!f || !g) return false;
  if ((' ' + g + ' ').includes(' ' + f + ' ')) return true;
  return String(ingredientName).split(/&|,/).map(norm).filter(Boolean).some(p => (' ' + f + ' ').includes(' ' + p + ' '));
}

async function fridgeItems(ms, userId, extraNames = []) {
  const rows = userId ? await ms.list('M18', 'item', { ownerId: userId }) : [];
  const items = rows.map(r => ({ id: r.id, name: String(r.name || ''), quantity: r.quantity ?? null, unit: r.unit || '',
    compartment: r.compartment || null, expires_at: r.expires_at || null, is_demo: r.is_demo, source: 'M18' }))
    .filter(r => r.name);
  for (const n of extraNames) items.push({ id: null, name: n, quantity: null, unit: '', compartment: null, expires_at: null, source: 'query' });
  return items;
}

function groceries(plan, dishesById, fridge, today) {
  const lines = new Map();
  for (const day of plan.days) {
    if (day.date < today) continue;
    const meals = day.trays ? Object.values(day.trays).flatMap(trayMeals) : Object.values(day.meals).filter(Boolean);
    for (const meal of meals) {
      const dish = dishesById.get(meal.dish_id);
      if (!dish || !Array.isArray(dish.ingredients) || !dish.ingredients.length) continue;
      const scale = plan.servings / (Number(dish.base_servings) || 1);
      const perIngredientCost = (Number(dish.market_cost_base) || 0) * scale / dish.ingredients.length;
      for (const ing of dish.ingredients) {
        if (!ing || !ing.name) continue;
        // Recipe lines without an amount ("vừa đủ", demo recipes) are listed but never invent a quantity.
        const toTaste = ing.amount === null || ing.amount === undefined || !(Number(ing.amount) > 0) || norm(ing.unit) === 'vua du';
        const b = toTaste ? { unit: 'vừa đủ', amount: 0 } : baseUnit(ing.unit, Number(ing.amount) * scale);
        const k = norm(ing.name) + '|' + b.unit;
        const cur = lines.get(k) || { key: keyOf(k), name: ing.name, unit: b.unit, need: 0, est_cost_vnd: 0, dishes: [], img_key: ing.img_key || null };
        cur.need += b.amount; cur.est_cost_vnd += perIngredientCost;
        if (!cur.dishes.includes(dish.name)) cur.dishes.push(dish.name);
        lines.set(k, cur);
      }
    }
  }
  const used = new Set();
  const checked = plan.checked || {};
  const items = [...lines.values()].map(l => {
    const fi = fridge.findIndex((f, i) => !used.has(i) && fridgeMatches(f.name, l.name));
    let inFridge = false, fridgeAmount = null, toBuy = l.need;
    if (fi >= 0) {
      used.add(fi);
      const f = fridge[fi];
      const have = f.quantity !== null && f.quantity !== '' && Number.isFinite(Number(f.quantity)) ? baseUnit(f.unit, Number(f.quantity)) : null;
      if (have && have.unit === l.unit) { fridgeAmount = have.amount; toBuy = Math.max(0, l.need - have.amount); inFridge = toBuy === 0; }
      else inFridge = true; // quantity unknown or another unit: the user has it, check the amount
    }
    const need = showAmount(l.unit, l.need), buy = showAmount(l.unit, toBuy);
    return { id: l.key, key: l.key, name: l.name, amount: need.amount, unit: need.unit,
      to_buy_amount: inFridge && fridgeAmount === null ? 0 : buy.amount, to_buy_unit: buy.unit,
      in_fridge: inFridge, partly_in_fridge: !inFridge && fridgeAmount !== null && fridgeAmount > 0,
      fridge_item: fi >= 0 ? { name: fridge[fi].name, quantity: fridge[fi].quantity, unit: fridge[fi].unit } : null,
      aisle: aisleOf(l.name), est_cost_vnd: round1000(l.est_cost_vnd), dishes: l.dishes, img_key: l.img_key,
      checked: !!checked[l.key], bought: !!checked[l.key], extra: false };
  });
  for (const x of plan.extra_items || []) items.push({ ...x, key: x.id, aisle: 'extra', in_fridge: false, checked: !!x.checked, bought: !!x.checked, extra: true, est_cost_vnd: null, dishes: [] });
  const order = ['protein', 'produce', 'dry', 'condiment', 'other', 'extra'];
  const aisles = order.map(id => {
    const list = items.filter(i => i.aisle === id);
    const toBuy = list.filter(i => !i.in_fridge);
    return { id, label: AISLE_LABEL[id], items: list, est_cost_vnd: round1000(toBuy.reduce((s, i) => s + (i.est_cost_vnd || 0), 0)) };
  }).filter(a => a.items.length);
  const toBuy = items.filter(i => !i.in_fridge);
  return { items, aisles, total_items: items.length, to_buy_count: toBuy.length,
    checked_count: toBuy.filter(i => i.checked).length, in_fridge_count: items.filter(i => i.in_fridge).length,
    est_cost_vnd: round1000(toBuy.reduce((s, i) => s + (i.est_cost_vnd || 0), 0)),
    fridge_count: fridge.length, cost_note: 'Ước tính theo giá chợ tham khảo của công thức' };
}

// ---------------------------------------------------------------------------
function present(plan, ctx, view, groc, extra = {}) {
  const today = localDate();
  const days = plan.days.map(d => {
    const trays = d.trays || Object.fromEntries(Object.entries(d.meals).map(([s, m]) => [s, [{ pos: 'P0', role: m?.role || 'don', meal: m, ...(m ? {} : { off: true }) }]]));
    const slotsView = Object.entries(trays).map(([slot, tray]) => {
      const meals = trayMeals(tray), cost = costOf(meals);
      return { slot, slot_label: SLOT_LABEL[slot], is_tray: tray.length > 1 || tray.some(p => p.role !== 'don'),
        positions: tray.map(p => ({ pos: p.pos, role: p.role, role_label: ROLE_LABEL[p.role] || p.role, off: !!p.off, meal: p.off ? null : p.meal || null,
          note: p.off ? 'Đã tắt' : p.meal ? null : ROLE_EMPTY[p.role] || 'Chưa có món phù hợp' })),
        dish_name: meals.map(m => m.name).join(' + '), cost_vnd: cost.cost_vnd, unpriced_count: cost.unpriced_count,
        calories: meals.reduce((s, m) => s + m.calories, 0) };
    });
    const real = Object.values(trays).flatMap(trayMeals);
    const cost = costOf(real);
    const slotsList = Object.keys(trays);
    return { date: d.date, day: weekdayLabel(d.date), date_label: shortDate(d.date), is_today: d.date === today,
      is_past: d.date < today, meals: d.meals, skipped: d.skipped || [], slots: slotsView,
      dish_name: slotsView.map(s => s.dish_name).filter(Boolean).join(' · '),
      calories: real.reduce((s, m) => s + m.calories, 0),
      est_market_cost_vnd: cost.cost_vnd, unpriced_count: cost.unpriced_count,
      all_vegetarian: real.length > 0 && real.every(m => m.vegetarian),
      missing_meals: slotsList.filter(s => !trayMeals(trays[s]).length).length };
  });
  const total = days.reduce((s, d) => s + d.est_market_cost_vnd, 0);
  const unpriced = days.reduce((s, d) => s + d.unpriced_count, 0);
  const all = plan.days.flatMap(d => (d.trays ? Object.values(d.trays).flatMap(trayMeals) : Object.values(d.meals).filter(Boolean)));
  const profile = view.userProfile || {};
  return { id: plan.id || null, saved: !!plan.id, start_date: plan.start_date, end_date: addDays(plan.start_date, 6),
    servings: plan.servings, family_size: plan.servings, meals_per_day: plan.meals_per_day,
    weekly_budget_vnd: plan.weekly_budget_vnd ?? null, total_cost_vnd: total, unpriced_count: unpriced,
    cost_note: unpriced ? `Chưa tính ${unpriced} món chưa có giá đi chợ` : null,
    over_budget: plan.weekly_budget_vnd ? total > plan.weekly_budget_vnd : false,
    total_calories: days.reduce((s, d) => s + d.calories, 0),
    applied_allergies: (profile.hard_allergies || []).map(t => ({ tag: t, label: ALLERGY_VI[t] || t })),
    diet_mode: profile.diet_mode || null, per_serving_budget_max: Number(profile.budget_max) || null,
    locked_meals: all.filter(m => m.locked).length,
    distinct_dishes: new Set(all.map(m => m.dish_id)).size, role_labels: ROLE_LABEL,
    days, groceries: groc, consolidated_groceries: groc.items, updated_at: plan.updated_at || null, ...extra };
}

async function context(ctx) {
  const view = await ctx.view();
  const dishesById = new Map((view.dishes || []).map(d => [d.id, d]));
  return { view, dishesById };
}

async function loadPlan(ctx) {
  if (!ctx.userId) return null;
  const rows = await ctx.ms.list(M, 'plan', { ownerId: ctx.userId });
  return rows[rows.length - 1] || null;
}

/** Soft-migrate old days to trays, re-check every stored dish against the current profile
 * (unsafe ones are swapped within their role) and fill empty switched-on positions. */
function reconcile(plan, pl, any = new Map(), dishesById = new Map()) {
  let replaced = 0, changed = false;
  const slots = slotsFor(plan.meals_per_day);
  for (const d of plan.days) if (ensureTrays(d, slots, dishesById)) changed = true;
  const uses = weekUses(plan.days);
  for (const d of plan.days) {
    const st = { uses, dayUsed: dayUsedOf(d), prev: null };
    for (const slot of slots) {
      for (const p of d.trays[slot]) {
        if (!p.meal) continue;
        // Safety first: a stored dish (pinned or not) that is no longer safe leaves the tray.
        if (!any.has(p.meal.dish_id) || roleOf(any.get(p.meal.dish_id).dish) === null) {
          st.dayUsed.delete(p.meal.dish_id); p.meal = null; p.unsafe = true; replaced++; changed = true;
        }
      }
      const before = JSON.stringify(d.trays[slot]);
      fillTray(d.trays[slot], slot, st, { pl, any, servings: plan.servings, seed: 'safe:' + d.date + slot });
      for (const p of d.trays[slot]) delete p.unsafe;
      if (JSON.stringify(d.trays[slot]) !== before) changed = true;
    }
    syncDay(d);
  }
  return { replaced, changed };
}

/** Put a chosen dish into a tray (pos given, or the position of the dish's role). Returns an error response or null. */
function setDish(util, c, p, plan, day, slot, pos, id, locked, legacy) {
  const cand = (p.pools[slot] || []).find(x => x.dish_id === id) || p.any.get(id);
  if (!cand) {
    if (!c.dishesById.has(id)) return util.notFound('Không tìm thấy món');
    return { status: 422, data: { error: 'Món không phù hợp hồ sơ của bạn (dị ứng, chế độ ăn, ngân sách hoặc không có công thức nấu)', dish_id: id } };
  }
  const tray = day.trays[slot];
  const role = roleOf(cand.dish);
  const dup = tray.find(x => x !== pos && !x.off && x.meal?.dish_id === id);
  if (dup && legacy && !pos) pos = dup;
  else if (dup) return { status: 409, data: { error: 'Món này đã có trong bữa', dish_id: id } };
  if (pos && legacy) { tray.splice(tray.indexOf(pos), 1); tray.unshift(pos); }
  else if (!pos) {
    // Legacy one-dish choice: a single dish (phở, bún…) replaces the tray; a tray dish fills its role.
    if (role === 'don' && legacy) { day.trays[slot] = [newPos('don', mealOf(cand, slot, plan.servings, locked))]; return null; }
    for (const x of tray) if (tray.every(y => y.off)) delete x.off;
    pos = tray.find(x => x.role === role && !x.off) || tray.find(x => !x.off) || tray[0];
    tray.splice(tray.indexOf(pos), 1); tray.unshift(pos); // the dish chosen for the meal leads it
  }
  delete pos.off; delete pos.missing;
  pos.meal = mealOf(cand, slot, plan.servings, locked);
  return null;
}

async function respond(ctx, plan, { view, dishesById }, extraFridge = [], extra = {}) {
  const fridge = await fridgeItems(ctx.ms, ctx.userId, extraFridge);
  return present(plan, ctx, view, groceries(plan, dishesById, fridge, localDate()), extra);
}

async function currentPlan(ctx, c) {
  let plan = await loadPlan(ctx);
  const today = localDate();
  const slots = plan ? slotsFor(plan.meals_per_day) : slotsFor(2);
  const p = pools(c.view, slots);
  if (p.invalid) return { error: ctx.util.bad('Hồ sơ khẩu vị chưa hợp lệ (ngân sách/chế độ ăn). Hãy cập nhật hồ sơ.') };
  if (plan && dayDiff(plan.start_date, today) >= 7) plan = null; // the week is over: start a new one
  if (!plan) {
    const settings = readSettings({}, {});
    const days = generateDays(p.pools, settings, today, 'w0', null, p.any, c.dishesById);
    plan = await ctx.ms.insert({ module: M, kind: 'plan', ownerId: ctx.userId,
      data: { start_date: today, ...settings, days, seed: 0, checked: {}, extra_items: [] } });
    return { plan, reasons: p.reasons };
  }
  const copy = structuredClone(plan);
  const { replaced, changed } = reconcile(copy, p.pools, p.any, c.dishesById);
  if (changed) plan = await ctx.ms.update(plan.id, cur => ({ ...cur, days: copy.days }));
  return { plan, reasons: p.reasons, replaced };
}

// ---------------------------------------------------------------------------
// M11-S03: dishes from what is in the fridge (safe, cookable dishes only).
// ---------------------------------------------------------------------------
async function fridgeSuggestions(ctx, names) {
  const { view } = await context(ctx);
  const fridge = await fridgeItems(ctx.ms, ctx.userId, names);
  const seen = new Map();
  for (const slot of ['breakfast', 'lunch', 'dinner', 'snack']) {
    const r = buildCandidates({ ...view, suggestionHistory: [] }, { mode: 'cook', meal_slot: slot, budget_min: 0, budget_max: 100000000 });
    for (const c of r.candidates) if (!seen.has(c.dish_id)) seen.set(c.dish_id, c);
  }
  const now = Date.now();
  const soon = f => f.expires_at && Number.isFinite(Date.parse(f.expires_at)) && Date.parse(f.expires_at) - now <= 2 * 86400000;
  const suggestions = [];
  for (const c of seen.values()) {
    const ings = c.dish.ingredients || [];
    const matched = [], missing = [], expiring = [];
    for (const ing of ings) {
      const f = fridge.find(x => fridgeMatches(x.name, ing.name));
      if (f) { matched.push(ing.name); if (soon(f)) expiring.push(f.name); } else missing.push(ing.name);
    }
    if (!matched.length) continue;
    suggestions.push({ dish_id: c.dish.id, name: c.dish.name, img_key: c.dish.img_key || null, prep_minutes: c.dish.prep_minutes ?? null,
      matched, missing, match_pct: Math.round(matched.length / ings.length * 100), uses_expiring: expiring });
  }
  suggestions.sort((a, b) => b.uses_expiring.length - a.uses_expiring.length || b.match_pct - a.match_pct
    || (a.prep_minutes ?? 999) - (b.prep_minutes ?? 999) || a.dish_id.localeCompare(b.dish_id));
  const imgFor = name => {
    for (const d of view.dishes || []) for (const i of d.ingredients || []) if (i.img_key && fridgeMatches(name, i.name)) return i.img_key;
    return null;
  };
  const items = fridge.map(f => ({ ...f, expiring_soon: !!soon(f), img_key: imgFor(f.name) }))
    .sort((a, b) => (a.expires_at || '9999').localeCompare(b.expires_at || '9999'));
  const profile = view.userProfile || {};
  return { fridge: items, fridge_count: items.length, suggestions: suggestions.slice(0, 5), source: 'M18',
    applied_allergies: (profile.hard_allergies || []).map(t => ({ tag: t, label: ALLERGY_VI[t] || t })) };
}

const ingredientList = (ctx, raw) => (Array.isArray(raw) ? raw : String(raw || '').split(','))
  .map(s => ctx.util.cleanText(s, 60)).filter(Boolean).slice(0, 30);

export default {
  id: M,
  personalKinds: ['plan'],
  async route(ctx) {
    const { method, pathname, searchParams, body, util, userId } = ctx;
    const isPlan = pathname === '/api/v1/meal-plans/weekly' || pathname === '/api/v1/meal-planner/weekly';

    if (isPlan && method === 'GET') {
      const c = await context(ctx);
      const extraFridge = ingredientList(ctx, searchParams.get('fridge'));
      const custom = ['family_size', 'servings', 'meals_per_day', 'weekly_budget_vnd'].some(k => searchParams.has(k));
      if (!userId || custom) {
        // Preview (not stored): anonymous visitors, or settings tried before saving.
        const base = userId ? (await loadPlan(ctx)) || {} : {};
        const settings = readSettings(Object.fromEntries(searchParams), base);
        if (settings.error) return util.bad(settings.error);
        const p = pools(c.view, slotsFor(settings.meals_per_day));
        if (p.invalid) return util.bad('Hồ sơ khẩu vị chưa hợp lệ');
        const today = localDate();
        const plan = { start_date: today, ...settings, days: generateDays(p.pools, settings, today, 'preview', null, p.any, c.dishesById), checked: {}, extra_items: [] };
        return { status: 200, data: await respond(ctx, plan, c, extraFridge, { preview: true, reasons: p.reasons }) };
      }
      const cur = await currentPlan(ctx, c);
      if (cur.error) return cur.error;
      return { status: 200, data: await respond(ctx, cur.plan, c, extraFridge, { preview: false, reasons: cur.reasons, replaced_for_safety: cur.replaced || 0 }) };
    }

    // Regenerate the whole week (optionally with new settings).
    if (isPlan && method === 'POST') {
      if (!userId) return util.unauthorized();
      const c = await context(ctx);
      const old = await loadPlan(ctx);
      const settings = readSettings(body, old || {});
      if (settings.error) return util.bad(settings.error);
      const p = pools(c.view, slotsFor(settings.meals_per_day));
      if (p.invalid) return util.bad('Hồ sơ khẩu vị chưa hợp lệ');
      const today = localDate();
      const seed = (old?.seed || 0) + 1;
      // Locked (chosen) meals and removed slots are kept; servings/meals changes re-price them.
      const keep = body.keep_locked === false ? null : (old?.days || []);
      const data = { start_date: today, ...settings, days: generateDays(p.pools, settings, today, 'w' + seed, keep, p.any, c.dishesById), seed, checked: {}, extra_items: old?.extra_items || [] };
      const plan = old ? await ctx.ms.update(old.id, cur => ({ ...cur, ...data })) : await ctx.ms.insert({ module: M, kind: 'plan', ownerId: userId, data });
      return { status: 200, data: await respond(ctx, plan, c, [], { preview: false, reasons: p.reasons }) };
    }

    // Manual choice (legacy, one dish per meal): days: [{ date, meals: { lunch: 'DISH-105' | null | { dish_id?, locked? } } }]
    //   'DISH-…' → that dish goes into the tray position of its role (pinned unless lock:false);
    //   null → the whole meal is switched off (kept off on regenerate); { locked } → pin the main dish.
    if (isPlan && (method === 'PUT' || method === 'PATCH')) {
      if (!userId) return util.unauthorized();
      if (!Array.isArray(body.days) || !body.days.length || body.days.length > 7) return util.bad('days phải là danh sách 1–7 ngày { date, meals: { lunch: dish_id } }');
      const c = await context(ctx);
      const cur = await currentPlan(ctx, c);
      if (cur.error) return cur.error;
      const plan = structuredClone(cur.plan);
      const p = pools(c.view, slotsFor(plan.meals_per_day));
      const lockDefault = body.lock !== false;
      for (const d of body.days) {
        const day = plan.days.find(x => x.date === d?.date);
        if (!day) return util.bad(`Ngày ${util.cleanText(d?.date, 12) || '?'} không thuộc thực đơn tuần này (date: YYYY-MM-DD)`);
        if (!d.meals || typeof d.meals !== 'object') return util.bad('meals là bắt buộc');
        for (const [slot, val] of Object.entries(d.meals)) {
          if (!(slot in day.meals)) return util.bad(`Bữa ${util.cleanText(slot, 12)} không có trong thực đơn`);
          const tray = day.trays[slot];
          if (val === null) { for (const x of tray) { x.off = true; } continue; }
          const obj = typeof val === 'object' ? val : { dish_id: val };
          if (obj.dish_id === undefined) {
            if (typeof obj.locked !== 'boolean') return util.bad('meals.<bữa> là dish_id, null hoặc { locked: true|false }');
            const main = tray.find(x => !x.off && x.meal && x.meal.dish_id === day.meals[slot]?.dish_id);
            if (!main) return util.bad('Bữa này đang trống, chọn món trước khi ghim');
            main.meal = { ...main.meal, locked: obj.locked };
            continue;
          }
          const r = setDish(util, c, p, plan, day, slot, null, util.cleanText(obj.dish_id, 32), typeof obj.locked === 'boolean' ? obj.locked : lockDefault, true);
          if (r) return r;
        }
        syncDay(day);
      }
      const saved = await ctx.ms.update(plan.id, x => ({ ...x, days: plan.days }));
      return { status: 200, data: await respond(ctx, saved, c, [], { preview: false }) };
    }

    // One position of a meal tray: POST /meal-plans/weekly/days/:date/meals/:slot
    //   { action: set (dish_id) | lock | unlock | off | on | suggest | add (role) | remove, pos }
    const tm = pathname.match(/^\/api\/v1\/meal-plans\/weekly\/days\/([^/]+)\/meals\/([a-z]+)$/);
    if (tm && method === 'POST') {
      if (!userId) return util.unauthorized();
      const c = await context(ctx);
      const cur = await currentPlan(ctx, c);
      if (cur.error) return cur.error;
      const plan = structuredClone(cur.plan);
      const day = isDate(tm[1]) && plan.days.find(d => d.date === tm[1]);
      if (!day) return util.notFound('Ngày không thuộc thực đơn tuần này');
      const slot = tm[2];
      if (!day.trays?.[slot]) return util.bad('Bữa không có trong thực đơn');
      const tray = day.trays[slot];
      const action = String(body.action || '');
      const p = pools(c.view, slotsFor(plan.meals_per_day));
      const pos = action === 'add' ? null : tray.find(x => x.pos === body.pos);
      if (action !== 'add' && !pos) return util.notFound('Không có vị trí món này trong bữa');
      let note = null;
      if (action === 'add') {
        const role = String(body.role || '');
        if (!ROLES.includes(role)) return util.bad('role phải là ' + ROLES.join(' | '));
        if (tray.length >= MAX_POSITIONS) return util.bad(`Một bữa tối đa ${MAX_POSITIONS} món`);
        if (SINGLE_ROLES.has(role) && tray.some(x => x.role === role && !x.off)) return util.bad(`Bữa này đã có ${ROLE_LABEL[role].toLowerCase()}`);
        const np = newPos(role);
        tray.push(np);
        const st = { uses: weekUses(plan.days), dayUsed: dayUsedOf(day), prev: null };
        fillTray(tray, slot, st, { pl: p.pools, any: p.any, servings: plan.servings, seed: 'add' + Date.now(), onlyPos: np.pos });
        if (!np.meal) note = ROLE_EMPTY[role];
      } else if (action === 'remove') {
        day.trays[slot] = tray.filter(x => x !== pos);
      } else if (action === 'lock' || action === 'unlock') {
        if (!pos.meal || pos.off) return util.bad('Vị trí này đang trống, chọn món trước khi ghim');
        pos.meal = { ...pos.meal, locked: action === 'lock' };
      } else if (action === 'off') { pos.off = true; }
      else if (action === 'on') {
        if (SINGLE_ROLES.has(pos.role) && tray.some(x => x !== pos && x.role === pos.role && !x.off)) return util.bad(`Bữa này đã có ${ROLE_LABEL[pos.role].toLowerCase()}`);
        delete pos.off;
        if (pos.meal && !p.any.has(pos.meal.dish_id)) pos.meal = null;
        if (!pos.meal) {
          fillTray(tray, slot, { uses: weekUses(plan.days), dayUsed: dayUsedOf(day), prev: null }, { pl: p.pools, any: p.any, servings: plan.servings, seed: 'on' + Date.now(), onlyPos: pos.pos });
          if (!pos.meal) note = ROLE_EMPTY[pos.role];
        }
      } else if (action === 'suggest') {
        delete pos.off;
        const old = pos.meal;
        if (old) pos.meal = { ...old, locked: false };
        const ch = fillTray(tray, slot, { uses: weekUses(plan.days), dayUsed: dayUsedOf(day), prev: null }, { pl: p.pools, any: p.any, servings: plan.servings, seed: 's' + Date.now(), onlyPos: pos.pos, refill: true });
        if (!ch) { if (old) pos.meal = old; note = old ? `Không còn ${ROLE_LABEL[pos.role].toLowerCase()} an toàn khác cho bữa này theo hồ sơ của bạn` : ROLE_EMPTY[pos.role]; }
      } else if (action === 'set') {
        const r = setDish(util, c, p, plan, day, slot, pos, util.cleanText(body.dish_id, 32), body.lock !== false, false);
        if (r) return r;
      } else return util.bad('action phải là set | lock | unlock | off | on | suggest | add | remove');
      syncDay(day);
      const saved = await ctx.ms.update(plan.id, x => ({ ...x, days: plan.days }));
      return { status: 200, data: await respond(ctx, saved, c, [], { preview: false, note }) };
    }

    // Picker for one meal / one tray position: the safe, cookable catalogue (same gate as the plan;
    // drinks never), search q, region, meal (default: the slot; 'all'), role (món mặn/canh/rau…).
    if (pathname === '/api/v1/meal-plans/weekly/options' && method === 'GET') {
      const c = await context(ctx);
      const p = pools(c.view, ALL_SLOTS);
      if (p.invalid) return util.bad('Hồ sơ khẩu vị chưa hợp lệ');
      const meal = searchParams.get('meal') || searchParams.get('slot') || 'all';
      if (meal !== 'all' && !ALL_SLOTS.includes(meal)) return util.bad('meal phải là breakfast | lunch | dinner | all');
      const region = searchParams.get('region') || '';
      if (region && !['bac', 'trung', 'nam', 'toan_quoc'].includes(region)) return util.bad('region phải là bac | trung | nam | toan_quoc');
      const role = searchParams.get('role') || '';
      if (role && !ROLES.includes(role)) return util.bad('role phải là ' + ROLES.join(' | '));
      const q = norm(util.cleanText(searchParams.get('q'), 60) || '');
      const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit')) || 20));
      const offset = Math.max(0, Number(searchParams.get('offset')) || 0);
      const servings = (await loadPlan(ctx))?.servings || 2;
      const base = meal === 'all' || role === 'trang_mieng' ? [...p.any.values()] : p.pools[meal] || [];
      const list = base
        .filter(x => (!region || x.dish.region === region) && (!q || norm(x.dish.name).includes(q)) && (!role || roleOf(x.dish) === role))
        .sort((a, b) => (q ? norm(a.dish.name).indexOf(q) - norm(b.dish.name).indexOf(q) : 0) || b.score - a.score || a.dish.name.localeCompare(b.dish.name, 'vi'));
      const profile = c.view.userProfile || {};
      return { status: 200, data: {
        items: list.slice(offset, offset + limit).map(x => { const m = mealOf(x, meal === 'all' ? 'lunch' : meal, servings); return { dish_id: x.dish_id, name: x.dish.name, region: x.dish.region || null, img_key: x.dish.img_key || null,
          meal_slots: x.dish.meal_slots || [], calories: Number(x.dish.calories) || 0, prep_minutes: x.dish.prep_minutes ?? null,
          role: m.role, role_label: ROLE_LABEL[m.role] || null,
          per_serving_vnd: m.per_serving_vnd, cost_vnd: m.cost_vnd, cost_known: m.cost_known, cost_label: m.cost_label || null, is_demo: !!x.dish.is_demo,
          vegetarian: m.vegetarian }; }),
        total: list.length, offset, limit, meal, role: role || null, region: region || null, q: q || null,
        note: role && !list.length ? ROLE_EMPTY[role] : null,
        applied_allergies: (profile.hard_allergies || []).map(t => ({ tag: t, label: ALLERGY_VI[t] || t })) } };
    }

    // Regenerate one day (or one meal of it): POST /meal-plans/weekly/days/:date/regenerate { slot? }
    // Unpinned, switched-on positions get new dishes; pinned 📌 and switched-off ones stay.
    const regen = pathname.match(/^\/api\/v1\/meal-plans\/weekly\/days\/([^/]+)\/regenerate$/);
    if (regen && method === 'POST') {
      if (!userId) return util.unauthorized();
      const c = await context(ctx);
      const cur = await currentPlan(ctx, c);
      if (cur.error) return cur.error;
      const plan = structuredClone(cur.plan);
      const date = regen[1];
      const day = isDate(date) && plan.days.find(d => d.date === date);
      if (!day) return util.notFound('Ngày không thuộc thực đơn tuần này');
      const slots = slotsFor(plan.meals_per_day);
      const only = body.slot === undefined ? null : String(body.slot);
      if (only && !slots.includes(only)) return util.bad('slot phải là ' + slots.join(' | '));
      const p = pools(c.view, slots);
      const seed = (plan.seed || 0) + 1;
      const st = { uses: weekUses(plan.days), dayUsed: dayUsedOf(day), prev: null };
      let changed = 0;
      for (const slot of only ? [only] : slots) {
        const tray = day.trays[slot];
        // "Gợi ý khác" on one meal: an emptied meal comes back; one pick per meal is re-rolled.
        if (only && tray.every(x => x.off)) for (const x of tray) delete x.off;
        if (only) for (const x of tray) if (x.meal?.locked) x.meal = { ...x.meal, locked: false };
        changed += fillTray(tray, slot, st, { pl: p.pools, any: p.any, servings: plan.servings, seed: 'r' + seed + date + slot, refill: true });
      }
      syncDay(day);
      const saved = await ctx.ms.update(plan.id, x => ({ ...x, days: plan.days, seed }));
      return { status: 200, data: await respond(ctx, saved, c, [], { preview: false, changed_meals: changed,
        note: changed ? null : 'Không còn món an toàn khác cho ngày này theo hồ sơ của bạn' }) };
    }

    if (pathname === '/api/v1/groceries/consolidated' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const c = await context(ctx);
      const cur = await currentPlan(ctx, c);
      if (cur.error) return cur.error;
      const data = await respond(ctx, cur.plan, c, ingredientList(ctx, searchParams.get('fridge')));
      return { status: 200, data: { plan_id: data.id, start_date: data.start_date, end_date: data.end_date, servings: data.servings,
        days_count: data.days.filter(d => !d.is_past).length, ...data.groceries } };
    }

    if (pathname === '/api/v1/groceries/clear-bought' && method === 'POST') {
      if (!userId) return util.unauthorized();
      const c = await context(ctx);
      const cur = await currentPlan(ctx, c);
      if (cur.error) return cur.error;
      const beforeExtras = (cur.plan.extra_items || []).length;
      const clearedChecked = Object.values(cur.plan.checked || {}).filter(Boolean).length;
      const removedExtras = (cur.plan.extra_items || []).filter(e => e.checked).length;
      const updated = await ctx.ms.update(cur.plan.id, x => ({
        ...x,
        checked: {},
        extra_items: (x.extra_items || []).filter(e => !e.checked)
      }));
      const data = await respond(ctx, updated, c, ingredientList(ctx, searchParams.get('fridge')));
      return {
        status: 200,
        data: {
          cleared_count: clearedChecked + removedExtras,
          removed_extra_count: removedExtras,
          remaining_extra_count: beforeExtras - removedExtras,
          plan_id: data.id,
          ...data.groceries
        }
      };
    }

    if (pathname === '/api/v1/groceries/items' && method === 'POST') {
      if (!userId) return util.unauthorized();
      const name = util.cleanText(body.name, 60);
      if (!name) return util.bad('name là bắt buộc');
      const amount = body.amount === undefined || body.amount === '' ? null : Number(body.amount);
      if (amount !== null && !(Number.isFinite(amount) && amount > 0 && amount <= 100000)) return util.bad('amount phải là số dương');
      const c = await context(ctx);
      const cur = await currentPlan(ctx, c);
      if (cur.error) return cur.error;
      const item = { id: 'X-' + crypto.randomUUID().slice(0, 8).toUpperCase(), name, amount, unit: util.cleanText(body.unit, 16), checked: false };
      const plan = await ctx.ms.update(cur.plan.id, x => ({ ...x, extra_items: [...(x.extra_items || []), item].slice(-50) }));
      return { status: 201, data: { ...item, plan_id: plan.id } };
    }

    const item = pathname.match(/^\/api\/v1\/groceries\/items\/([^/]+)$/);
    if (item && (method === 'PATCH' || method === 'DELETE')) {
      const plan = await loadPlan(ctx);
      if (!plan) return util.notFound('Chưa có thực đơn tuần');
      const id = item[1];
      if (method === 'DELETE') {
        if (!(plan.extra_items || []).some(x => x.id === id)) return util.notFound('Chỉ xoá được mục bạn tự thêm');
        await ctx.ms.update(plan.id, x => ({ ...x, extra_items: x.extra_items.filter(e => e.id !== id) }));
        return { status: 200, data: { deleted: true, id } };
      }
      const v = body.checked ?? body.bought;
      if (typeof v !== 'boolean') return util.bad('checked (true/false) là bắt buộc');
      const c = await context(ctx);
      const data = await respond(ctx, plan, c);
      const line = data.groceries.items.find(i => i.id === id);
      if (!line) return util.notFound('Không có mục này trong giỏ đi chợ');
      await ctx.ms.update(plan.id, x => line.extra
        ? { ...x, extra_items: x.extra_items.map(e => (e.id === id ? { ...e, checked: v } : e)) }
        : { ...x, checked: { ...(x.checked || {}), [id]: v } });
      return { status: 200, data: { ...line, checked: v, bought: v } };
    }

    if (pathname === '/api/v1/meal-plans/fridge-suggestions' && method === 'GET')
      return { status: 200, data: await fridgeSuggestions(ctx, ingredientList(ctx, searchParams.get('ingredients'))) };
    if (pathname === '/api/v1/dishes/by-ingredients' && method === 'POST')
      return { status: 200, data: await fridgeSuggestions(ctx, ingredientList(ctx, body.ingredients)) };

    return null;
  }
};
