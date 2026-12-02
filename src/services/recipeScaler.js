// =============================================================================
// RECIPE SCALER + COOKING TIME (M2 "Tự nấu tại nhà" scaler & Cooking Mode, docs/RECIPES_COOKING.md)
//
// scaleRecipe(dish, servings, {start, eatAt}) → the recipe view used by
//   GET /api/v1/dishes/:id/recipe?servings=N&start=HH:MM&eat_at=HH:MM
// - amounts: exact `scaled_amount` (same as the M2 detail contract) + kitchen-rounded
//   `kitchen_amount`/`kitchen_unit`/`display` (g/ml in 1/5/10 steps, kg/lít in 0.1,
//   quả/củ… in 0.5, tép/lá… whole, spoons in 0.5, tiny spoon amounts → "1 nhúm",
//   "vừa đủ" never scaled).
// - cost: market_cost_base × servings/base (an ESTIMATE when the recipe says so).
// - time: prep scales ~f^0.7, active cooking ~f^0.4 (batches), wait/passive (ướp, ninh,
//   hầm, hấp) do not scale. Critical path: active steps need the cook, wait/passive steps
//   do not; a parallel_ok step only waits for the last non-parallel step, any other step
//   waits for everything before it.
// Pure functions: no I/O, shared by the API, tests and the build script.
// =============================================================================

const ALIASES = {
  g: 'g', gr: 'g', gram: 'g', gam: 'g', grams: 'g',
  kg: 'kg', kí: 'kg', ký: 'kg', kilogram: 'kg', 'kg.': 'kg',
  ml: 'ml', mililit: 'ml', 'mi li lít': 'ml',
  l: 'lít', lít: 'lít', lit: 'lít', litre: 'lít', liter: 'lít',
  'muỗng canh': 'muỗng canh', 'thìa canh': 'muỗng canh', 'muỗng lớn': 'muỗng canh', 'thìa lớn': 'muỗng canh', tbsp: 'muỗng canh', 'muỗng súp': 'muỗng canh', 'thìa súp': 'muỗng canh',
  'muỗng cà phê': 'muỗng cà phê', 'thìa cà phê': 'muỗng cà phê', 'muỗng nhỏ': 'muỗng cà phê', 'thìa nhỏ': 'muỗng cà phê', tsp: 'muỗng cà phê', 'muỗng café': 'muỗng cà phê',
  trái: 'quả', quả: 'quả', củ: 'củ', cây: 'cây', tép: 'tép', nhánh: 'nhánh', lá: 'lá', bó: 'bó', miếng: 'miếng', bìa: 'miếng', con: 'con',
  chén: 'chén', bát: 'bát', gói: 'gói', nhúm: 'nhúm', 'vừa đủ': 'vừa đủ', ít: 'vừa đủ', 'tùy thích': 'vừa đủ', 'tuỳ thích': 'vừa đủ', 'tùy khẩu vị': 'vừa đủ',
  cái: 'cái', khúc: 'khúc', lát: 'lát', viên: 'viên', ổ: 'ổ', tai: 'tai', ly: 'ly', cốc: 'ly', giọt: 'giọt', hộp: 'hộp', lon: 'lon', bịch: 'gói', túi: 'gói', nắm: 'nắm'
};
export const KITCHEN_UNITS = [...new Set(Object.values(ALIASES))];
const HALF = new Set(['quả', 'củ', 'chén', 'bát', 'bó', 'cây', 'khúc', 'nhánh', 'ly', 'hộp', 'nắm']);
const WHOLE = new Set(['giọt', 'tép', 'lá', 'miếng', 'lát', 'con', 'cái', 'gói', 'viên', 'tai', 'ổ', 'lon', 'nhúm']);
const lc = (s) => String(s ?? '').normalize('NFC').trim().toLowerCase();

/** Canonical unit; amount null/≤0 or a "to taste" unit → {amount:null, unit:'vừa đủ'}. */
export function normaliseUnit(unit, amount) {
  const u = ALIASES[lc(unit)] || lc(unit) || '';
  const a = amount === null || amount === undefined || amount === '' ? null : Number(amount);
  if (u === 'vừa đủ' || a === null || !Number.isFinite(a) || a <= 0) return { amount: null, unit: 'vừa đủ' };
  return { amount: a, unit: u || 'phần' };
}

