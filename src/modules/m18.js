// M18 — Tủ lạnh thông minh & quét mã vạch (M18-S01 inventory, M18-S02 EAN-13 scan).
// Shared contract: fridge items are module 'M18', kind 'item', owner_id = user id,
// data { name, quantity, unit, compartment, expires_at (ISO), barcode|null }.
// M11-S03 reads them with ms.list('M18', 'item', { ownerId }).
//
// Demo data: 'template' rows (a starter fridge) are copied once into a user's fridge the
// first time they open it (flagged is_demo), and 'product' rows are a demo barcode table
// (GS1 prefix 893 = Việt Nam). Camera decoding / OCR is not available: the user types
// (or a scanner app pastes) the 13 digits; the server validates the check digit.
import { isDishSafeForUser } from '../services/recommender.js';
import { buildCandidates, UNPRICED_LABEL } from '../services/candidatePipeline.js';
const hasCost = d => d.market_cost_base !== null && d.market_cost_base !== undefined && d.market_cost_base !== '' && Number.isFinite(Number(d.market_cost_base));
import { removeVietnameseTones } from '../services/textUtils.js';
import { validateImages, llmVision, visionAvailable, visionModel, photoQuota, chargePhotos, fridgeItemsFromVision,
  FRIDGE_MAX_IMAGES, VISION_OFFLINE_REPLY, ALLERGY_VI } from '../services/mamVision.js';

const M = 'M18';
const DAY = 86400000;
const SOON_MS = 48 * 3600000;
export const COMPARTMENTS = { chill: 'Ngăn mát', freeze: 'Ngăn đông', door: 'Cánh tủ', vegetable: 'Ngăn rau củ' };
// Unit choices for M18 forms (UI reads them from GET /fridge/inventory `units`). Free text is still accepted.
const UNITS = ['quả', 'miếng', 'g', 'kg', 'ml', 'lít', 'hộp', 'chai', 'lon', 'gói', 'lốc', 'bó', 'phần', 'túi', 'con', 'khay', 'củ', 'trái', 'cây', 'nhánh', 'lát'];

// GS1 country prefixes we name on the scan screen (3-digit ranges).
const GS1 = [[893, 893, 'Việt Nam'], [885, 885, 'Thái Lan'], [880, 880, 'Hàn Quốc'], [690, 699, 'Trung Quốc'],
  [450, 459, 'Nhật Bản'], [490, 499, 'Nhật Bản'], [888, 888, 'Singapore'], [899, 899, 'Indonesia'], [955, 955, 'Malaysia'],
  [0, 139, 'Mỹ / Canada'], [400, 440, 'Đức'], [300, 379, 'Pháp']];

/** EAN-13: 13 digits, last one = check digit (weights 1,3 alternating). */
export function ean13Valid(code) {
  if (!/^\d{13}$/.test(code)) return false;
  let t = 0;
  for (let i = 0; i < 12; i++) t += Number(code[i]) * (i % 2 ? 3 : 1);
  return (10 - (t % 10)) % 10 === Number(code[12]);
}
export function gs1Country(code) {
  const p = Number(String(code).slice(0, 3));
  const hit = GS1.find(([a, b]) => p >= a && p <= b);
  return hit ? hit[2] : 'Không xác định';
}

const tpl = (n, name, quantity, unit, compartment, days, emoji) =>
  ({ kind: 'template', id: `M18-TPL-0${n}`, data: { name, quantity, unit, compartment, expires_in_days: days, emoji, barcode: null } });
const product = (ean, name, brand, compartment, shelf, quantity, unit, emoji) =>
  ({ kind: 'product', id: `M18-EAN-${ean}`, data: { ean, name, brand, compartment, shelf_life_days: shelf, quantity, unit, emoji } });

const seed = () => [
  tpl(1, 'Trứng gà ta', 6, 'quả', 'door', 2, '🥚'),
  tpl(2, 'Đậu hũ non', 2, 'miếng', 'chill', 1, '🧈'),
  tpl(3, 'Thịt bò phi lê', 300, 'g', 'freeze', 14, '🥩'),
  tpl(4, 'Cà chua Đà Lạt', 4, 'quả', 'vegetable', 3, '🍅'),
  tpl(5, 'Cá lóc đồng phi lê', 500, 'g', 'chill', 2, '🐟'),
  tpl(6, 'Bạc hà (dọc mùng)', 1, 'bó', 'vegetable', 4, '🥬'),
  // Demo barcode table — codes are demo GTINs with valid check digits, not real products' codes.
  product('8934567890120', 'Sữa chua uống men sống Probi', 'Vinamilk', 'chill', 5, 5, 'chai', '🥛'),
  product('8935000123454', 'Sữa tươi tiệt trùng ít đường 1L', 'Vinamilk', 'door', 7, 1, 'hộp', '🥛'),
  product('8934601234019', 'Đậu hũ non hộp 300g', 'Đậu hũ Biên Hòa', 'chill', 3, 1, 'hộp', '🧈'),
  product('8938612004524', 'Trứng gà sạch hộp 10 quả', 'Ba Huân', 'door', 14, 10, 'quả', '🥚'),
  product('8935202010101', 'Xúc xích heo tiệt trùng', 'Vissan', 'chill', 30, 1, 'gói', '🌭'),
  product('8936123007775', 'Bánh phở tươi 500g', 'Lò bánh phở Tân Mai', 'chill', 2, 500, 'g', '🍜'),
  product('8937055003187', 'Rau cải ngọt VietGAP 300g', 'HTX rau Long Thành', 'vegetable', 3, 300, 'g', '🥬'),
  product('8935018880219', 'Cá lóc phi lê cấp đông 500g', 'Thủy sản Đồng Nai', 'freeze', 60, 500, 'g', '🐟'),
  product('8936241005530', 'Bò viên gân 500g', 'Bò viên Biên Hòa', 'freeze', 30, 500, 'g', '🍢'),
  product('8850000001468', 'Nước cốt dừa 400ml', 'Nhập khẩu Thái Lan', 'door', 3, 400, 'ml', '🥥')
];

const norm = s => removeVietnameseTones(s);
// Words too generic to match on their own ("thịt", "cá"...): we need the next word too.
// "trứng" too: "Trứng gà ta" must not match "Trứng cút" / "Trứng vịt lộn"; a plain "Trứng" in
// the fridge, or a recipe line that is just "Trứng", still pairs with any egg (EGG_SOLO).
const GENERIC = new Set(['thit', 'ca', 'rau', 'nuoc', 'banh', 'hanh', 'sua', 'mi', 'bun', 'la', 'hat', 'bot', 'dau', 'trai', 'cu', 'nam', 'xuc', 'bo', 'cha', 'gio', 'pho', 'com', 'trung']);
const EGG_SOLO = 'trung';
function itemKeys(name) {
  const w = norm(name).split(' ').filter(Boolean);
  const keys = [];
  if (w.length >= 2) keys.push(w[0] + ' ' + w[1]);
  if (w[0] && (!GENERIC.has(w[0]) || (w.length === 1 && w[0] === EGG_SOLO))) keys.push(w[0]);
  return keys;
}
const hasWords = (text, key) => (' ' + norm(text) + ' ').includes(' ' + key + ' ');
/** Fridge item ↔ one recipe ingredient line. */
function itemMatchesIng(itemName, ing) {
  if (itemKeys(itemName).some(k => hasWords(ing, k))) return true;
  const w = norm(itemName).split(' ').filter(Boolean);
  return w[0] === EGG_SOLO && norm(ing).trim() === EGG_SOLO;
}

/** Item as returned to the UI: contract fields + computed expiry fields. */
function view(r, now = Date.now()) {
  const left = Date.parse(r.expires_at) - now;
  const days = Math.ceil(left / DAY);
  return {
    id: r.id, name: r.name, quantity: r.quantity, unit: r.unit, compartment: r.compartment,
    compartment_label: COMPARTMENTS[r.compartment] || r.compartment, expires_at: r.expires_at, barcode: r.barcode ?? null,
    emoji: r.emoji || null, quantity_label: `${r.quantity} ${r.unit}`.trim(),
    expires_in_days: days, hours_left: Math.round(left / 3600000),
    is_expired: left < 0, is_expiring_soon: left <= SOON_MS, is_demo: r.is_demo, created_at: r.created_at, updated_at: r.updated_at
  };
}