const isToTaste = (ing) => ing.amount === null || ing.amount === undefined || lc(ing.unit) === 'vừa đủ' || !Number.isFinite(Number(ing.amount)) || Number(ing.amount) <= 0;
const roundTo = (v, step) => Math.round(v / step) * step;
const fix = (v) => Number(v.toFixed(3));

/** Kitchen-friendly amount for an already scaled quantity. */
export function kitchenRound(value, unit) {
  const u = ALIASES[lc(unit)] || lc(unit);
  if (!(value > 0)) return { amount: null, unit: 'vừa đủ' };
  if (u === 'kg') return value >= 1 ? { amount: fix(roundTo(value, 0.1)), unit: 'kg' } : kitchenRound(value * 1000, 'g');
  if (u === 'lít') return value >= 1 ? { amount: fix(roundTo(value, 0.1)), unit: 'lít' } : kitchenRound(value * 1000, 'ml');
  if (u === 'g' || u === 'ml') {
    if (value >= 1000) return { amount: fix(roundTo(value / 1000, 0.1)), unit: u === 'g' ? 'kg' : 'lít' };
    const step = value < 20 ? 1 : value < 100 ? 5 : 10;
    return { amount: Math.max(1, roundTo(value, step)), unit: u };
  }
  if (u === 'muỗng canh') {
    if (value < 0.5) return kitchenRound(value * 3, 'muỗng cà phê');
    return { amount: fix(roundTo(value, 0.5)), unit: u };
  }
  if (u === 'muỗng cà phê') {
    if (value < 0.375) return { amount: 1, unit: 'nhúm' };
    if (value >= 3 && roundTo(value / 3, 0.5) === value / 3) return { amount: fix(value / 3), unit: 'muỗng canh' };
    return { amount: fix(roundTo(value, 0.5)), unit: u };
  }
  if (WHOLE.has(u)) return { amount: Math.max(1, Math.round(value)), unit: u };
  if (HALF.has(u)) return { amount: Math.max(0.5, fix(roundTo(value, 0.5))), unit: u };
  return { amount: value >= 1 ? fix(roundTo(value, 0.5)) : Math.max(0.25, fix(roundTo(value, 0.25))), unit: u };
}

const vi = (n) => String(n).replace('.', ',');
export function displayAmount(k) {
  if (!k || k.amount === null) return 'vừa đủ';
  const n = k.amount === 0.5 && (HALF.has(k.unit) || k.unit.startsWith('muỗng')) ? '½' : vi(k.amount);
  return ['g', 'ml', 'kg'].includes(k.unit) ? `${n}${k.unit === 'kg' ? ' kg' : k.unit}` : `${n} ${k.unit}`;
}

// Exact scaled quantity — same rounding as the M2 detail contract (dishContract.roundAmount).
function exact(value, unit = '') {
  const places = ['g', 'ml'].includes(lc(unit)) ? 2 : 3;
  const r = Number(value.toFixed(places));
  return value > 0 && r === 0 ? Number(value.toPrecision(3)) : r;
}

export function scaleIngredient(ing, factor) {
  if (isToTaste(ing)) return { ...ing, scaled_amount: null, kitchen_amount: null, kitchen_unit: 'vừa đủ', display: 'vừa đủ', scaled: false };
  const v = Number(ing.amount) * factor;
  const k = kitchenRound(v, ing.unit);
  return { ...ing, scaled_amount: exact(v, ing.unit), kitchen_amount: k.amount, kitchen_unit: k.unit, display: displayAmount(k), scaled: true };
}

// ── time ────────────────────────────────────────────────────────────────────
const STEP_TYPES = ['prep', 'cook', 'wait', 'passive'];
const isActive = (t) => t === 'prep' || t === 'cook';

/** Duration of one step for `factor` × the base recipe (minutes, integer ≥ 1 when known). */
export function scaleDuration(minutes, type, factor) {
  if (minutes === null || minutes === undefined || !Number.isFinite(Number(minutes))) return null;
  const m = Number(minutes);
  if (m <= 0) return 0;
  const exp = type === 'prep' ? 0.7 : type === 'cook' ? 0.4 : 0;
  return Math.max(1, Math.round(m * factor ** exp));
}