// "500g" / "6 quả" / 2 → { quantity, unit }
function parseQty(q, unit, util) {
  let n = q, u = unit;
  if (typeof q === 'string') {
    const m = q.trim().match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
    if (m) { n = Number(m[1].replace(',', '.')); u = u || m[2]; } else n = NaN;
  }
  n = Number(n);
  if (!Number.isFinite(n) || n <= 0 || n > 100000) return null;
  return { quantity: Math.round(n * 100) / 100, unit: util.cleanText(u, 12) || 'phần' };
}
function expiryFrom(body, fallbackDays = null) {
  if (body.expires_at !== undefined && body.expires_at !== null && body.expires_at !== '') {
    const t = Date.parse(body.expires_at);
    if (!Number.isFinite(t)) return { error: 'Hạn sử dụng không hợp lệ (ISO date)' };
    return { value: new Date(t).toISOString() };
  }
  const d = body.expires_in_days !== undefined && body.expires_in_days !== '' ? Number(body.expires_in_days) : fallbackDays;
  if (d === null) return { error: 'Cần hạn sử dụng (expires_at hoặc expires_in_days)' };
  if (!Number.isFinite(d) || d < -30 || d > 3650) return { error: 'Số ngày hết hạn phải từ -30 đến 3650' };
  return { value: new Date(Date.now() + d * DAY).toISOString() };
}

/** Copy the demo starter fridge into this user's fridge once. */
async function ensureFridge(ms, userId) {
  const marker = `M18-STATE-${userId}`;
  if (await ms.get(marker)) return;
  try { await ms.insert({ module: M, kind: 'state', id: marker, ownerId: userId, data: { initialized_at: new Date().toISOString() } }); }
  catch (e) { if (e.status === 409) return; throw e; }
  for (const t of await ms.list(M, 'template')) {
    await ms.insert({ module: M, kind: 'item', ownerId: userId, isDemo: true, data: {
      name: t.name, quantity: t.quantity, unit: t.unit, compartment: t.compartment, emoji: t.emoji,
      expires_at: new Date(Date.now() + t.expires_in_days * DAY).toISOString(), barcode: null, template_id: t.id } });
  }
}

const PLAIN_DIETS = ['balanced', 'normal', 'none'];
/** Same diet rule as the shared candidate gate (vegan counts as vegetarian). */
const dietOk = (d, profile) => !profile?.diet_mode || PLAIN_DIETS.includes(profile.diet_mode)
  || (Array.isArray(d.diet_flags) && (d.diet_flags.includes(profile.diet_mode) || (profile.diet_mode === 'vegetarian' && d.diet_flags.includes('vegan'))));
const dishIngs = d => (d.ingredients || []).map(i => (typeof i === 'string' ? i : i.name)).filter(Boolean);
const usesItem = (it, ings) => ings.some(g => itemMatchesIng(it.name, g));

/** Catalogue dishes whose ingredients use fridge items: allergy-safe, diet-safe, never a drink, expiring items first. */
async function suggest(repo, profile, items, limit = 3) {
  const dishes = (await repo.listDishes()).filter(d => d.category !== 'drink' && isDishSafeForUser(d, profile || {}) && dietOk(d, profile));
  const live = items.filter(i => !i.is_expired);
  const out = [];
  for (const d of dishes) {
    const ings = (d.ingredients || []).map(i => (typeof i === 'string' ? i : i.name)).filter(Boolean);
    const matched = live.filter(it => usesItem(it, ings));
    if (!matched.length) continue;
    const missing = ings.filter(g => !live.some(it => itemMatchesIng(it.name, g)));
    const coverage_pct = ings.length ? Math.round(((ings.length - missing.length) / ings.length) * 100) : 0;
    const soon = matched.filter(m => m.is_expiring_soon);
    out.push({ dish_id: d.id, name: d.name, img_key: d.img_key || null, calories: d.calories ?? null, prep_minutes: d.prep_minutes ?? null,
      matched: matched.map(m => m.name), uses_expiring: soon.map(m => m.name),
      missing: missing.slice(0, 8), missing_count: missing.length, coverage_pct,
      score: soon.length * 2 + matched.length });
  }
  out.sort((a, b) => b.score - a.score || a.missing_count - b.missing_count || a.dish_id.localeCompare(b.dish_id));
  return out.slice(0, limit);
}