/** Normalised step list (works for the original catalogue's {title,text,duration_min} steps too). */
export function normaliseSteps(steps = []) {
  return (Array.isArray(steps) ? steps : []).filter(s => s && (s.instruction || s.text || s.title)).map((s, i) => {
    const type = STEP_TYPES.includes(s.type) ? s.type : 'cook';
    const d = Number(s.duration_min);
    return {
      ...s, step: i + 1, title: s.title || `Bước ${i + 1}`, instruction: s.instruction || s.text || s.title, text: s.text || s.instruction || s.title,
      duration_min: Number.isFinite(d) && d >= 0 ? d : null, type,
      parallel_ok: type === 'wait' || type === 'passive' ? true : s.parallel_ok === true,
      duration_is_estimate: s.duration_is_estimate === true
    };
  });
}

/**
 * Timing for steps (already carrying `duration_min`, possibly scaled):
 * total (sequential sum), active (prep+cook) vs passive (wait+passive), critical path with
 * a per-step schedule, unknown-duration count.
 */
export function computeTiming(steps) {
  let allEnd = 0, depReady = 0, cookFree = 0, active = 0, passive = 0, total = 0, unknown = 0;
  const schedule = steps.map(s => {
    const d = s.duration_min ?? 0;
    if (s.duration_min === null || s.duration_min === undefined) unknown++;
    total += d;
    if (isActive(s.type)) active += d; else passive += d;
    let start = s.parallel_ok ? depReady : allEnd;
    if (isActive(s.type)) start = Math.max(start, cookFree);
    const end = start + d;
    if (isActive(s.type)) cookFree = end;
    allEnd = Math.max(allEnd, end);
    if (!s.parallel_ok) depReady = end;
    return { step: s.step, start_min: start, end_min: end };
  });
  return { total_min: total, active_min: active, passive_min: passive, critical_path_min: allEnd,
    saved_by_parallel_min: total - allEnd, unknown_duration_steps: unknown, schedule };
}

/** "HH:MM" ± minutes → {time:'HH:MM', day_offset}. null when the input is not HH:MM. */
export function shiftClock(hhmm, minutes) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm ?? ''));
  if (!m) return null;
  const t = Number(m[1]) * 60 + Number(m[2]) + minutes;
  const day = Math.floor(t / 1440), r = ((t % 1440) + 1440) % 1440;
  return { time: `${String(Math.floor(r / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}`, day_offset: day };
}
export const isClock = (s) => /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(s ?? ''));

/** Full recipe view; null when servings is not an integer 1–10. */
export function scaleRecipe(dish, servings, { start = null, eatAt = null } = {}) {
  const base = Number(dish.base_servings) > 0 ? Number(dish.base_servings) : 2;
  const n = servings === null || servings === undefined ? base : Number(servings);
  if (!Number.isInteger(n) || n < 1 || n > 10) return null;
  const factor = n / base;
  const ingredients = (Array.isArray(dish.ingredients) ? dish.ingredients : []).filter(i => i && i.name);
  const baseSteps = normaliseSteps(dish.steps);
  const hasRecipe = baseSteps.length > 0 && ingredients.some(i => !isToTaste(i));
  const steps = baseSteps.map(s => ({ ...s, base_duration_min: s.duration_min, duration_min: scaleDuration(s.duration_min, s.type, factor) }));
  const { schedule, ...timing } = computeTiming(steps);
  const baseTiming = computeTiming(baseSteps);
  schedule.forEach((x, i) => Object.assign(steps[i], x));
  const meta = dish.recipe_meta || {};
  const cost = Number.isFinite(Number(dish.market_cost_base)) && dish.market_cost_base !== null ? Math.round(Number(dish.market_cost_base) * factor / 1000) * 1000 || Math.round(Number(dish.market_cost_base) * factor) : null;
  const groups = [];
  const scaled = ingredients.map(i => scaleIngredient(i, factor));
  for (const i of scaled) { const g = i.group || 'Nguyên liệu'; if (!groups.includes(g)) groups.push(g); }
  const out = {
    dish_id: dish.id, name: dish.name, is_demo: dish.is_demo === true ? true : undefined,
    has_recipe: hasRecipe, base_servings: base, servings: n, factor: fix(factor),
    base_servings_is_estimate: meta.base_servings_is_estimate === true,
    difficulty: dish.difficulty || null,
    ingredients: scaled, ingredient_groups: groups,
    allergen_tags: dish.allergen_tags || [],
    steps,
    market_cost_base: dish.market_cost_base ?? null,
    scaled_market_cost_vnd: cost,
    market_cost_is_estimate: cost === null ? null : meta.market_cost_is_estimate === true || dish.is_demo === true,
    timing: {
      ...timing,
      prep_min: steps.filter(s => s.type === 'prep').reduce((a, s) => a + (s.duration_min || 0), 0),
      cook_min: steps.filter(s => s.type !== 'prep').reduce((a, s) => a + (s.duration_min || 0), 0),
      base_critical_path_min: baseTiming.critical_path_min,
      has_estimated_durations: steps.some(s => s.duration_is_estimate),
      model: 'prep ×f^0.7, cook ×f^0.4, wait/passive không đổi; bước parallel_ok chạy song song'
    },
    sources: (meta.source_urls || []).map(url => ({ url, title: meta.source_title || null }))
  };
  if (isClock(start)) out.timing.ready_at = shiftClock(start, timing.critical_path_min);
  if (isClock(eatAt)) out.timing.start_by = shiftClock(eatAt, -timing.critical_path_min);
  if (!hasRecipe) out.message = 'Chưa có công thức cho món này.';
  return out;
}