// "Sắp hết hạn – nấu ngay" (M18-S01, docs/AI_FEATURES_RESEARCH.md §5.2), code only, no LLM:
// fridge items that expire within 2 days (not yet expired) → cookable catalogue dishes from the
// shared candidate gate (allergy hard filter, diet, safety, no drinks, has a recipe), ranked by how
// many of those items each dish uses, then by fridge items used, fewer missing ingredients, prep time.
export const USE_SOON_DAYS = 2;
export async function useSoon(ctx, items, limit = 4) {
  const soon = items.filter(i => !i.is_expired && i.hours_left <= USE_SOON_DAYS * 24);
  const out = { threshold_days: USE_SOON_DAYS, expiring: soon.map(i => ({ id: i.id, name: i.name, hours_left: i.hours_left, expires_in_days: i.expires_in_days })), items: [] };
  if (!soon.length) return out;
  out.items = rankFridgeDishes(await ctx.view(), items, { requireExpiring: true }).slice(0, limit);
  return out;
}

// A dish that needs many more things than the fridge has (QA 02/12: "Canh chua chay" with 3/14
// ingredients in the top 3) is not "nấu ngay": it stays in the list but after every dish with a
// reasonable share of its ingredients in the fridge (same expiring-item count).
export const LOW_COVERAGE_PCT = 30, LOW_COVERAGE_MISSING = 6;
export const isLowCoverage = (pct, missing) => pct < LOW_COVERAGE_PCT && missing > LOW_COVERAGE_MISSING;

/**
 * Cookable catalogue dishes that use live fridge items, through the shared candidate gate
 * (allergy hard filter, diet, safety, no drinks, has a recipe; recipes without a market cost
 * pass labelled). Ranked: expiring-soon items used (≤2 days), then fridge items used, fewer
 * missing ingredients, shorter prep. requireExpiring keeps only dishes using an expiring item.
 */
export function rankFridgeDishes(view, items, { requireExpiring = false } = {}) {
  const live = items.filter(i => !i.is_expired);
  const soon = live.filter(i => i.hours_left <= USE_SOON_DAYS * 24);
  const seen = new Map();
  for (const slot of ['breakfast', 'lunch', 'dinner', 'snack']) {
    const r = buildCandidates({ ...view, suggestionHistory: [] }, { mode: 'cook', meal_slot: slot, budget_min: 0, budget_max: 100000000, allow_unpriced_recipe: true });
    for (const c of r.candidates) if (!seen.has(c.dish_id ?? c.dish.id)) seen.set(c.dish_id ?? c.dish.id, c.dish);
  }
  const out = [];
  for (const d of seen.values()) {
    if (d.category === 'drink') continue;
    const ings = dishIngs(d);
    const used = soon.filter(it => usesItem(it, ings));
    if (requireExpiring && !used.length) continue;
    const matched = live.filter(it => usesItem(it, ings));
    if (!matched.length) continue;
    const missing = ings.filter(g => !live.some(it => itemMatchesIng(it.name, g)));
    const coverage = ings.length ? Math.round(((ings.length - missing.length) / ings.length) * 100) : 0;
    out.push({ coverage_pct: coverage, low_coverage: isLowCoverage(coverage, missing.length), dish_id: d.id, name: d.name, img_key: d.img_key || null, calories: d.calories ?? null, prep_minutes: d.prep_minutes ?? null,
      uses_expiring: used.map(i => i.name), uses_expiring_count: used.length, matched: matched.map(i => i.name),
      missing: missing.slice(0, 6), missing_count: Math.max(0, ings.length - matched.length), has_recipe: true,
      ...(hasCost(d) ? {} : { market_cost_known: false, market_cost_label: UNPRICED_LABEL }), ...(d.is_demo === true ? { is_demo: true } : {}) });
  }
  out.sort((a, b) => b.uses_expiring_count - a.uses_expiring_count || (a.low_coverage - b.low_coverage) || b.matched.length - a.matched.length
    || a.missing_count - b.missing_count || (a.prep_minutes ?? 999) - (b.prep_minutes ?? 999) || a.dish_id.localeCompare(b.dish_id));
  return out;
}

/** Măm chat "🧊 Dùng đồ trong tủ": the user's fridge (M18) → ranked catalogue dishes. */
export async function fridgePicks(ctx, limit = 3) {
  const items = await inventory(ctx);
  const live = items.filter(i => !i.is_expired);
  const soon = live.filter(i => i.hours_left <= USE_SOON_DAYS * 24);
  return { live, soon, is_demo: live.length > 0 && live.every(i => i.is_demo), dishes: live.length ? rankFridgeDishes(await ctx.view(), items).slice(0, limit) : [] };
}

async function inventory(ctx) {
  const { ms, userId } = ctx;
  await ensureFridge(ms, userId);
  const now = Date.now();
  const all = (await ms.list(M, 'item', { ownerId: userId })).map(r => view(r, now))
    .sort((a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at));
  return all;
}

async function photoStatus(ms, userId) {
  const q = await photoQuota(ms, userId);
  return { available: visionAvailable(), max_images: FRIDGE_MAX_IMAGES, used_today: q.used, daily_limit: q.limit };
}

async function fridgePhoto(ctx) {
  const { ms, repo, body, userId, profile } = ctx;
  const v = validateImages(body.images, FRIDGE_MAX_IMAGES);
  if (!v.ok) return { status: v.status, data: { error: v.error } };
  const n = v.images.length;
  if (!n) return { status: 400, data: { error: 'Cần ít nhất 1 ảnh' } };
  if (!visionAvailable()) return { status: 503, data: { kind: 'vision_unavailable', error: VISION_OFFLINE_REPLY, items: [] } };
  const now = Date.now();
  const q = await photoQuota(ms, userId, now);
  if (q.llm_left <= 0) return { status: 429, data: { kind: 'vision_limit', error: 'Giờ này Măm đã xem nhiều yêu cầu của bạn rồi. Đợi ít phút rồi chụp lại, hoặc thêm nguyên liệu bằng tay nhé.', items: [] } };
  if (q.used + n > q.limit) return { status: 429, data: { kind: 'vision_limit', items: [], images_today: { used: q.used, limit: q.limit },
    error: `Hôm nay bạn đã dùng ${q.used}/${q.limit} lượt nhận diện ảnh${q.used < q.limit ? ` (còn ${q.limit - q.used}, lần này có ${n} ảnh)` : ''}. Ngày mai chụp tiếp được; bây giờ bạn thêm bằng tay nhé.` } };
  const r = await llmVision(v.images, 'Ảnh chụp tủ lạnh hoặc nguyên liệu để thêm vào tủ lạnh');
  await chargePhotos(ms, userId, n, r.usage?.total_tokens || 0, now);
  console.log(`[M18] fridge photo images=${n} type=${r.ok ? r.vision.type : 'error:' + r.error_code} tokens=${r.usage?.total_tokens ?? 0} ${r.latency_ms ?? 0}ms`);
  const llm = { model: r.model || visionModel(), usage: r.usage || null, latency_ms: r.latency_ms ?? null, ...(r.ok ? {} : { vision_error: r.error_code }) };
  const images_today = { used: q.used + n, limit: q.limit };
  if (!r.ok) return { status: 200, data: { kind: 'vision_failed', items: [], message: 'Măm chưa đọc được ảnh này. Chụp lại gần và sáng hơn, hoặc thêm bằng tay nhé.', llm, images_today } };
  const allergies = [...new Set((profile?.hard_allergies || []).filter(t => typeof t === 'string'))];
  const catalogue = [...new Set((await repo.listDishes()).flatMap(d => (d.ingredients || []).map(i => (typeof i === 'string' ? i : i?.name)).filter(Boolean)))];
  const items = fridgeItemsFromVision(r.vision, { allergies, catalogue });
  const food = ['ingredients', 'fridge'].includes(r.vision.type);
  const warn = items.filter(i => i.allergy.length);
  const dropped = food ? (r.vision.dropped_non_food || []) : [];
  const droppedNote = dropped.length ? ` Đã bỏ ${dropped.length} thứ không phải nguyên liệu (${dropped.slice(0, 3).join(', ')}${dropped.length > 3 ? '…' : ''}).` : '';
  return { status: 200, data: { kind: 'vision', vision_type: r.vision.type, items, saved: false, dropped_non_food: dropped,
    message: !food ? 'Ảnh này không giống tủ lạnh hay nguyên liệu, Măm chưa thêm gì. Chụp lại đồ trong tủ nhé.'
      : items.length ? `Măm thấy ${items.length} nguyên liệu. Sửa tên, số lượng, hạn dùng hoặc bỏ chọn rồi bấm "Lưu vào tủ lạnh".${warn.length ? ` ⚠️ ${warn.map(i => i.name).join(', ')} trùng dị ứng trong hồ sơ.` : ''}${items.some(i => i.maybe_empty) ? ` ${items.filter(i => i.maybe_empty).map(i => i.name).join(', ')} có thể là chai/lon đã hết nên Măm để bỏ chọn — xem lại rồi chọn nếu còn.` : ''}${droppedNote}`
      : dropped.length ? `Măm chỉ thấy bao bì, vật chứa hoặc đồ dùng, chưa thấy nguyên liệu nào.${droppedNote} Chụp gần đồ ăn hơn nhé.`
      : 'Măm chưa nhận ra rõ nguyên liệu nào. Chụp gần và sáng hơn nhé.',
    applied_allergies: allergies.map(t => ({ tag: t, label: ALLERGY_VI[t] || t })), llm, images_today } };
}