/**
 * Market cost estimate (VND) for base-recipe ingredients from a price table
 * (docs/data/market-prices.json): {items:[{key, match:[...], per_kg?, per_unit?:{unit,vnd}, piece_g?}]}.
 * coverage = share (by weight) of the quantified main ingredients that were priced; water and
 * spoon-measured seasonings are left out. Pieces without a known weight count as 100 g
 * (a whole bird/fish "con" as 1 kg) only to measure coverage.
 */
export function estimateCost(ingredients, prices, plainFn = defaultPlain) {
  const items = prices?.items || [];
  let total = 0, mainG = 0, pricedG = 0;
  const lines = [];
  for (const ing of ingredients) {
    if (isToTaste(ing)) continue;
    const u = ALIASES[lc(ing.unit)] || lc(ing.unit);
    const name = ' ' + plainFn(ing.name) + ' ';
    // Longest matching keyword wins ("trứng gà" → egg, not chicken; "nước mắm" → fish sauce, not water).
    let p = null, best = 0;
    for (const x of items) for (const k of x.match || []) {
      const pk = plainFn(k);
      if (pk.length > best && name.includes(' ' + pk + ' ')) { p = x; best = pk.length; }
    }
    const spoon = u === 'muỗng canh' ? 15 : u === 'muỗng cà phê' ? 5 : u === 'nhúm' ? 1 : u === 'muỗng' ? 10 : null;
    const amount = Number(ing.amount);
    const grams = u === 'g' || u === 'ml' ? amount : u === 'kg' || u === 'lít' ? amount * 1000 : spoon ? amount * spoon : null;
    const isWater = p && p.per_kg === 0;
    const weight = grams ?? amount * (p?.piece_g || (u === 'con' ? 1000 : 100));
    if (!spoon && !isWater) mainG += weight;
    if (!p) continue;
    let vnd = null;
    if (grams !== null && p.per_kg !== undefined) vnd = grams / 1000 * p.per_kg;
    else if (grams === null && p.per_unit && p.per_unit.unit === u) vnd = amount * p.per_unit.vnd;
    else if (grams === null && p.per_kg !== undefined && p.piece_g) vnd = amount * p.piece_g / 1000 * p.per_kg;
    else if (grams !== null && p.per_unit && p.piece_g) vnd = grams / p.piece_g * p.per_unit.vnd; // e.g. 300 g đậu hũ at đ/miếng (~150 g)
    // A whole bird/fish ("1 con gà ta", "1 con cá lóc") is costed at the same 1 kg it counts for in
    // coverage (ESTIMATE); parts sold per piece (đùi/cánh/ức/chân "con") and small animals counted
    // per piece (tôm, mực, ốc "4 con") are not.
    if (vnd === null && u === 'con' && p.per_kg !== undefined && !p.piece_g && /\b(ga|vit|ngan|ca|ech|chim)\b/.test(name)
      && !/\b(dui|canh|uc|chan|ma)\b/.test(name)) vnd = amount * p.per_kg;
    if (vnd === null) continue;
    if (!spoon && !isWater) pricedG += weight;
    total += vnd;
    lines.push({ name: ing.name, key: p.key, vnd: Math.round(vnd) });
  }
  return { total: total > 0 ? Math.ceil(total / 1000) * 1000 : null, coverage: mainG ? Math.round(pricedG / mainG * 100) / 100 : 0, lines };
}
function defaultPlain(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