async function lookup(ms, code) {
  const p = await ms.get(`M18-EAN-${code}`);
  return p && p.module === M && p.kind === 'product' ? p : null;
}

export default {
  id: M,
  personalKinds: ['item', 'state'],
  seed,
  async route(ctx) {
    const { ms, repo, method, pathname, searchParams, body, userId, profile, util } = ctx;
    if (!pathname.startsWith('/api/v1/fridge/')) return null;
    if (!userId) return util.unauthorized();

    if (pathname === '/api/v1/fridge/inventory' && method === 'GET') {
      const all = await inventory(ctx);
      const comp = searchParams.get('compartment');
      if (comp && comp !== 'all' && !COMPARTMENTS[comp]) return util.bad('Ngăn không hợp lệ (chill, freeze, door, vegetable)');
      const items = comp && comp !== 'all' ? all.filter(i => i.compartment === comp) : all;
      const expiring = all.filter(i => i.is_expiring_soon);
      const suggestions = await suggest(repo, profile, all);
      const use_soon = await useSoon(ctx, all);
      return { status: 200, data: {
        total_items: all.length, items, inventory: items, expiring_soon_count: expiring.length,
        expiring: expiring.map(i => ({ id: i.id, name: i.name, expires_in_days: i.expires_in_days, hours_left: i.hours_left, is_expired: i.is_expired })),
        by_compartment: Object.fromEntries(Object.keys(COMPARTMENTS).map(k => [k, all.filter(i => i.compartment === k).length])),
        compartments: COMPARTMENTS, units: UNITS, soon_threshold_hours: 48, suggestion: use_soon.items[0] || suggestions[0] || null, use_soon,
        applied_allergies: [...(profile?.hard_allergies || [])], is_demo: all.some(i => i.is_demo),
        photo_ai: await photoStatus(ms, userId) } };
    }

    // M18-S01 "Chụp tủ lạnh / ảnh nguyên liệu": photos → editable list. Nothing is saved here
    // (no image, no item): the user confirms, then the UI posts each row to /fridge/inventory.
    if (pathname === '/api/v1/fridge/photo' && method === 'POST') return fridgePhoto(ctx);

    if (pathname === '/api/v1/fridge/suggestions' && method === 'GET') {
      const all = await inventory(ctx);
      const items = await suggest(repo, profile, all, searchParams.has('limit') ? util.cleanNumber(searchParams.get('limit'), 1, 12, 5) : 5);
      return { status: 200, data: { total: items.length, items, applied_allergies: [...(profile?.hard_allergies || [])],
        based_on: all.filter(i => !i.is_expired).length } };
    }

    // 1-tap deduction after cooking a dish (matches by item_ids, dish_id recipe ingredients, or ingredient names)
    if (pathname === '/api/v1/fridge/deduct' && method === 'POST') {
      const rawIds = Array.isArray(body.item_ids) ? body.item_ids.map(x => String(x)).filter(Boolean) : [];
      let rawIngs = Array.isArray(body.ingredients) ? body.ingredients.map(x => util.cleanText(typeof x === 'string' ? x : x?.name, 80)).filter(Boolean) : [];
      if (body.dish_id) {
        const dish = await repo.getDish(String(body.dish_id));
        if (dish) rawIngs = [...rawIngs, ...dishIngs(dish)];
      }
      if (!rawIds.length && !rawIngs.length) return util.bad('Cần truyền dish_id, ingredients hoặc item_ids để trừ nguyên liệu');
      const all = await inventory(ctx);
      const toDeduct = all.filter(it => !it.is_expired && (
        rawIds.includes(it.id) || rawIngs.some(g => itemMatchesIng(it.name, g))
      ));
      const affected = [];
      let removedCount = 0;
      for (const it of toDeduct) {
        const cur = await ms.get(it.id);
        if (!cur || cur.owner_id !== userId) continue;
        const step = Number(body.amount) > 0 ? Number(body.amount) : 1;
        const left = Math.round(((cur.quantity ?? 1) - step) * 100) / 100;
        if (left <= 0 || body.remove_matched === true) {
          await ms.remove(cur.id);
          removedCount += 1;
          affected.push({ id: cur.id, name: cur.name, removed: true, remaining: 0 });
        } else {
          const upd = await ms.update(cur.id, r => ({ ...r, quantity: left }));
          affected.push({ id: cur.id, name: cur.name, removed: false, remaining: upd.quantity, unit: upd.unit });
        }
      }
      const nextAll = await inventory(ctx);
      return { status: 200, data: {
        deducted_count: affected.length,
        removed_count: removedCount,
        affected,
        remaining_items: nextAll.length,
        message: affected.length
          ? `Đã trừ ${affected.length} nguyên liệu khỏi tủ lạnh (${removedCount} đã dùng hết).`
          : 'Không tìm thấy nguyên liệu trùng khớp trong tủ lạnh để trừ.'
      } };
    }

    const bc = pathname.match(/^\/api\/v1\/fridge\/barcode\/([^/]+)$/);
    if (bc && method === 'GET') {
      const code = decodeURIComponent(bc[1]).replace(/\s+/g, '');
      if (!ean13Valid(code)) return util.bad('Mã EAN-13 không hợp lệ (13 chữ số, sai số kiểm tra)');
      const p = await lookup(ms, code);
      return { status: 200, data: { ean: code, valid: true, gs1_country: gs1Country(code), is_vietnam: code.startsWith('893'),
        found: !!p, needs_name: !p,
        product: p ? { name: p.name, brand: p.brand, compartment: p.compartment, compartment_label: COMPARTMENTS[p.compartment],
          shelf_life_days: p.shelf_life_days, quantity: p.quantity, unit: p.unit, emoji: p.emoji, is_demo: p.is_demo } : null } };
    }

    if (pathname === '/api/v1/fridge/scan' && method === 'POST') {
      const code = String(body.barcode ?? '').replace(/\s+/g, '');
      if (!ean13Valid(code)) return util.bad('Mã EAN-13 không hợp lệ (13 chữ số, sai số kiểm tra)');
      const p = await lookup(ms, code);
      const name = util.cleanText(body.item_name ?? body.name, 80) || p?.name || '';
      if (name.length < 2) return { status: 422, data: { error: 'Mã chưa có trong danh mục, hãy đặt tên cho nguyên liệu', ean: code, found: false, needs_name: true, gs1_country: gs1Country(code) } };
      const compartment = body.compartment || p?.compartment || 'chill';
      if (!COMPARTMENTS[compartment]) return util.bad('Ngăn không hợp lệ (chill, freeze, door, vegetable)');
      const qty = body.quantity !== undefined && body.quantity !== '' ? parseQty(body.quantity, body.unit, util) : { quantity: p?.quantity || 1, unit: p?.unit || util.cleanText(body.unit, 12) || 'phần' };
      if (!qty) return util.bad('Số lượng không hợp lệ');
      const exp = expiryFrom(body, p?.shelf_life_days ?? null);
      if (exp.error) return util.bad(exp.error);
      await ensureFridge(ms, userId);
      const rec = await ms.insert({ module: M, kind: 'item', ownerId: userId, data: {
        name, ...qty, compartment, expires_at: exp.value, barcode: code, emoji: p?.emoji || null, scanned_at: new Date().toISOString() } });
      const all = await inventory(ctx);
      const s = await suggest(repo, profile, all);
      const item = view(rec);
      return { status: 200, data: { scanned_item: item, found: !!p, gs1_country: gs1Country(code), total_fridge_items: all.length,
        zero_waste_suggestion: s[0] ? { recommended_dish: s[0].name, dish_id: s[0].dish_id, prep_time_minutes: s[0].prep_minutes,
          message: s[0].uses_expiring.length ? `Tận dụng ${s[0].uses_expiring.slice(0, 2).join(' & ')} sắp hết hạn` : `Dùng ${s[0].matched.slice(0, 2).join(' & ')} có sẵn` } : null } };
    }

    if (pathname === '/api/v1/fridge/inventory' && method === 'POST') {
      const name = util.cleanText(body.name, 80);
      if (name.length < 2) return util.bad('Tên nguyên liệu 2–80 ký tự');
      const compartment = body.compartment || 'chill';
      if (!COMPARTMENTS[compartment]) return util.bad('Ngăn không hợp lệ (chill, freeze, door, vegetable)');
      const qty = parseQty(body.quantity ?? 1, body.unit, util);
      if (!qty) return util.bad('Số lượng không hợp lệ');
      const exp = expiryFrom(body, 3);
      if (exp.error) return util.bad(exp.error);
      let barcode = null;
      if (body.barcode) {
        barcode = String(body.barcode).replace(/\s+/g, '');
        if (!ean13Valid(barcode)) return util.bad('Mã EAN-13 không hợp lệ');
      }
      await ensureFridge(ms, userId);
      const rec = await ms.insert({ module: M, kind: 'item', ownerId: userId, data: { name, ...qty, compartment, expires_at: exp.value, barcode } });
      return { status: 201, data: view(rec) };
    }

    const one = pathname.match(/^\/api\/v1\/fridge\/inventory\/([^/]+?)(\/consume)?$/);
    if (one) {
      const cur = await ms.get(decodeURIComponent(one[1]));
      if (!cur || cur.module !== M || cur.kind !== 'item') return util.notFound('Không tìm thấy nguyên liệu');
      if (cur.owner_id !== userId) return util.forbidden('Nguyên liệu không thuộc tủ lạnh của bạn');

      if (one[2] && method === 'POST') {
        const amount = body.amount === undefined || body.amount === 'all' ? cur.quantity : Number(body.amount);
        if (!Number.isFinite(amount) || amount <= 0) return util.bad('Lượng dùng phải lớn hơn 0');
        const left = Math.round((cur.quantity - amount) * 100) / 100;
        if (left <= 0) {
          await ms.remove(cur.id);
          return { status: 200, data: { id: cur.id, consumed: cur.quantity, remaining: 0, removed: true, name: cur.name } };
        }
        const upd = await ms.update(cur.id, r => ({ ...r, quantity: Math.round((r.quantity - amount) * 100) / 100 }));
        return { status: 200, data: { id: cur.id, consumed: amount, remaining: upd.quantity, removed: false, item: view(upd) } };
      }
      if (!one[2] && (method === 'PUT' || method === 'PATCH')) {
        const patch = {};
        if (body.name !== undefined) { const n = util.cleanText(body.name, 80); if (n.length < 2) return util.bad('Tên nguyên liệu 2–80 ký tự'); patch.name = n; }
        if (body.compartment !== undefined) { if (!COMPARTMENTS[body.compartment]) return util.bad('Ngăn không hợp lệ'); patch.compartment = body.compartment; }
        if (body.quantity !== undefined) { const q = parseQty(body.quantity, body.unit ?? (typeof body.quantity === 'string' ? undefined : cur.unit), util); if (!q) return util.bad('Số lượng không hợp lệ'); Object.assign(patch, q); }
        else if (body.unit !== undefined) patch.unit = util.cleanText(body.unit, 12) || cur.unit;
        if (body.expires_at !== undefined || body.expires_in_days !== undefined) { const e = expiryFrom(body); if (e.error) return util.bad(e.error); patch.expires_at = e.value; }
        const upd = await ms.update(cur.id, patch);
        return { status: 200, data: view(upd) };
      }
      if (!one[2] && method === 'DELETE') {
        await ms.remove(cur.id);
        return { status: 200, data: { deleted: true, id: cur.id } };
      }
    }
    return null;
  }
};

export { UNITS };
