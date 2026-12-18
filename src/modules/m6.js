// =============================================================================
// M6 — Merchant Portal (Cổng Quán) · screens M6-S01..M6-S09
//
// Who sees what: a 'membership' record links a merchant (by phone, then by user id
// at first login) to the catalogue places it owns, with a role per membership:
//   owner   : everything for its places, incl. staff management
//   manager : profile, menu, OCR, specials/promotions, statistics
//   staff   : read the menu + toggle "Còn món / Tạm hết" only
// super_admin acts as owner on every place. Merchants without a membership can only
// read /merchant/me and file a claim (POST /merchant/claim, pending M9 verification).
//
// Records (module 'M6'): membership, menu_item, promotion, ocr_scan, profile, claim,
// stat (demo per-dish counters). KPIs = real order_redirects rows (M5 directions,
// partner orders, calls) + demo counters; impressions exist only as demo counters
// (the core logs no impressions yet). Every response says which part is demo.
//
// Core sync (src/db repository, same path as the M9 menu review): menu availability
// and price of items already on the reviewed catalogue menu, amenities, partner links
// and the merchant's own pause. Name / address / opening hours are stored as a pending
// change for M9 verification and never shown as verified hours.
// OCR: the text parser of src/services/ocrEngine.js runs on a sandbox copy of the
// place; low-confidence lines stay 'pending_review' in this module (the repository
// has no insert for the M9 ocr_review_queue). Image OCR is not connected: an image
// name alone returns a labelled sandbox fixture.
// =============================================================================
import crypto from 'node:crypto';
import { getRepository } from '../db/repository.js';
import { PostgresRepository } from '../db/postgresRepository.js';
import { parseMenuOcrText } from '../services/ocrEngine.js';
import { pushUserNotification } from '../services/notifyUser.js';
import { extractMenuFromVision } from '../services/agentIngestion.js';
import { llmAvailable } from '../services/llmClient.js';
import { computeStringSimilarity } from '../services/textUtils.js';
import { normalizePhone } from '../services/authService.js';
import { getPlaceOpenStatus } from '../services/placeHours.js';
import { redirectAction } from '../services/redirectService.js';
import { dishInput, validateHours, publicDish } from '../services/dataEntry.js';
import { inferredDishAllergens, effectiveAllergens } from '../services/allergenLexicon.js';
import { placeStatSeries } from '../services/placeStats.js';
import { matchesVietnameseQuery } from '../services/textUtils.js';
import { releaseBookingSlot, reserveBookingSlot, WINDOWS as BOOKING_WINDOWS } from './m13.js';
import { qrSvgDataUrl } from './m7-qr.js';

async function logActivity(ctx, placeId, kind, summary, detail = null) {
  try {
    const u = ctx.authUser || {};
    const actor = u.display_name || u.email || u.phone || ctx.userId || 'Chủ quán';
    await ctx.ms.insert({
      module: M,
      kind: 'activity',
      ownerId: ctx.userId || null,
      isDemo: false,
      data: { place_id: placeId, kind, summary: String(summary || '').slice(0, 200), detail, actor, at: new Date().toISOString() }
    });
  } catch { /* non-blocking audit */ }
}

const M = 'M6';
const DAY = 86400000;
const VN = 7 * 3600000;
const dayKey = (t = Date.now()) => new Date(new Date(t).getTime() + VN).toISOString().slice(0, 10);
const lastDays = (n, end = Date.now()) => Array.from({ length: n }, (_, i) => dayKey(end - (n - 1 - i) * DAY));
const WEEKDAY = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const fmtDate = k => (/^\d{4}-\d{2}-\d{2}$/.test(k || '') ? `${k.slice(8, 10)}/${k.slice(5, 7)}/${k.slice(0, 4)}` : '');
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
/** Promotion period: from (default today) .. until (required, ≥ today, ≤ 180 days ahead). */
function dates(from, until, { keepFrom = false } = {}) {
  const today = dayKey();
  const f = from === undefined || from === null || from === '' ? today : String(from);
  if (!isDay(f)) return { error: 'Ngày bắt đầu dạng YYYY-MM-DD' };
  if (!keepFrom && f < today) return { error: 'Ngày bắt đầu không được ở quá khứ' };
  if (until === undefined || until === null || until === '') return { error: 'Khuyến mãi cần ngày kết thúc (có hạn)' };
  const u = String(until);
  if (!isDay(u)) return { error: 'Ngày kết thúc dạng YYYY-MM-DD' };
  if (u < today) return { error: 'Ngày kết thúc đã qua' };
  if (u < f) return { error: 'Ngày kết thúc phải sau ngày bắt đầu' };
  if (Date.parse(u) - Date.parse(today) > 180 * DAY) return { error: 'Khuyến mãi tối đa 180 ngày' };
  return { from: f, until: u };
}
const weekdayOf = key => WEEKDAY[new Date(key + 'T00:00:00Z').getUTCDay()];

// ── demo data ────────────────────────────────────────────────────────────────
const SERIES = 30; // demo counters: the last 30 days, index SERIES-1 = today (rolling)
const WAVE = [0.84, 0.9, 0.87, 0.96, 1.05, 1.22, 1.16];
const series = (base, salt) => Array.from({ length: SERIES }, (_, i) =>
  Math.max(0, Math.round(base * WAVE[(i + salt) % 7] * (0.9 + 0.006 * i))));
const stat = (place, item, dish, name, imp, dir, ord, call, salt) => ({
  kind: 'stat', id: `M6-STAT-${item}`, data: { place_id: place, menu_item_id: `M6-MENU-${item}`, dish_id: dish, name,
    impressions: series(imp, salt), directions: series(dir, salt + 1), orders: series(ord, salt + 2), calls: series(call, salt + 3),
    order_partners: { grabfood: 0.58, shopeefood: 0.27, xanhsm: 0.15 } } });
const item = (id, place, dish, name, price, extra = {}) => ({ kind: 'menu_item', id: `M6-MENU-${id}`, data: {
  place_id: place, dish_id: dish, name, price_vnd: price, available: true, category: 'Món nước', img_key: null,
  core_synced: false, status: 'published', source: 'catalogue', ...extra } });

const seed = () => {
  const today = dayKey();
  return [
    { kind: 'membership', id: 'M6-MEM-TAI', data: { phone: '+84900000002', name: 'Nguyễn Văn Tài', title: 'Chủ quán', role: 'owner',
      place_ids: ['PLACE-401', 'PLACE-405'], user_id: null } },
    { kind: 'membership', id: 'M6-MEM-MAI', data: { phone: '+84900000003', name: 'Trần Thị Mai', title: 'Thu ngân Cơ sở 1', role: 'staff',
      place_ids: ['PLACE-401'], user_id: null } },
    { kind: 'membership', id: 'M6-MEM-NAM', data: { phone: '+84900000004', name: 'Lê Hoàng Nam', title: 'Quản lý Cơ sở 2', role: 'manager',
      place_ids: ['PLACE-405'], user_id: null } },
    item('401-101', 'PLACE-401', 'DISH-101', 'Phở bò tái nạm', 45000, { core_synced: true, img_key: '298' }),
    item('401-DB', 'PLACE-401', 'DISH-101', 'Phở bò đặc biệt', 60000, { img_key: '034' }),
    item('401-BBH', 'PLACE-401', 'DISH-103', 'Bún bò Huế gân', 50000, { img_key: '310' }),
    item('401-108', 'PLACE-401', 'DISH-108', 'Combo Phở & Bò hầm gia đình 4 người', 240000, { core_synced: true, category: 'Combo' }),
    item('401-QUAY', 'PLACE-401', null, 'Quẩy giòn', 10000, { category: 'Món thêm', allergen_note: 'Có gluten / bột mì' }),
    item('405-101', 'PLACE-405', 'DISH-101', 'Phở bò tái', 45000, { core_synced: true, available: false }),
    item('405-BC', 'PLACE-405', null, 'Bánh canh cua đồng', 50000, { allergen_note: 'Có cua (giáp xác)' }),
    stat('PLACE-401', '401-101', 'DISH-101', 'Phở bò tái nạm', 640, 19, 12, 4, 0),
    stat('PLACE-401', '401-DB', 'DISH-101', 'Phở bò đặc biệt', 280, 7, 5, 1, 2),
    stat('PLACE-401', '401-BBH', 'DISH-103', 'Bún bò Huế gân', 190, 3, 3, 1, 4),
    stat('PLACE-401', '401-108', 'DISH-108', 'Combo Phở & Bò hầm gia đình 4 người', 110, 2, 3, 2, 1),
    { kind: 'promotion', id: 'M6-PROMO-SPECIAL', data: { place_id: 'PLACE-401', type: 'daily_special', menu_item_id: 'M6-MENU-401-DB',
      dish_id: 'DISH-101', title: 'Phở Sườn Bò Hầm Mềm', detail: 'Tặng 1 đĩa quẩy giòn',
      start_time: '11:00', end_time: '13:00', discount_pct: 0, valid_date: today, active: true, img_key: '298' } },
    { kind: 'promotion', id: 'M6-PROMO-FAMILY', data: { place_id: 'PLACE-401', type: 'promotion', menu_item_id: 'M6-MENU-401-108',
      dish_id: 'DISH-108', tag: 'Combo Gia đình 4 người', title: 'Giảm 15% tổng hóa đơn buổi tối',
      detail: 'Áp dụng cho bàn từ 4 người', start_time: '17:00', end_time: '21:00', discount_pct: 15,
      valid_date: null, active: true, img_key: '304' } },
    { kind: 'ocr_scan', id: 'M6-OCR-DEMO', data: { place_id: 'PLACE-401', source: 'image', image_name: 'bang-gia-pho-phat-tai.jpg',
      sandbox: true, sandbox_note: 'OCR ảnh chưa kết nối: đây là kết quả mẫu, không phải chữ đọc từ ảnh của bạn.',
      status: 'draft', created_by: null, raw_text: '1. Phở bò tái nạm 45k\n2. Phở bò đặc biệt 60.000đ\n3. Quẩy giòn ăn kèm 10k',
      items: [
        { id: 'M6-OCR-DEMO-1', raw_text: '1. Phở bò tái nạm 45k', name: 'Phở bò tái nạm', price_vnd: 45000, dish_id: 'DISH-101',
          dish_name: 'Phở Bò Tái Nạm Hà Nội', confidence: 0.99, status: 'ready', allergen_tags: [], calories: 480, dish_tags: ['Nhanh 15p', 'Healthy'] },
        { id: 'M6-OCR-DEMO-2', raw_text: '2. Phở bò đặc biệt 60.000đ', name: 'Phở bò đặc biệt', price_vnd: 60000, dish_id: 'DISH-101',
          dish_name: 'Phở Bò Tái Nạm Hà Nội', confidence: 0.97, status: 'ready', allergen_tags: [], calories: 480, dish_tags: ['Nhanh 15p', 'Healthy'] },
        { id: 'M6-OCR-DEMO-3', raw_text: '3. Quẩy giòn ăn kèm 10k', name: 'Quẩy giòn ăn kèm', price_vnd: 10000, dish_id: null,
          dish_name: null, confidence: 0.86, status: 'pending_review', allergen_tags: [], calories: null, dish_tags: [] }
      ] } }
  ];
};

// ── roles & access ──────────────────────────────────────────────────────────
const PERMS = {
  owner: ['read', 'stats', 'profile', 'menu', 'availability', 'promo', 'ocr', 'staff', 'booking', 'reviews', 'photos'],
  manager: ['read', 'stats', 'profile', 'menu', 'availability', 'promo', 'ocr', 'booking', 'reviews', 'photos'],
  staff: ['read', 'availability', 'booking']
};
const RANK = { staff: 1, manager: 2, owner: 3 };
const ROLE_LABEL = { owner: 'Chủ quán', manager: 'Quản lý', staff: 'Nhân viên' };
const ROLE_RIGHTS = {
  owner: 'Toàn quyền quản lý thực đơn, chi nhánh, nhân viên & chiến dịch quảng bá',
  manager: 'Quản lý hồ sơ, thực đơn, món đặc biệt & xem thống kê chi nhánh được giao',
  staff: 'Quyền bật/tắt Còn món / Tạm hết tại quầy'
};
const fail = (status, error, extra = {}) => ({ status, data: { error, ...extra } });
const raw = ctx => getRepository(ctx.store);

async function access(ctx) {
  const u = ctx.authUser;
  if (u?.role === 'super_admin') {
    const places = new Map((await raw(ctx).listPlaces()).map(p => [p.id, 'owner']));
    return { admin: true, places, memberships: [] };
  }
  const phone = normalizePhone(u?.phone || '') || null;
  let mine = await ctx.ms.list(M, 'membership', { where: m => m.user_id === u.id || (!m.user_id && phone && m.phone === phone) });
  // First login: bind the phone-matched memberships to this user id.
  for (const m of mine.filter(x => !x.user_id)) {
    await ctx.ms.update(m.id, cur => (cur.user_id ? null : { ...cur, user_id: u.id, linked_at: new Date().toISOString() }));
  }
  mine = mine.filter(m => !m.user_id || m.user_id === u.id);
  // An account that was granted a place (claim approved by an admin, or invited as staff by
  // phone) becomes a merchant account, so the role gates and the "Quản lý quán" entry open.
  if (mine.length && (u.role === 'user' || u.role === 'consumer') && !u.guest) {
    await raw(ctx).setUserRole(u.id, 'merchant');
    u.role = 'merchant';
  }
  const places = new Map();
  for (const m of mine) for (const p of m.place_ids || []) {
    if (!places.has(p) || RANK[m.role] > RANK[places.get(p)]) places.set(p, m.role);
  }
  return { admin: false, places, memberships: mine };
}

/** The place this request works on, checked against the caller's role. */
async function placeFor(ctx, acc, perm) {
  const asked = ctx.util.cleanText(ctx.searchParams.get('place_id') || ctx.body.place_id || '', 40);
  let id = asked;
  if (!id) {
    const ids = [...acc.places.keys()];
    id = acc.admin && acc.places.has('PLACE-401') ? 'PLACE-401' : ids.find(p => PERMS[acc.places.get(p)].includes(perm)) || ids[0];
  }
  if (!id) return { error: fail(403, 'Tài khoản chưa được gán quán nào. Vui lòng gửi yêu cầu nhận quán trong Cổng Chủ quán.', { code: 'NO_MEMBERSHIP' }) };
  const role = acc.places.get(id);
  if (!role) return { error: asked && acc.admin ? fail(404, 'Không tìm thấy quán') : fail(403, 'Bạn không quản lý quán này') };
  if (!PERMS[role].includes(perm)) return { error: fail(403, `Vai trò ${ROLE_LABEL[role]} không được thực hiện thao tác này`) };
  const place = await raw(ctx).getPlace(id);
  if (!place) return { error: fail(404, 'Không tìm thấy quán') };
  return { placeId: id, role, place };
}

/** Change the catalogue place through the repository (locked, versioned like M9). */
async function syncCore(ctx, placeId, mutate) {
  return raw(ctx).atomic(async tx => {
    await tx.lockPlace(placeId);
    const p = structuredClone(await tx.getPlace(placeId));
    if (!p) return { changed: false, place: null };
    const next = mutate(structuredClone(p));
    if (!next) return { changed: false, place: p };
    next.cms = { ...(next.cms || p.cms || { status: p.is_verified ? 'verified' : 'pending' }), version: (p.cms?.version || 0) + 1 };
    await tx.savePlace(next);
    await tx.saveContentVersion('place', next.id, next.cms.version, await tx.getPlace(next.id));
    return { changed: true, place: next };
  });
}

const openStatus = p => {
  const s = getPlaceOpenStatus(p);
  return { status: s.status, label: s.label, reason: s.reason, is_currently_open: s.is_currently_open };
};
const fmtHour = h => (Number.isFinite(h) ? String(h).padStart(2, '0') + ':00' : null);
function hoursText(p) {
  const w = p.opening_hours?.weekly;
  if (w && typeof w === 'object') return weeklyText(w);
  if (Number.isFinite(p.open_hour) && Number.isFinite(p.close_hour)) return `${fmtHour(p.open_hour)} – ${fmtHour(p.close_hour)}`;
  return '';
}

// ── dishes & menu ───────────────────────────────────────────────────────────
// The owner sees its own draft dishes too (raw repository); customers only ever see public ones.
async function dishMap(ctx) { return new Map((await raw(ctx).listDishes()).map(d => [d.id, d])); }
async function campaignDishes(ctx, placeId) {
  return new Set((await ctx.repo.listCampaigns()).filter(c => c.place_id === placeId && c.status === 'active').map(c => c.dish_id));
}
const ITEM_STATUS = { published: 'Đang bán', pending_review: 'Chờ duyệt', new_dish: 'Món mới chờ duyệt an toàn' };
function menuOut(it, dishes, running) {
  const d = it.dish_id ? dishes.get(it.dish_id) : null;
  const pending = it.status === 'pending_review';
  return {
    id: it.id, place_id: it.place_id, name: it.name, price_vnd: it.price_vnd, available: it.available !== false && !it.hidden,
    hidden: !!it.hidden, category: it.category || 'Món chính', dish_id: it.dish_id || null, dish_name: d?.name || null,
    dish_public: !!(d && publicDish(d)), allergen_tags: d ? effectiveAllergens(d) : [], allergen_note: it.allergen_note || null,
    calories: d?.calories ?? null, img_key: it.img_key || d?.img_key || null, status: it.status || 'published',
    status_label: pending ? (it.review_kind === 'new_dish' ? ITEM_STATUS.new_dish : ITEM_STATUS.pending_review) : it.hidden ? 'Đang ẩn' : ITEM_STATUS.published,
    review_kind: it.review_kind || null, source: it.source || 'manual', allergen_added: it.allergen_added || [],
    is_bestseller: !!it.is_bestseller,
    description: it.description || '',
    prep_minutes: Number.isFinite(Number(it.prep_minutes)) ? Number(it.prep_minutes) : null,
    portion_note: it.portion_note || '',
    addons: Array.isArray(it.addons) ? it.addons : [],
    on_recommendations: !!it.core_synced && !it.hidden && it.available !== false, campaign_active: !!(it.dish_id && running.has(it.dish_id)), is_demo: it.is_demo
  };
}
/** A new dish the owner declared (pending M9 safety review) becomes sellable once it is public. */
async function promoteReviewed(ctx, items, dishes) {
  let changed = false;
  for (const it of items) {
    if (it.status !== 'pending_review' || it.review_kind !== 'new_dish' || !it.dish_id) continue;
    const d = dishes.get(it.dish_id);
    if (!d || !publicDish(d)) continue;
    const next = await ctx.ms.update(it.id, cur => (cur.status !== 'pending_review' ? null : { ...cur, status: 'published', available: true, reviewed_at: new Date().toISOString() }));
    if (next.status === 'published') {
      await syncMenuItem(ctx, next, { add: true, claim: !items.some(x => x.id !== it.id && x.dish_id === it.dish_id && x.core_synced) });
      changed = true;
    }
  }
  return changed;
}
async function menuList(ctx, placeId) {
  let [items, dishes, running] = await Promise.all([ctx.ms.list(M, 'menu_item', { where: i => i.place_id === placeId }), dishMap(ctx), campaignDishes(ctx, placeId)]);
  if (await promoteReviewed(ctx, items, dishes)) items = await ctx.ms.list(M, 'menu_item', { where: i => i.place_id === placeId });
  return items.map(i => menuOut(i, dishes, running));
}
/**
 * Push one owner menu item to the catalogue menu the recommender reads (place.menu):
 * price, Còn món / Tạm hết, ẩn. Only items linked to a PUBLIC catalogue dish on a verified place;
 * one catalogue entry per dish (the first item that claimed it, core_synced).
 * `add` = may create the catalogue entry when the place does not sell this dish yet.
 */
async function syncMenuItem(ctx, it, { add = false, claim = false } = {}) {
  if (!it.dish_id) return false;
  if (!it.core_synced && !add) return false;
  const dish = await raw(ctx).getDish(it.dish_id);
  if (!dish || !publicDish(dish)) return false;
  const want = {
    available: it.available !== false && !it.hidden && it.status !== 'pending_review',
    price: it.price_vnd,
    is_bestseller: !!it.is_bestseller,
    description: it.description || null,
    prep_minutes: it.prep_minutes ?? null,
    portion_note: it.portion_note || null,
    addons: Array.isArray(it.addons) && it.addons.length ? it.addons : null
  };
  let linked = false;
  const out = await syncCore(ctx, it.place_id, p => {
    if (p.is_verified !== true) return null;
    p.menu = Array.isArray(p.menu) ? p.menu : [];
    const i = p.menu.findIndex(m => m.dish_id === it.dish_id);
    const liveOps = { ...(p.cms?.live_ops || {}) };
    const bestSet = new Set(Array.isArray(liveOps.bestseller_dish_ids) ? liveOps.bestseller_dish_ids : []);
    if (want.is_bestseller) bestSet.add(it.dish_id);
    else bestSet.delete(it.dish_id);
    const nextBest = [...bestSet];
    const bestChanged = JSON.stringify(nextBest) !== JSON.stringify(liveOps.bestseller_dish_ids || []);
    if (bestChanged) p.cms = { ...(p.cms || {}), live_ops: { ...liveOps, bestseller_dish_ids: nextBest } };
    const extras = {
      ...(want.is_bestseller ? { is_bestseller: true } : {}),
      ...(want.description ? { description: want.description } : {}),
      ...(want.prep_minutes != null ? { prep_minutes: want.prep_minutes } : {}),
      ...(want.portion_note ? { portion_note: want.portion_note } : {}),
      ...(want.addons ? { addons: want.addons } : {})
    };
    if (i < 0) {
      if (!add) return bestChanged ? p : null;
      p.menu.push({ dish_id: it.dish_id, name: it.name, price: want.price, available: want.available, ...extras });
      linked = true;
      return p;
    }
    if (add && !it.core_synced && !claim) return bestChanged ? p : null;      // another item already sells this dish on the app
    linked = true;
    const cur = p.menu[i];
    if (!bestChanged && cur.available === want.available && cur.price === want.price && (cur.name || '') === (it.name || '')
      && !!cur.is_bestseller === want.is_bestseller && (cur.description || null) === want.description
      && (cur.prep_minutes ?? null) === want.prep_minutes && (cur.portion_note || null) === want.portion_note
      && JSON.stringify(cur.addons || null) === JSON.stringify(want.addons)) return null;
    p.menu[i] = { ...cur, name: it.name, available: want.available, price: want.price, is_bestseller: want.is_bestseller,
      description: want.description, prep_minutes: want.prep_minutes, portion_note: want.portion_note, addons: want.addons };
    return p;
  });
  if (linked && !it.core_synced && it.id) await ctx.ms.update(it.id, { core_synced: true });
  return out.changed || linked;
}

// ── statistics ──────────────────────────────────────────────────────────────
async function realRedirects(ctx, placeIds, sinceMs) {
  const r = raw(ctx);
  if (r instanceof PostgresRepository) {
    const q = r.q ? r.q.bind(r) : (t, p) => r.pool.query(t, p);
    return (await q(`SELECT place_id, dish_id, action_type, partner, created_at FROM order_redirects
      WHERE place_id = ANY($1) AND created_at >= $2 ORDER BY created_at DESC LIMIT 20000`, [placeIds, new Date(sinceMs)])).rows
      .map(x => ({ ...x, created_at: new Date(x.created_at).toISOString() }));
  }
  return (ctx.store.orderRedirects || []).filter(o => placeIds.includes(o.place_id) && Date.parse(o.created_at) >= sinceMs);
}
const actionOf = o => o.action_type || redirectAction(o.partner);

/** Per-day totals and per-item rows for one place over the last `days` days (+ the window before). */
async function stats(ctx, placeId, days) {
  const keys = lastDays(days * 2);
  const idx = new Map(keys.map((k, i) => [k, i]));
  const blank = () => keys.map(() => 0);
  const tot = { impressions: { real: blank(), demo: blank() }, directions: { real: blank(), demo: blank() },
    orders: { real: blank(), demo: blank() }, calls: { real: blank(), demo: blank() } };
  const partners = { maps: 0, grab_shopee: 0, xanhsm: 0, call: 0 };
  const items = await menuList(ctx, placeId);
  const rows = new Map(items.map(i => [i.id, { id: i.id, name: i.name, price_vnd: i.price_vnd, img_key: i.img_key, dish_id: i.dish_id,
    impressions: 0, directions: 0, orders: 0, calls: 0, real: 0, demo: 0 }]));
  const cur = i => i >= days; // second half = current window
  const counters = await ctx.ms.list(M, 'stat', { where: s => s.place_id === placeId });
  for (const s of counters) {
    const row = rows.get(s.menu_item_id);
    for (const [metric, key] of [['impressions', 'impressions'], ['directions', 'directions'], ['orders', 'orders'], ['calls', 'calls']]) {
      const arr = s[key] || [];
      keys.forEach((k, i) => {
        const v = arr[SERIES - keys.length + i] || 0;
        tot[metric].demo[i] += v;
        if (cur(i)) {
          if (row) { row[metric] += v; row.demo += v; }
          if (metric === 'directions') partners.maps += v;
          if (metric === 'calls') partners.call += v;
          if (metric === 'orders') {
            const sh = s.order_partners || {};
            partners.grab_shopee += Math.round(v * ((sh.grabfood || 0) + (sh.shopeefood || 0)));
            partners.xanhsm += Math.round(v * (sh.xanhsm || 0));
          }
        }
      });
    }
  }
  // Real "shown in suggestions" counts (src/services/placeStats.js) per day, place level.
  const shown = await placeStatSeries(ctx.ms, placeId, keys.length);
  shown.forEach(r => { const i = idx.get(r.date); if (i !== undefined) tot.impressions.real[i] += r.impressions; });
  const real = await realRedirects(ctx, [placeId], Date.parse(keys[0] + 'T00:00:00+07:00'));
  const byDish = new Map();
  for (const i of items) if (i.dish_id && (!byDish.has(i.dish_id) || i.on_recommendations)) byDish.set(i.dish_id, i.id);
  for (const o of real) {
    const i = idx.get(dayKey(o.created_at));
    if (i === undefined) continue;
    const a = actionOf(o), metric = a === 'direction' ? 'directions' : a === 'call' ? 'calls' : 'orders';
    tot[metric].real[i] += 1;
    if (!cur(i)) continue;
    const row = rows.get(byDish.get(o.dish_id));
    if (row) { row[metric] += 1; row.real += 1; }
    if (a === 'direction') partners.maps += 1;
    else if (a === 'call') partners.call += 1;
    else if (o.partner === 'xanhsm') partners.xanhsm += 1;
    else partners.grab_shopee += 1;
  }
  const sum = (arr, from, to) => arr.slice(from, to).reduce((a, b) => a + b, 0);
  const kpi = metric => {
    const t = tot[metric];
    const realCur = sum(t.real, days), demoCur = sum(t.demo, days);
    const prev = sum(t.real, 0, days) + sum(t.demo, 0, days), value = realCur + demoCur;
    return { value, real: realCur, demo: demoCur, prev, delta_pct: prev ? Math.round(((value - prev) / prev) * 1000) / 10 : null,
      source: metric === 'impressions' ? (demoCur ? 'place_stat + demo_counter' : 'place_stat') : (demoCur ? 'order_redirects + demo_counter' : 'order_redirects') };
  };
  const daily = keys.slice(days).map((k, j) => {
    const i = days + j;
    return { date: k, label: weekdayOf(k), directions: tot.directions.real[i] + tot.directions.demo[i], orders: tot.orders.real[i] + tot.orders.demo[i] };
  });
  return { keys: keys.slice(days), kpis: { impressions: kpi('impressions'), directions: kpi('directions'), orders: kpi('orders'), calls: kpi('calls') },
    daily, partners, rows: [...rows.values()], real_redirects: real.filter(o => idx.get(dayKey(o.created_at)) >= days).length,
    is_demo: counters.length > 0 };
}
const cvr = r => (r.impressions ? Math.round(((r.directions + r.orders) / r.impressions) * 1000) / 10 : null);

// ── OCR ─────────────────────────────────────────────────────────────────────
const PRICE_RE = /(\d{2,3})(?:[.,](\d{3}))?\s*(k|ngan|d|đ|vnd)?\b/i;
const SANDBOX_MENU = '1. Phở bò tái nạm 45k\n2. Phở bò đặc biệt 60.000đ\n3. Quẩy giòn ăn kèm 10k';
async function parseScan(ctx, place, lines) {
  const dishes = await ctx.repo.listDishes();
  const sandbox = { places: [{ ...structuredClone(place), menu: [] }], dishes, ocrQueue: [] }; // engine mutates its copy only
  const parsed = parseMenuOcrText(sandbox, place.id, lines.join('\n'));
  const byId = new Map(dishes.map(d => [d.id, d]));
  return parsed.items.map((p, i) => {
    const hasPrice = PRICE_RE.test(p.raw_text);
    const sim = computeStringSimilarity(p.extracted_name, p.matched_dish_name || '');
    const d = sim > 0 ? byId.get(p.matched_dish_id) : null;
    const confidence = d ? p.confidence : 0.5;
    const inferred = d ? effectiveAllergens(d) : inferredDishAllergens({ name: p.extracted_name });
    return { idx: i + 1, raw_text: p.raw_text, name: ctx.util.cleanText(p.extracted_name, 80), price_vnd: hasPrice ? p.extracted_price : null,
      dish_id: d?.id || null, dish_name: d?.name || null, confidence, allergen_tags: inferred,
      calories: d?.calories ?? null, dish_tags: (d?.tags || []).slice(0, 2),
      status: d && hasPrice && confidence >= 0.95 ? 'ready' : 'pending_review' };
  });
}
const scanOut = s => ({ ...s, total_extracted: s.items.length, auto_approved_count: s.items.filter(i => i.status === 'ready').length,
  queued_for_admin_count: s.items.filter(i => i.status === 'pending_review').length,
  review_queue: 'module', note: 'Món độ tin cậy thấp đang chờ chủ quán xác nhận trước khi đưa vào hàng chờ duyệt Admin.' });

// ── profile ─────────────────────────────────────────────────────────────────
const LINK_HOSTS = { grabfood: ['food.grab.com', 'r.grab.com'], shopeefood: ['shopeefood.vn', 'www.shopeefood.vn'],
  xanhsm: ['xanhsm.com', 'www.xanhsm.com'], befood: ['be.com.vn', 'www.be.com.vn'] };
function cleanLink(partner, v) {
  if (v === '' || v === null) return '';
  if (typeof v !== 'string' || v.length > 300 || /[\s\\]/.test(v)) return undefined;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !LINK_HOSTS[partner].includes(u.hostname)) return undefined;
    // A link to the partner's home page is not the place's page (M5-S05 would open the wrong page).
    if (u.pathname.replace(/\/+$/, '').length < 2) return undefined;
    return u.href;
  } catch { return undefined; }
}
async function profileOf(ctx, placeId) {
  return (await ctx.ms.list(M, 'profile', { where: p => p.place_id === placeId }))[0] || null;
}
async function placeOut(ctx, place, role) {
  const prof = await profileOf(ctx, place.id);
  const menu = (await ctx.ms.list(M, 'menu_item', { where: i => i.place_id === place.id }));
  const rawPauseUntil = prof?.paused_until || place.paused_until || place.cms?.live_ops?.paused_until || null;
  const pauseExpired = place.is_open_override === false && !!prof?.paused_by_merchant && !!rawPauseUntil && Date.parse(rawPauseUntil) <= Date.now();
  const effectiveOpen = place.is_open_override !== false || pauseExpired;
  return {
    id: place.id, name: place.name, address: place.address, phone: place.phone || '', rating: place.rating ?? null,
    review_count: place.review_count ?? null, img_key: place.img_key || null, lat: place.lat, lng: place.lng,
    is_verified: place.is_verified === true, is_open: effectiveOpen, open_status: openStatus(place),
    hours_text: hoursText(place), hours_verified: !!place.opening_hours?.weekly && !!place.verified_at,
    hours_weekly: place.opening_hours?.weekly || null,
    hours_overrides: place.opening_hours?.overrides || {},
    hours_source: place.cms?.hours?.source || (place.opening_hours?.weekly ? 'admin' : null),
    hours_updated_at: place.cms?.hours?.at || null,
    amenities: { has_ac: !!place.has_ac, has_kids_seat: !!place.has_kids_seat, has_parking: !!prof?.has_parking },
    links: { grabfood: place.links?.grabfood || '', shopeefood: place.links?.shopeefood || '', xanhsm: place.links?.xanhsm || '', befood: place.links?.befood || '' },
    link_hosts: { grabfood: LINK_HOSTS.grabfood, shopeefood: LINK_HOSTS.shopeefood, xanhsm: LINK_HOSTS.xanhsm, befood: LINK_HOSTS.befood },
    paused_by_merchant: pauseExpired ? false : !!prof?.paused_by_merchant,
    paused_until: !pauseExpired && rawPauseUntil && Date.parse(rawPauseUntil) > Date.now() ? rawPauseUntil : null,
    crowd_level: prof?.crowd_level || place.crowd_level || place.cms?.live_ops?.crowd_level || 'normal',
    prep_wait_minutes: Number(prof?.prep_wait_minutes || place.prep_wait_minutes || place.cms?.live_ops?.prep_wait_minutes) || 12,
    pending_change: prof?.pending || null,
    menu_count: menu.length, menu_available: menu.filter(i => i.available !== false && i.status !== 'pending_review').length,
    role, role_label: ROLE_LABEL[role]
  };
}
function parseHours(text) {
  const m = String(text || '').match(/(\d{1,2})[:h](\d{2})\s*[–—-]\s*(\d{1,2})[:h](\d{2})/);
  if (!m) return null;
  const hh = (h, mm) => (Number(h) <= 24 && Number(mm) < 60 ? `${String(h).padStart(2, '0')}:${mm}` : null);
  const a = hh(m[1], m[2]), b = hh(m[3], m[4]);
  if (!a || !b || a === b || (b > '24:00')) return null;
  return { open: a, close: b, weekly: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [[a, b]]])) };
}

/** Opening hours from the editor: { weekly: { "0": [["06:00","22:00"]], … } } or one range for
 * every day ("06:00 – 22:00") with closed_days [0..6]. Checked with the M9/M4 schedule validator. */
function hoursInput(body) {
  let weekly;
  if (body.hours && typeof body.hours === 'object' && body.hours.weekly && typeof body.hours.weekly === 'object') {
    weekly = {};
    for (let d = 0; d < 7; d++) {
      const v = body.hours.weekly[d] ?? body.hours.weekly[String(d)];
      if (!Array.isArray(v) || v.length > 3) return { error: 'Cần giờ cho đủ 7 ngày (tối đa 3 ca/ngày; ngày nghỉ = danh sách rỗng)' };
      weekly[d] = v.map(pair => (Array.isArray(pair) ? pair.map(x => String(x ?? '').trim()) : pair));
    }
  } else if (body.hours_text !== undefined) {
    const h = parseHours(body.hours_text);
    if (!h) return { error: 'Giờ mở cửa dạng "06:00 – 22:00"' };
    const closed = Array.isArray(body.closed_days) ? body.closed_days.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6) : [];
    weekly = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, closed.includes(d) ? [] : [[h.open, h.close === '24:00' ? '24:00' : h.close]]]));
  } else return null;
  try { validateHours({ weekly }); } catch (e) { return { error: e.message || 'Giờ mở cửa không hợp lệ' }; }
  if (Object.values(weekly).every(v => !v.length)) return { error: 'Quán nghỉ cả 7 ngày? Hãy dùng "Tạm ngưng nhận khách" thay vì xoá hết giờ.' };
  return { weekly };
}
const DAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const normWeekly = w => (w && typeof w === 'object' ? Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, w[d] ?? w[String(d)] ?? null])) : null);
function weeklyText(w) {
  if (!w) return '';
  const fmt = d => (Array.isArray(w[d]) && w[d].length ? w[d].map(p => `${p[0]} – ${p[1]}`).join(', ') : 'Nghỉ');
  const all = [1, 2, 3, 4, 5, 6, 0].map(fmt);
  if (all.every(x => x === all[0])) return all[0];
  return [1, 2, 3, 4, 5, 6, 0].map((d, i) => `${DAY_SHORT[d]} ${all[i]}`).join(' · ');
}

// Allergen vocabulary of the hard filter (user profiles' hard_allergies use the same codes).
export const ALLERGEN_OPTIONS = [
  ['shrimp', 'Tôm'], ['shellfish', 'Hải sản có vỏ (cua, mực, ốc…)'], ['shrimp_paste', 'Mắm tôm / mắm ruốc'], ['fish', 'Cá / nước mắm'],
  ['peanut', 'Đậu phộng'], ['egg', 'Trứng'], ['dairy', 'Sữa'], ['soy', 'Đậu nành'], ['gluten', 'Gluten (bột mì)']
];
const ALLERGEN_CODES = ALLERGEN_OPTIONS.map(a => a[0]);
const MEAL_KEYS = ['breakfast', 'lunch', 'dinner', 'snack', 'late_night'];

const CLAIM_REVIEWERS = ['super_admin', 'admin'];
const maskPhone = p => (p ? String(p).replace(/^(\+84)(\d{2})\d{4}(\d{3})$/, '0$2****$3') : '');

// ── staff ───────────────────────────────────────────────────────────────────
const staffOut = m => ({ id: m.id, name: m.name, title: m.title || '', phone_masked: m.phone ? m.phone.replace(/^(\+84)(\d{2})\d{4}(\d{3})$/, '0$2****$3') : '',
  role: m.role, role_label: ROLE_LABEL[m.role], rights: ROLE_RIGHTS[m.role], place_ids: m.place_ids || [],
  linked: !!m.user_id, is_demo: m.is_demo });

// ── claims ──────────────────────────────────────────────────────────────────
const CLAIM_LABEL = { pending_review: 'Chờ quản trị duyệt', approved: 'Đã duyệt · bạn là chủ quán', rejected: 'Bị từ chối', withdrawn: 'Đã rút' };
const CLAIM_RULES = 'Cần họ tên người liên hệ và ít nhất một bằng chứng: số điện thoại của quán, số giấy phép kinh doanh, hoặc link ảnh giấy tờ / biển hiệu (https). Quản trị viên xác minh trước khi cấp quyền chủ quán.';
const ROLE_AT_PLACE = { owner: 'Chủ quán', manager: 'Quản lý', family: 'Người nhà chủ quán' };
const digits = v => String(v || '').replace(/\D/g, '');
const sameLocal = (a, b) => { const x = digits(a), y = digits(b); return x.length >= 8 && y.length >= 8 && x.slice(-9) === y.slice(-9); };
const claimOut = c => ({ id: c.id, place_id: c.place_id, place_name: c.place_name, status: c.status, status_label: CLAIM_LABEL[c.status] || c.status,
  note: c.user_note ?? c.note ?? '', evidence: c.evidence || null, checks: c.checks || null, reject_reason: c.reject_reason || null,
  verification: c.verification || '', created_at: c.created_at, reviewed_at: c.reviewed_at || null, membership_id: c.membership_id || null, is_demo: c.is_demo });
function claimEvidence(util, e) {
  if (!e || typeof e !== 'object') return { error: 'Thiếu bằng chứng nhận quán' };
  const contact = util.cleanText(e.contact_name, 80);
  if (contact.length < 2) return { error: 'Cần họ tên người liên hệ' };
  const role = ROLE_AT_PLACE[e.role_at_place] ? e.role_at_place : 'owner';
  const phone = digits(e.place_phone);
  if (e.place_phone && (phone.length < 8 || phone.length > 15)) return { error: 'Số điện thoại quán không hợp lệ' };
  const license = util.cleanText(e.license_no, 40);
  if (license && !/^[\p{L}\p{N}][\p{L}\p{N} ./-]{2,39}$/u.test(license)) return { error: 'Số giấy phép kinh doanh không hợp lệ' };
  const raw = Array.isArray(e.links) ? e.links : e.link ? [e.link] : [];
  if (raw.length > 3) return { error: 'Tối đa 3 link bằng chứng' };
  const links = [];
  for (const l of raw) {
    if (l === '' || l == null) continue;
    let u;
    try { u = new URL(String(l)); } catch { return { error: 'Link bằng chứng phải là địa chỉ https hợp lệ' }; }
    if (u.protocol !== 'https:' || u.username || u.password || String(l).length > 300) return { error: 'Link bằng chứng phải là địa chỉ https hợp lệ' };
    links.push(u.href);
  }
  if (!phone && !license && !links.length) return { error: 'Cần ít nhất một bằng chứng: SĐT của quán, số giấy phép kinh doanh hoặc link ảnh giấy tờ / biển hiệu' };
  return { evidence: { contact_name: contact, role_at_place: role, role_label: ROLE_AT_PLACE[role], place_phone: phone || null, license_no: license || null, links } };
}
function claimChecks(ev, place, user) {
  return {
    place_phone_matches: ev.place_phone ? sameLocal(ev.place_phone, place.phone) : null,
    account_phone_matches_place: user?.phone ? sameLocal(user.phone, place.phone) : false,
    has_license: !!ev.license_no, links: ev.links.length
  };
}
function evidenceSummary(ev, ck) {
  return [`Liên hệ: ${ev.contact_name} (${ev.role_label})`,
    ev.place_phone ? `SĐT quán khai: ${ev.place_phone}${ck.place_phone_matches ? ' (khớp SĐT trong danh mục)' : ' (KHÔNG khớp SĐT trong danh mục)'}` : '',
    ck.account_phone_matches_place ? 'SĐT tài khoản trùng SĐT quán' : '',
    ev.license_no ? `GPKD: ${ev.license_no}` : '', ev.links.length ? `Link: ${ev.links.join(' , ')}` : '',
    ck.place_has_owner ? 'LƯU Ý: quán đã có chủ quán trong hệ thống (chỉ từ chối được, hoặc xử lý quyền chủ cũ trước)' : ''].filter(Boolean).join(' · ');
}
async function hasOwner(ctx, placeId) {
  return (await ctx.ms.list(M, 'membership', { where: m => m.role === 'owner' && (m.place_ids || []).includes(placeId) })).length > 0;
}
async function claimableList(ctx, acc, q, limit) {
  const [places, owners, mine] = await Promise.all([ctx.repo.listPlaces(), ctx.ms.list(M, 'membership', { where: m => m.role === 'owner' }),
    ctx.ms.list(M, 'claim', { ownerId: ctx.userId })]);
  const owned = new Set(owners.flatMap(m => m.place_ids || []));
  const out = [];
  for (const p of places) {
    if (acc.places.has(p.id)) continue;
    if (q && !matchesVietnameseQuery(`${p.name} ${p.address || ''}`, q)) continue;
    const c = [...mine].reverse().find(x => x.place_id === p.id);
    out.push({ id: p.id, name: p.name, address: p.address, has_owner: owned.has(p.id), my_claim_status: c?.status || null });
    if (out.length >= limit) break;
  }
  return out;
}

// ── photos, bookings, reviews ─────────────────────────────────────────────
const MAX_PHOTOS = 6, MAX_PHOTO_CHARS = 700000;
const PHOTO_NOTE = 'Ảnh chờ đội vận hành duyệt quyền sử dụng trước khi hiện cho khách; hiện chỉ chủ quán thấy.';
const photoOut = x => ({ id: x.id, place_id: x.place_id, data_url: x.data_url, media_url: x.media_url || null, caption: x.caption || '', status: x.status,
  status_label: x.status === 'approved' ? 'Đã duyệt' : x.status === 'rejected' ? 'Bị từ chối' : 'Chờ duyệt',
  reject_reason: x.reject_reason || null, created_at: x.created_at, is_demo: x.is_demo });
const BK_LABEL = { pending: 'Chờ quán xác nhận', confirmed: 'Đã xác nhận', rejected: 'Đã từ chối', checked_in: 'Khách đã đến', completed: 'Đã hoàn tất', no_show: 'Khách không đến' };
function bookingOut(b, now = Date.now()) {
  const at = Date.parse(`${b.date}T${b.time}:00+07:00`);
  const placeStatus = b.place_status || (b.status === 'confirmed_instant' ? 'pending' : null);
  return { id: b.id, code: b.code || b.id, place_id: b.place_id, date: b.date, time: b.time, party_size: b.party_size,
    has_baby_chair: !!b.has_baby_chair, ac_room: !!b.ac_room, note: b.note || '', status: b.status,
    source: b.source || 'app', table_label: b.table_label || null, guest_name: b.guest_name || null, guest_phone: b.guest_phone || null,
    status_label: b.status === 'cancelled' ? 'Khách đã huỷ' : b.status === 'rejected_by_place' ? 'Quán đã từ chối' : b.status === 'checked_in' ? 'Khách đã đến' : b.status === 'completed' ? 'Đã hoàn tất' : b.status === 'no_show' ? 'Khách không đến' : BK_LABEL[placeStatus] || b.status,
    place_status: placeStatus, place_reason: b.place_reason || null, is_upcoming: ['confirmed_instant', 'checked_in'].includes(b.status) && at > now - 3 * 3600000,
    checked_in_at: b.checked_in_at || null, completed_at: b.completed_at || null,
    created_at: b.created_at, owner_id: b.owner_id, is_demo: b.is_demo };
}
/** Who booked: display name only, phone masked (never the full number). */
async function customerOf(ctx, userId) {
  const u = userId ? await raw(ctx).getUser(userId) : null;
  if (!u) return { name: 'Khách (tài khoản đã xoá)', phone_masked: '' };
  const name = u.profile?.display_name || u.profile?.name || u.name || (u.guest ? 'Khách vãng lai' : 'Khách');
  return { name, phone_masked: maskPhone(u.phone) };
}
const reviewOut = r => ({ id: r.id, place_id: r.place_id, author_name: r.author_name || 'Khách', rating: r.rating, text: r.text,
  verified: !!r.verified, visited_at: r.visited_at || r.created_at, dish_id: r.dish_id || null,
  reply: r.reply && r.reply.text ? { text: r.reply.text, at: r.reply.at } : null, is_demo: r.is_demo });

// ── route ───────────────────────────────────────────────────────────────────
async function route(ctx) {
  const { method, pathname, body, util, ms } = ctx;
  if (!pathname.startsWith('/api/v1/merchant/')) return null;
  const sub = pathname.slice('/api/v1/merchant'.length);
  if (!ctx.authUser) return util.unauthorized();
  const acc = await access(ctx);
  const isDemo = (...lists) => lists.flat().some(x => x && x.is_demo);

  // Guests (anonymous device sessions) never manage a place; every other route needs a place
  // the caller manages (403 otherwise), except the claim flow below and the admin review.
  const claimFlow = ['/me', '/claim', '/claims', '/claimable', '/places/register-new', '/places/submissions', '/tickets'].includes(sub) || /^\/claims\/[^/]+$/.test(sub);
  if (!sub.startsWith('/admin/')) {
    if (ctx.authUser.guest) return fail(403, 'Cần đăng nhập bằng số điện thoại hoặc Google để quản lý quán (chế độ khách không dùng được).', { code: 'GUEST' });
    if (!claimFlow && !acc.admin && !acc.places.size)
      return fail(403, 'Tài khoản này chưa quản lý quán nào. Gửi yêu cầu nhận quán ở mục Nhận quán (cần quản trị duyệt).', { code: 'NO_MEMBERSHIP' });
  }

  // M6-S01 — who am I, which places; claim a place (with evidence) → admin review → owner.
  if (sub === '/me' && method === 'GET') {
    const places = [];
    for (const [id, role] of acc.places) {
      if (acc.admin && places.length >= 20) break;
      const p = await raw(ctx).getPlace(id);
      if (p) places.push({ id, name: p.name, address: p.address, role, role_label: ROLE_LABEL[role], open_status: openStatus(p) });
    }
    const claims = (await ms.list(M, 'claim', { ownerId: ctx.userId })).reverse().map(claimOut);
    const claimable = acc.admin ? [] : await claimableList(ctx, acc, '', 20);
    return { status: 200, data: { user: { id: ctx.authUser.id, role: ctx.authUser.role }, admin: acc.admin, places,
      memberships: acc.memberships.map(staffOut), claims, claimable, can_claim: !acc.admin,
      claim_rules: CLAIM_RULES, is_demo: isDemo(acc.memberships) } };
  }
  if (sub === '/claimable' && method === 'GET') {
    const q = util.cleanText(ctx.searchParams.get('q'), 60);
    return { status: 200, data: { items: await claimableList(ctx, acc, q, 20), q } };
  }
  if (sub === '/claims' && method === 'GET') {
    const items = (await ms.list(M, 'claim', { ownerId: ctx.userId })).reverse().map(claimOut);
    return { status: 200, data: { items, total: items.length } };
  }
  const myClaim = sub.match(/^\/claims\/([^/]+)$/);
  if (myClaim && method === 'DELETE') {
    const c = await ms.get(decodeURIComponent(myClaim[1]));
    if (!c || c.module !== M || c.kind !== 'claim') return util.notFound('Không tìm thấy yêu cầu nhận quán');
    if (c.owner_id !== ctx.userId) return fail(403, 'Đây không phải yêu cầu của bạn');
    let won = false;
    const next = await ms.update(c.id, cur => { if (cur.status !== 'pending_review') return null; won = true;
      return { ...cur, status: 'withdrawn', withdrawn_at: new Date().toISOString(), verification: 'Người gửi đã rút yêu cầu.' }; });
    if (!won) return fail(409, 'Yêu cầu đã được xử lý, không rút được', { status: next.status });
    return { status: 200, data: claimOut(next) };
  }
  if (sub === '/claim' && method === 'POST') {
    const placeId = util.cleanText(body.place_id, 40);
    if (!placeId) return util.bad('Cần chọn quán (place_id)');
    const place = await ctx.repo.getPlace(placeId);
    if (!place) return util.notFound('Không tìm thấy quán');
    if (acc.places.has(placeId)) return fail(409, 'Bạn đã quản lý quán này');
    const mine = await ms.list(M, 'claim', { ownerId: ctx.userId });
    if (mine.some(c => c.place_id === placeId && c.status === 'pending_review')) return fail(409, 'Yêu cầu nhận quán này đang chờ xác minh');
    if (mine.filter(c => c.status === 'pending_review').length >= 5) return fail(429, 'Bạn đang có 5 yêu cầu chờ duyệt; hãy chờ kết quả trước khi gửi thêm');
    const ev = claimEvidence(util, body.evidence || body);
    if (ev.error) return util.bad(ev.error);
    const userNote = util.cleanText(body.note, 300);
    const checks = { ...claimChecks(ev.evidence, place, ctx.authUser), place_has_owner: await hasOwner(ctx, placeId) };
    const summary = evidenceSummary(ev.evidence, checks);
    const claim = await ms.insert({ module: M, kind: 'claim', ownerId: ctx.userId, data: { place_id: placeId, place_name: place.name,
      // `note` is what the admin review card (M9-S04) prints: the owner's note + the evidence summary.
      note: [userNote, summary].filter(Boolean).join(' · ').slice(0, 900), user_note: userNote,
      evidence: ev.evidence, checks, status: 'pending_review',
      verification: 'Chờ quản trị xác minh bằng chứng (M9-S04). Chưa cấp quyền quản lý quán.' } });
    return { status: 201, data: claimOut(claim) };
  }

  // M9-S04 — admin review of merchant claims (super_admin / admin only). Approval creates
  // the owner membership the claim asked for; rejection keeps the claim with a reason.
  if (sub === '/admin/claims' && method === 'GET') {
    if (!CLAIM_REVIEWERS.includes(ctx.authUser.role)) return fail(403, 'Chỉ quản trị viên được duyệt yêu cầu nhận quán');
    const status = util.cleanText(ctx.searchParams.get('status') || 'pending_review', 20);
    const items = await ms.list(M, 'claim', { where: c => status === 'all' || c.status === status });
    const out = [];
    for (const c of items) {
      const u = await raw(ctx).getUser(c.owner_id);
      out.push({ ...c, claimant: u ? { id: u.id, name: u.profile?.display_name || u.profile?.name || u.name || null,
        phone_masked: maskPhone(u.phone), role: u.role } : null });
    }
    return { status: 200, data: { items: out, total: out.length, status } };
  }
  const claimM = sub.match(/^\/admin\/claims\/([^/]+)\/(approve|reject)$/);
  if (claimM && method === 'POST') {
    if (!CLAIM_REVIEWERS.includes(ctx.authUser.role)) return fail(403, 'Chỉ quản trị viên được duyệt yêu cầu nhận quán');
    const claim = await ms.get(decodeURIComponent(claimM[1]));
    if (!claim || claim.module !== M || claim.kind !== 'claim') return util.notFound('Không tìm thấy yêu cầu nhận quán');
    if (claim.status !== 'pending_review') return fail(409, 'Yêu cầu này đã được xử lý', { status: claim.status });
    const now = new Date().toISOString();
    if (claimM[2] === 'reject') {
      const reason = util.cleanText(body.reason, 500);
      if (reason.length < 3) return util.bad('Cần ghi lý do từ chối');
      const next = await ms.update(claim.id, cur => (cur.status !== 'pending_review' ? null : { ...cur, status: 'rejected',
        reject_reason: reason, reviewed_by: ctx.userId, reviewed_at: now, verification: 'Đã từ chối: ' + reason }));
      if (next.status !== 'rejected' || next.reviewed_at !== now) return fail(409, 'Yêu cầu này đã được xử lý', { status: next.status });
      return { status: 200, data: { claim: next } };
    }
    const claimant = await raw(ctx).getUser(claim.owner_id);
    if (!claimant || claimant.guest) return fail(409, 'Tài khoản gửi yêu cầu không còn tồn tại');
    const place = await raw(ctx).getPlace(claim.place_id);
    if (!place) return util.notFound('Không tìm thấy quán của yêu cầu');
    const owners = await ms.list(M, 'membership', { where: m => m.role === 'owner' && (m.place_ids || []).includes(claim.place_id) });
    if (owners.some(m => m.user_id !== claimant.id)) return fail(409, 'Quán này đã có chủ quán; hãy từ chối yêu cầu hoặc xử lý quyền chủ quán trước');
    const next = await ms.update(claim.id, cur => (cur.status !== 'pending_review' ? null : { ...cur, status: 'approved',
      reviewed_by: ctx.userId, reviewed_at: now, verification: 'Đã xác minh, cấp quyền chủ quán.' }));
    if (next.status !== 'approved' || next.reviewed_at !== now) return fail(409, 'Yêu cầu này đã được xử lý', { status: next.status });
    let membership = owners.find(m => m.user_id === claimant.id) || null;
    if (!membership) {
      membership = await ms.insert({ module: M, kind: 'membership', data: { phone: normalizePhone(claimant.phone || '') || null,
        name: claimant.profile?.display_name || claimant.profile?.name || claimant.name || 'Chủ quán', title: 'Chủ quán', role: 'owner',
        place_ids: [claim.place_id], user_id: claimant.id, linked_at: now, claim_id: claim.id, approved_by: ctx.userId } });
    }
    await ms.update(claim.id, { membership_id: membership.id });
    // Same response as before; the approved account also gets the merchant role so its
    // "Quản lý quán" entry and the /merchant/* gate open at its next request.
    if (claimant.role === 'user' || claimant.role === 'consumer') await raw(ctx).setUserRole(claimant.id, 'merchant');
    return { status: 200, data: { claim: { ...next, membership_id: membership.id }, membership: staffOut(membership) } };
  }

  // M6-S02 — overview KPIs (legacy shape: place + kpis.*_7d + ctr_pct).
  if (sub === '/overview' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'stats'); if (t.error) return t.error;
    const s = await stats(ctx, t.placeId, 7);
    const k = s.kpis;
    const conv = k.directions.value + k.orders.value + k.calls.value;
    const chTotal = Object.values(s.partners).reduce((a, b) => a + b, 0);
    const pct = v => (chTotal ? Math.round((v / chTotal) * 100) : 0);
    const top = [...s.rows].sort((a, b) => b.impressions - a.impressions).slice(0, 3);
    return { status: 200, data: {
      place: await placeOut(ctx, t.place, t.role),
      kpis: { impressions_7d: k.impressions.value, direction_clicks_7d: k.directions.value, order_clicks_7d: k.orders.value,
        call_clicks_7d: k.calls.value, ctr_pct: k.impressions.value ? Math.round((conv / k.impressions.value) * 1000) / 10 : 0 },
      cards: [
        { key: 'impressions', label: 'Hiển thị trong Gợi ý AI', ...k.impressions },
        { key: 'directions', label: 'Bấm Chỉ đường (Maps)', ...k.directions },
        { key: 'orders', label: 'Click Đặt món (Grab/Shopee/Xanh SM)', ...k.orders },
        { key: 'calls', label: 'Cuộc gọi đặt trước', ...k.calls }
      ],
      chart: { days: s.daily, delta_pct: (() => { const c = k.directions.value + k.orders.value, p = k.directions.prev + k.orders.prev; return p ? Math.round(((c - p) / p) * 1000) / 10 : null; })() },
      channels: { total: conv, items: [
        { key: 'maps', label: 'Chỉ đường Google Maps', count: s.partners.maps, pct: pct(s.partners.maps) },
        { key: 'grab_shopee', label: 'Đặt qua GrabFood / Shopee', count: s.partners.grab_shopee, pct: pct(s.partners.grab_shopee) },
        { key: 'xanhsm', label: 'Đặt qua Xanh SM Ngon', count: s.partners.xanhsm, pct: pct(s.partners.xanhsm) },
        { key: 'call', label: 'Gọi điện đặt trước', count: s.partners.call, pct: pct(s.partners.call) }] },
      top_dishes: top.map(r => ({ ...r, cvr_pct: cvr(r) })),
      real_redirects_7d: s.real_redirects, is_demo: s.is_demo,
      sources: { real: 'order_redirects (M5: chỉ đường, đặt món, gọi điện)', demo: 'Bộ đếm demo theo món; lượt hiển thị chỉ có số demo (chưa ghi log hiển thị)' }
    } };
  }

  // M6-S08 — per-dish analytics.
  if (sub === '/analytics' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'stats'); if (t.error) return t.error;
    const days = ctx.searchParams.get('days') === '30' ? 30 : 7;
    const s = await stats(ctx, t.placeId, days);
    const rows = s.rows.map(r => ({ ...r, cvr_pct: cvr(r) })).sort((a, b) => b.impressions - a.impressions || b.orders - a.orders);
    return { status: 200, data: { place_id: t.placeId, place_name: t.place.name, days, rows, totals: s.kpis, real_redirects: s.real_redirects, is_demo: s.is_demo } };
  }

  // M6-S04 — branches (legacy shape: branches[].is_open).
  if (sub === '/branches' && method === 'GET') {
    const branches = [];
    for (const [id, role] of acc.places) {
      if (acc.admin && branches.length >= 20) break;
      const p = await raw(ctx).getPlace(id);
      if (p) branches.push(await placeOut(ctx, p, role));
    }
    return { status: 200, data: { branches, total: branches.length, is_demo: isDemo(acc.memberships) } };
  }

  // M6-S03 — place profile.
  const placeM = sub.match(/^\/places\/([^/]+)$/);
  if (placeM && !['register-new', 'submissions'].includes(placeM[1]) && method === 'GET') {
    ctx.body.place_id = decodeURIComponent(placeM[1]);
    const t = await placeFor(ctx, acc, 'read'); if (t.error) return t.error;
    return { status: 200, data: await placeOut(ctx, t.place, t.role) };
  }
  if (placeM && (method === 'PUT' || method === 'PATCH')) {
    const placeId = decodeURIComponent(placeM[1]);
    const t = await placeFor({ ...ctx, body: { place_id: placeId }, searchParams: new URLSearchParams() }, acc, 'profile'); if (t.error) return t.error;
    const p = t.place, prof = await profileOf(ctx, placeId);
    // Validate everything first.
    const links = {};
    if (body.links !== undefined) {
      if (!body.links || typeof body.links !== 'object') return util.bad('links không hợp lệ');
      for (const k of ['grabfood', 'shopeefood', 'xanhsm', 'befood']) {
        if (body.links[k] === undefined) continue;
        const v = cleanLink(k, body.links[k]);
        if (v === undefined) return util.bad(`Link ${k} phải là https trên tên miền chính thức (${LINK_HOSTS[k].join(', ')})`);
        links[k] = v;
      }
    }
    const pending = {};
    if (body.name !== undefined) {
      const n = util.cleanText(body.name, 120);
      if (n.length < 2) return util.bad('Tên quán cần ít nhất 2 ký tự');
      if (n !== p.name) pending.name = n;
    }
    if (body.address !== undefined) {
      const a = util.cleanText(body.address, 200);
      if (a.length < 5) return util.bad('Địa chỉ quá ngắn');
      if (a !== p.address) pending.address = a;
    }
    // Opening hours: the verified owner/manager's own schedule takes effect at once (it is what
    // decides "Đang mở" in suggestions, src/services/placeHours.js). A place not verified yet keeps
    // them pending like name/address.
    const hours = hoursInput(body);
    if (hours?.error) return util.bad(hours.error);
    const hoursChanged = !!hours && JSON.stringify(hours.weekly) !== JSON.stringify(normWeekly(p.opening_hours?.weekly));
    if (hoursChanged && p.is_verified !== true) pending.opening_hours = { weekly: hours.weekly }, pending.hours_text = weeklyText(hours.weekly);
    const bool = v => (v === undefined ? undefined : v === true || v === 'true');
    const am = body.amenities || {};
    const hasAc = bool(am.has_ac), hasKids = bool(am.has_kids_seat), hasParking = bool(am.has_parking), paused = bool(body.paused);
    const phoneIn = body.phone !== undefined ? util.cleanText(body.phone, 24) : undefined;
    if (paused === false && p.is_open_override === false && !prof?.paused_by_merchant)
      return fail(409, 'Quán đang tạm ẩn do báo cáo/kiểm duyệt (M9), chủ quán không tự mở lại được', { code: 'PAUSED_BY_MODERATION' });
    const applyHours = hoursChanged && p.is_verified === true;
    const coreChange = Object.keys(links).length || hasAc !== undefined || hasKids !== undefined || paused !== undefined || applyHours || phoneIn !== undefined;
    let synced = false;
    if (coreChange) {
      const out = await syncCore(ctx, placeId, q => {
        let changed = false;
        const set = (k, v) => { if (v !== undefined && q[k] !== v) { q[k] = v; changed = true; } };
        set('has_ac', hasAc); set('has_kids_seat', hasKids);
        if (phoneIn !== undefined) set('phone', phoneIn);
        if (applyHours) {
          const at = new Date().toISOString();
          q.opening_hours = { ...(q.opening_hours?.overrides ? { overrides: q.opening_hours.overrides } : {}), weekly: hours.weekly };
          q.verified_at = at;   // hours freshness (90-day rule) restarts with the owner's own schedule
          q.cms = { ...(q.cms || { status: q.is_verified ? 'verified' : 'pending' }), hours: { source: 'merchant', by: ctx.userId, at } };
          changed = true;
        }
        if (paused === true) {
          set('is_open_override', false);
          q.paused_until = null;
          q.cms = { ...(q.cms || {}), live_ops: { ...(q.cms?.live_ops || {}), paused_until: null } };
          changed = true;
        }
        if (paused === false && prof?.paused_by_merchant) {
          set('is_open_override', true);
          q.paused_until = null;
          q.cms = { ...(q.cms || {}), live_ops: { ...(q.cms?.live_ops || {}), paused_until: null } };
          changed = true;
        }
        if (Object.keys(links).length) {
          const next = { ...(q.links || {}) };
          for (const [k, v] of Object.entries(links)) { if (v) next[k] = v; else delete next[k]; }
          if (JSON.stringify(next) !== JSON.stringify(q.links || {})) { q.links = next; changed = true; }
        }
        return changed ? q : null;
      });
      synced = out.changed;
    }
    const now = new Date().toISOString();
    const nextProf = {
      ...(prof || {}),
      place_id: placeId,
      has_parking: hasParking ?? prof?.has_parking ?? false,
      paused_by_merchant: paused === true ? true : paused === false ? false : !!prof?.paused_by_merchant,
      paused_until: paused !== undefined ? null : (prof?.paused_until || null),
      pending: Object.keys(pending).length ? { ...(prof?.pending || {}), ...pending, status: 'pending_review', requested_by: ctx.userId, requested_at: now,
        note: 'Chờ xác minh trước khi hiển thị trên gợi ý; giờ mở cửa chưa xác minh không bao giờ hiện là Đang mở.' } : (prof?.pending || null),
      updated_by: ctx.userId };
    if (prof) await ms.update(prof.id, nextProf);
    else await ms.insert({ module: M, kind: 'profile', data: nextProf });
    const fresh = await raw(ctx).getPlace(placeId);
    return { status: 200, data: { ...(await placeOut(ctx, fresh, t.role)), synced_to_catalogue: synced, hours_applied: applyHours, pending_fields: Object.keys(pending) } };
  }

  // Holiday / Special Date Closures & Custom Hours (opening_hours.overrides)
  const holM = sub.match(/^\/places\/([^/]+)\/holidays$/);
  if (holM && (method === 'PUT' || method === 'POST')) {
    const placeId = decodeURIComponent(holM[1]);
    const role = acc.places.get(placeId);
    if (!role || !PERMS[role].includes('profile')) return fail(403, 'Chỉ Chủ quán / Quản lý mới được cài đặt lịch nghỉ lễ');
    const p = await raw(ctx).getPlace(placeId);
    if (!p) return util.notFound('Không tìm thấy quán');
    const rawOv = body.overrides && typeof body.overrides === 'object' && !Array.isArray(body.overrides) ? body.overrides : null;
    if (!rawOv) return util.bad('Cần gửi object overrides dạng { "YYYY-MM-DD": [] | [["08:00","14:00"]] }');
    const cleaned = {};
    for (const [dt, val] of Object.entries(rawOv)) {
      if (!isDay(dt)) return util.bad(`Ngày không hợp lệ: ${dt} (dùng YYYY-MM-DD)`);
      if (!Array.isArray(val) || val.length > 3) return util.bad(`Khung giờ ngày ${dt} không hợp lệ`);
      cleaned[dt] = val.map(pair => (Array.isArray(pair) ? pair.map(x => String(x ?? '').trim()) : pair));
    }
    const baseWeekly = p.opening_hours?.weekly || Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [['07:00', '21:00']]]));
    try { validateHours({ weekly: baseWeekly, overrides: cleaned }); } catch (e) { return util.bad(e.message || 'Lịch nghỉ lễ không hợp lệ'); }
    await syncCore(ctx, placeId, q => {
      q.opening_hours = { weekly: q.opening_hours?.weekly || baseWeekly, overrides: cleaned };
      return q;
    });
    await logActivity(ctx, placeId, 'holiday_override', `Cập nhật ${Object.keys(cleaned).length} ngày lịch nghỉ lễ / giờ đặc biệt`);
    const fresh = await raw(ctx).getPlace(placeId);
    return { status: 200, data: await placeOut(ctx, fresh, role) };
  }

  // Partner Quick Busy Mode & Timed Pause (GrabMerchant-style: 30m / 60m / today + crowd_level & prep_wait_minutes)
  const busyM = sub.match(/^\/places\/([^/]+)\/busy-mode$/);
  if (busyM && method === 'POST') {
    const placeId = decodeURIComponent(busyM[1]);
    const role = acc.places.get(placeId);
    if (!role) return fail(403, 'Bạn không quản lý quán này');
    const p = await raw(ctx).getPlace(placeId);
    if (!p) return util.notFound('Không tìm thấy quán');
    const prof = (await ms.list(M, 'profile', { where: x => x.place_id === placeId }))[0] || null;
    const crowdLevel = ['normal', 'busy', 'very_busy'].includes(body.crowd_level) ? body.crowd_level : (prof?.crowd_level || 'normal');
    const defaultWait = crowdLevel === 'very_busy' ? 35 : crowdLevel === 'busy' ? 20 : 12;
    const prepWait = body.prep_wait_minutes !== undefined ? Math.max(5, Math.min(90, Math.round(Number(body.prep_wait_minutes) || defaultWait))) : defaultWait;
    let pausedByMerchant = !!prof?.paused_by_merchant;
    let pausedUntil = prof?.paused_until || null;
    let openOverride = p.is_open_override !== false;
    if (body.pause_preset === 'resume' || body.paused === false) {
      if (p.is_open_override === false && !prof?.paused_by_merchant) {
        return fail(409, 'Quán đang tạm ẩn do đội kiểm duyệt, chủ quán không tự mở lại được');
      }
      pausedByMerchant = false;
      pausedUntil = null;
      openOverride = true;
    } else if (['30m', '60m', 'today', 'indefinite'].includes(body.pause_preset) || body.paused === true) {
      pausedByMerchant = true;
      openOverride = false;
      if (body.pause_preset === '30m') pausedUntil = new Date(Date.now() + 30 * 60000).toISOString();
      else if (body.pause_preset === '60m') pausedUntil = new Date(Date.now() + 60 * 60000).toISOString();
      else if (body.pause_preset === 'today') pausedUntil = new Date(`${dayKey()}T23:59:00+07:00`).toISOString();
      else pausedUntil = null;
    }
    await syncCore(ctx, placeId, q => {
      q.is_open_override = openOverride;
      q.paused_until = pausedUntil;
      q.crowd_level = crowdLevel;
      q.prep_wait_minutes = prepWait;
      q.cms = { ...(q.cms || {}), live_ops: { ...(q.cms?.live_ops || {}), paused_until: pausedUntil, crowd_level: crowdLevel, prep_wait_minutes: prepWait } };
      return q;
    });
    const nextProf = {
      ...(prof || { place_id: placeId }),
      crowd_level: crowdLevel,
      prep_wait_minutes: prepWait,
      paused_by_merchant: pausedByMerchant,
      paused_until: pausedUntil,
      updated_by: ctx.userId
    };
    if (prof) await ms.update(prof.id, nextProf);
    else await ms.insert({ module: M, kind: 'profile', data: nextProf });
    await logActivity(ctx, placeId, 'busy_mode',
      body.pause_preset ? (body.pause_preset === 'resume' ? 'Mở bán lại quán ngay' : `Bật tạm ngưng nhận khách (${body.pause_preset})`) : `Đổi nhịp bếp: ${crowdLevel} (~${prepWait}p)`
    );
    const fresh = await raw(ctx).getPlace(placeId);
    return { status: 200, data: await placeOut(ctx, fresh, role) };
  }

  // Printable Counter / Table QR Standee Kit (Menu, GPS Review, & Active Vouchers)
  const qrKitM = sub.match(/^\/places\/([^/]+)\/qr-kit$/);
  if (qrKitM && method === 'GET') {
    const placeId = decodeURIComponent(qrKitM[1]);
    const role = acc.places.get(placeId);
    if (!role) return fail(403, 'Bạn không quản lý quán này');
    const p = await raw(ctx).getPlace(placeId);
    if (!p) return util.notFound('Không tìm thấy quán');
    const proto = String(ctx.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();
    const host = String(ctx.headers?.['x-forwarded-host'] || ctx.headers?.host || 'taste-of-vietnam.onrender.com').split(',')[0].trim();
    const origin = `${proto}://${host}`;
    const menuUrl = `${origin}/v2/places?placeId=${encodeURIComponent(p.id)}`;
    const reviewUrl = `${origin}/v2/community?tab=reviews&placeId=${encodeURIComponent(p.id)}`;
    const bookingUrl = `${origin}/v2/booking?placeId=${encodeURIComponent(p.id)}`;
    const vouchers = (await ms.list('M13', 'voucher')).filter(v => v.active !== false && (v.place_ids || []).includes(p.id)).slice(0, 3);
    const cards = [
      { id: 'menu', title: 'Xem Thực đơn & Gợi ý món', subtitle: p.name, url: menuUrl, qr_svg_data_url: qrSvgDataUrl(menuUrl, { dark: '#1C1917' }) },
      { id: 'review', title: 'Quét Đánh giá xác thực GPS', subtitle: 'Khách check-in tại quán & chấm sao thật', url: reviewUrl, qr_svg_data_url: qrSvgDataUrl(reviewUrl, { dark: '#1F6B2E' }) },
      { id: 'booking', title: 'Đặt bàn giữ chỗ trực tiếp', subtitle: 'Nhanh gọn không cần gọi điện', url: bookingUrl, qr_svg_data_url: qrSvgDataUrl(bookingUrl, { dark: '#D94B2B' }) },
      ...vouchers.map(v => {
        const vUrl = `${origin}/v2/booking?tab=vouchers&code=${encodeURIComponent(v.code)}`;
        return { id: `voucher-${v.id}`, title: `Ưu đãi: ${v.code}`, subtitle: v.title, url: vUrl, qr_svg_data_url: qrSvgDataUrl(vUrl, { dark: '#9A3412' }) };
      })
    ];
    return { status: 200, data: { place_id: p.id, place_name: p.name, place_address: p.address || '', cards } };
  }

  // Self-Serve Register New Restaurant (when not listed yet -> queued for Admin M9 verification, Rule 5)
  if (sub === '/places/register-new' && method === 'POST') {
    const name = util.cleanText(body.name || '', 120);
    const address = util.cleanText(body.address || '', 240);
    const phone = util.cleanText(body.phone || '', 24);
    const contactName = util.cleanText(body.contact_name || '', 80);
    if (name.length < 3 || address.length < 8) return util.bad('Cần nhập tên quán (≥3 ký tự) và địa chỉ đầy đủ (≥8 ký tự)');
    const lat = body.lat !== undefined && body.lat !== '' ? Number(body.lat) : null;
    const lng = body.lng !== undefined && body.lng !== '' ? Number(body.lng) : null;
    const sampleMenu = util.cleanText(body.sample_menu || '', 600);
    const licenseNo = util.cleanText(body.license_no || '', 60);
    const id = `AIP-MERCH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const rec = await ms.insert({
      module: 'M9', kind: 'ai_proposal', id, ownerId: ctx.userId, isDemo: false,
      data: {
        entity_type: 'place',
        status: 'pending_review',
        source: 'merchant_self_register',
        submitted_by: ctx.userId,
        payload: {
          name,
          address,
          phone,
          ...(Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : {}),
          has_ac: body.has_ac === true,
          has_kids_seat: body.has_kids_seat === true,
          source: { author: contactName || name, url: '', license: licenseNo ? `GPKD ${licenseNo}` : 'Chủ quán tự đăng ký qua Cổng Đối tác' },
          evidence: `Chủ quán tự đăng ký: ${contactName || 'Chủ quán'} · SĐT: ${phone || 'Chưa cung cấp'}${licenseNo ? ` · GPKD: ${licenseNo}` : ''}${sampleMenu ? ` · Món bán: ${sampleMenu}` : ''}`
        },
        created_at: new Date().toISOString()
      }
    });
    return { status: 201, data: { id: rec.id, name, address, status: 'pending_review', note: 'Hồ sơ quán mới đã gửi tới đội ngũ kiểm duyệt. Quán sẽ hiển thị công khai sau khi xác minh.' } };
  }
  if (sub === '/places/submissions' && method === 'GET') {
    const mine = (await ms.list('M9', 'ai_proposal', { ownerId: ctx.userId }))
      .filter(x => x.entity_type === 'place' && x.source === 'merchant_self_register')
      .map(x => ({
        id: x.id,
        name: x.payload?.name || '',
        address: x.payload?.address || '',
        phone: x.payload?.phone || '',
        status: x.status || 'pending_review',
        reject_reason: x.reject_reason || null,
        created_at: x.created_at
      }))
      .reverse();
    return { status: 200, data: { total: mine.length, items: mine } };
  }

  // Fast 86 Bulk Menu Operations (morning reopen all out-of-stock, bulk 86/available, bulk price adjust)
  if (sub === '/menu/bulk' && method === 'POST') {
    const t = await placeFor(ctx, acc, 'read'); if (t.error) return t.error;
    const action = util.cleanText(body.action || '', 24);
    if (!['reopen_all_out', 'mark_out', 'mark_available', 'adjust_price'].includes(action)) {
      return util.bad('action phải là reopen_all_out | mark_out | mark_available | adjust_price');
    }
    if (action === 'adjust_price' && !PERMS[t.role].includes('menu')) {
      return fail(403, 'Nhân viên không được điều chỉnh giá bán');
    }
    const items = await ms.list(M, 'menu_item', { where: i => i.place_id === t.placeId });
    const idSet = new Set(Array.isArray(body.ids) ? body.ids.map(String) : []);
    const targets = action === 'reopen_all_out'
      ? items.filter(i => i.available === false && i.status !== 'pending_review')
      : items.filter(i => idSet.has(i.id));
    let updatedCount = 0;
    const deltaVnd = Number(body.delta_vnd) || 0;
    const deltaPct = Number(body.delta_pct) || 0;
    for (const it of targets) {
      if (action === 'reopen_all_out' || action === 'mark_available') {
        if (it.status === 'pending_review') continue;
        const next = await ms.update(it.id, { available: true, updated_by: ctx.userId });
        await syncMenuItem(ctx, next);
        updatedCount++;
      } else if (action === 'mark_out') {
        const next = await ms.update(it.id, { available: false, updated_by: ctx.userId });
        await syncMenuItem(ctx, next);
        updatedCount++;
      } else if (action === 'adjust_price') {
        const curPrice = Number(it.price_vnd) || 0;
        let nextPrice = deltaPct ? Math.round((curPrice * (1 + deltaPct / 100)) / 1000) * 1000 : curPrice + Math.round(deltaVnd);
        nextPrice = Math.max(0, Math.min(10000000, nextPrice));
        const next = await ms.update(it.id, { price_vnd: nextPrice, updated_by: ctx.userId });
        await syncMenuItem(ctx, next);
        updatedCount++;
      }
    }
    return { status: 200, data: { action, updated_count: updatedCount } };
  }

  // Export Menu CSV (UTF-8 BOM ready for Excel / POS import)
  if (sub === '/menu/export' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'read'); if (t.error) return t.error;
    const items = await menuList(ctx, t.placeId);
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = 'id,name,category,price_vnd,available,is_bestseller,prep_minutes,portion_note,description,allergens';
    const lines = items.map(i => [
      esc(i.id), esc(i.name), esc(i.category), i.price_vnd || 0, i.available ? 'true' : 'false',
      i.is_bestseller ? 'true' : 'false', i.prep_minutes ?? '', esc(i.portion_note), esc(i.description),
      esc((i.allergen_tags || []).join('|'))
    ].join(','));
    return { status: 200, data: { place_id: t.placeId, place_name: t.place.name, count: items.length, csv: '\uFEFF' + [header, ...lines].join('\n') } };
  }

  // M6-S05 — menu (legacy shape: items[] with id, name, price_vnd, available, category).
  if (sub === '/menu' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'read'); if (t.error) return t.error;
    const items = await menuList(ctx, t.placeId);
    return { status: 200, data: { place_id: t.placeId, place_name: t.place.name, role: t.role, items, total: items.length, is_demo: isDemo(items) } };
  }
  if (sub === '/menu' && method === 'POST') {
    const t = await placeFor(ctx, acc, 'menu'); if (t.error) return t.error;
    const name = util.cleanText(body.name, 80);
    const price = Number(body.price_vnd);
    if (name.length < 2) return util.bad('Cần tên món (ít nhất 2 ký tự)');
    if (!Number.isSafeInteger(price) || price < 0 || price > 10000000) return util.bad('Giá phải là số nguyên từ 0 đến 10.000.000đ');
    const category = util.cleanText(body.category, 40) || 'Món chính';
    const items = await ms.list(M, 'menu_item', { where: i => i.place_id === t.placeId });
    const dishes0 = () => dishMap(ctx);
    // (a) A dish of the catalogue (Thư viện món): inherits its reviewed allergen tags; goes on the
    //     place's menu the recommender reads, so the existing allergy hard filter applies to it.
    if (body.dish_id) {
      const dishId = util.cleanText(body.dish_id, 40);
      const d = await ctx.repo.getDish(dishId);   // public catalogue only
      if (!d) return util.bad('Món không có (hoặc chưa được duyệt) trong Thư viện món');
      const claim = !items.some(x => x.dish_id === dishId && x.core_synced);
      let rec = await ms.insert({ module: M, kind: 'menu_item', data: { place_id: t.placeId, dish_id: dishId, name, price_vnd: price,
        available: body.available !== false, category, img_key: null, core_synced: false, status: 'published', source: 'catalogue', created_by: ctx.userId } });
      const linked = await syncMenuItem(ctx, rec, { add: true, claim });
      rec = await ms.get(rec.id);
      const out = menuOut(rec, await dishes0(), await campaignDishes(ctx, t.placeId));
      return { status: 201, data: { ...out, linked_to_suggestions: linked,
        note: linked ? 'Đã thêm vào thực đơn trên ứng dụng: món hiện trong gợi ý khi quán đang mở (bộ lọc dị ứng dùng nhãn của Thư viện món).'
          : t.place.is_verified !== true ? 'Quán chưa được xác minh nên món chưa lên gợi ý.'
          : 'Món này đã có trên gợi ý qua một mục khác của thực đơn; mục này chỉ hiện trong Cổng Quán.' } };
    }
    // (b) A new dish of the place (not in the catalogue): allergen labels are REQUIRED. The dish is
    //     created in the catalogue as a draft (cms draft, safety pending) and only reaches customers
    //     after the M9 safety review publishes it; then the hard allergy filter runs on its tags
    //     (declared ∪ implied by its name/ingredients, src/services/allergenLexicon.js).
    const declared = Array.isArray(body.allergen_tags) ? [...new Set(body.allergen_tags.map(String))] : null;
    if (declared === null && body.no_allergens !== true)
      return fail(400, 'Món mới phải khai báo nhãn dị ứng: chọn các chất có trong món, hoặc xác nhận "Không chứa chất gây dị ứng nào trong danh sách".', { code: 'ALLERGENS_REQUIRED', allergen_options: ALLERGEN_OPTIONS });
    if (declared && !declared.length && body.no_allergens !== true)
      return fail(400, 'Chưa chọn nhãn dị ứng nào. Nếu món không có chất nào trong danh sách, hãy tick "Không chứa chất gây dị ứng".', { code: 'ALLERGENS_REQUIRED', allergen_options: ALLERGEN_OPTIONS });
    if (declared?.length && body.no_allergens === true) return util.bad('Đã chọn nhãn dị ứng thì không thể đồng thời xác nhận "Không chứa chất gây dị ứng"');
    if (declared && declared.some(x => !ALLERGEN_CODES.includes(x))) return util.bad('Nhãn dị ứng không hợp lệ');
    const ingredients = util.cleanList(body.ingredients, 30, 80).filter(x => x.length >= 2);
    const inferred = inferredDishAllergens({ name, ingredients: ingredients.map(n => ({ name: n })) });
    const tags = [...new Set([...(declared || []), ...inferred])];
    const added = inferred.filter(x => !(declared || []).includes(x));
    const slots = util.cleanList(body.meal_slots, 5, 20).filter(k => MEAL_KEYS.includes(k));
    const REGIONS = ['Miền Bắc', 'Miền Trung', 'Miền Nam', 'Toàn quốc'];
    let d;
    try {
      d = dishInput({ name, region: REGIONS.includes(body.region) ? body.region : 'Toàn quốc', meal_slots: slots.length ? slots : ['lunch', 'dinner'],
        allergen_tags: tags, description: util.cleanText(body.description, 400), ref_price: price,
        ingredients: ingredients.map(n => ({ name: n, amount: 0, unit: 'theo quán' })) });
    } catch (e) { return util.bad(e.message || 'Món không hợp lệ'); }
    d.id = 'DISH-Q' + crypto.randomBytes(5).toString('hex').toUpperCase();
    d.img_key = '';
    d.cms.source = { author: `Chủ quán ${t.place.name}`, url: '', license: 'Chủ quán tự khai báo món của quán (chưa có công thức)' };
    d.cms.merchant = { place_id: t.placeId, by: ctx.userId, at: new Date().toISOString(), allergens_declared: declared || [], no_allergens: body.no_allergens === true, allergens_added: added };
    await raw(ctx).createDish(d);
    await raw(ctx).saveContentVersion('dish', d.id, d.cms.version, await raw(ctx).getDish(d.id));
    const rec = await ms.insert({ module: M, kind: 'menu_item', data: { place_id: t.placeId, dish_id: d.id, name, price_vnd: price,
      available: false, category, img_key: null, core_synced: false, status: 'pending_review', review_kind: 'new_dish', source: 'merchant_new',
      allergen_declared: declared || [], allergen_added: added, created_by: ctx.userId } });
    return { status: 201, data: { ...menuOut(rec, await dishes0(), await campaignDishes(ctx, t.placeId)), dish_id: d.id, allergen_tags: tags,
      review: 'Món mới chờ quản trị duyệt an toàn (M9) trước khi lên gợi ý.' + (added.length ? ` Đã tự thêm nhãn theo tên/nguyên liệu: ${added.join(', ')}.` : '') } };
  }
  // M6-S05 — search the catalogue to link a menu item (public dishes only, with their allergen tags).
  if (sub === '/dishes' && method === 'GET') {
    await placeFor(ctx, acc, 'read');
    const q = util.cleanText(ctx.searchParams.get('q'), 60);
    const all = await ctx.repo.listDishes();
    const items = all.filter(d => !q || matchesVietnameseQuery(d.name, q)).slice(0, 20)
      .map(d => ({ id: d.id, name: d.name, region: d.region || null, img_key: d.img_key || null, category: d.category || null,
        allergen_tags: effectiveAllergens(d), ref_price: d.ref_price ?? null }));
    return { status: 200, data: { items, q, allergen_options: ALLERGEN_OPTIONS } };
  }
  const menuM = sub.match(/^\/menu\/([^/]+)$/);
  if (menuM && menuM[1] !== 'ocr' && ['PUT', 'PATCH', 'DELETE'].includes(method)) {
    const it = await ms.get(decodeURIComponent(menuM[1]));
    if (!it || it.module !== M || it.kind !== 'menu_item') return util.notFound('Không tìm thấy món');
    const role = acc.places.get(it.place_id);
    if (!role) return fail(403, 'Bạn không quản lý quán này');
    if (method === 'DELETE') {
      if (!PERMS[role].includes('menu')) return fail(403, `Vai trò ${ROLE_LABEL[role]} không được xoá món`);
      await ms.remove(it.id);
      // A reviewed catalogue entry is never removed from here; it is only marked "Tạm hết".
      if (it.core_synced) await syncMenuItem(ctx, { ...it, available: false });
      return { status: 200, data: { deleted: true, id: it.id } };
    }
    const keys = Object.keys(body).filter(k => ['name', 'price_vnd', 'available', 'category', 'hidden', 'is_bestseller', 'description', 'prep_minutes', 'portion_note', 'addons'].includes(k));
    if (!keys.length) return util.bad('Không có thay đổi');
    if (keys.some(k => k !== 'available') && !PERMS[role].includes('menu'))
      return fail(403, 'Nhân viên chỉ được bật/tắt Còn món / Tạm hết');
    const patch = {};
    if (body.name !== undefined) { const n = util.cleanText(body.name, 80); if (n.length < 2) return util.bad('Tên món quá ngắn'); patch.name = n; }
    if (body.price_vnd !== undefined) {
      const pr = Number(body.price_vnd);
      if (!Number.isSafeInteger(pr) || pr < 0 || pr > 10000000) return util.bad('Giá phải là số nguyên từ 0 đến 10.000.000đ');
      patch.price_vnd = pr;
    }
    if (body.available !== undefined) {
      if (typeof body.available !== 'boolean') return util.bad('available phải là true/false');
      if (body.available && it.status === 'pending_review') return fail(409, 'Món đang chờ duyệt, chưa bật bán được');
      patch.available = body.available;
    }
    if (body.category !== undefined) patch.category = util.cleanText(body.category, 40) || 'Món chính';
    if (body.hidden !== undefined) {
      if (typeof body.hidden !== 'boolean') return util.bad('hidden phải là true/false');
      patch.hidden = body.hidden;   // "Ẩn món": off the app's menu and suggestions, kept in the portal
    }
    if (body.is_bestseller !== undefined) {
      if (typeof body.is_bestseller !== 'boolean') return util.bad('is_bestseller phải là true/false');
      patch.is_bestseller = body.is_bestseller;
    }
    if (body.description !== undefined) patch.description = util.cleanText(body.description, 300);
    if (body.portion_note !== undefined) patch.portion_note = util.cleanText(body.portion_note, 80);
    if (body.prep_minutes !== undefined) {
      patch.prep_minutes = body.prep_minutes === '' || body.prep_minutes === null ? null : Math.max(1, Math.min(180, Math.round(Number(body.prep_minutes) || 10)));
    }
    if (body.addons !== undefined) {
      if (!Array.isArray(body.addons)) return util.bad('addons phải là mảng');
      patch.addons = body.addons
        .map(a => ({ name: util.cleanText(a?.name || '', 60), price_vnd: Math.max(0, Math.min(2000000, Math.round(Number(a?.price_vnd) || 0))) }))
        .filter(a => a.name.length >= 1)
        .slice(0, 12);
    }
    const next = await ms.update(it.id, { ...patch, updated_by: ctx.userId });
    const synced = await syncMenuItem(ctx, next);
    if (patch.available !== undefined) {
      await logActivity(ctx, it.place_id, 'menu_toggle', `${patch.available ? 'Mở bán lại' : 'Báo tạm hết'} món "${next.name}"`);
    } else if (patch.price_vnd !== undefined && patch.price_vnd !== it.price_vnd) {
      await logActivity(ctx, it.place_id, 'menu_edit', `Đổi giá "${next.name}": ${Number(it.price_vnd || 0).toLocaleString('vi-VN')}đ → ${patch.price_vnd.toLocaleString('vi-VN')}đ`);
    }
    return { status: 200, data: { ...menuOut(next, await dishMap(ctx), await campaignDishes(ctx, it.place_id)), synced_to_catalogue: synced } };
  }

  // M6-S06 — AI menu OCR.
  if (sub === '/menu/ocr' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'ocr'); if (t.error) return t.error;
    const scans = (await ms.list(M, 'ocr_scan', { where: s => s.place_id === t.placeId })).reverse();
    return { status: 200, data: { place_id: t.placeId, place_name: t.place.name, scans: scans.slice(0, 10).map(scanOut), latest: scans[0] ? scanOut(scans[0]) : null, is_demo: isDemo(scans.slice(0, 1)) } };
  }
  if (sub === '/menu/ocr' && method === 'POST') {
    const t = await placeFor(ctx, acc, 'ocr'); if (t.error) return t.error;
    const text = typeof body.raw_text === 'string' ? body.raw_text.slice(0, 4000) : '';
    let lines = text.split(/\r?\n/).map(l => util.cleanText(l, 120)).filter(l => l.length >= 2).slice(0, 40);
    const image = util.cleanText(body.image_name, 120);
    const imageDataUrl = typeof body.image_data_url === 'string' && body.image_data_url.trim() ? body.image_data_url.trim() : '';
    let sandbox = false;
    let visionModelUsed = null;
    if (!lines.length && imageDataUrl && llmAvailable()) {
      const visionOut = await extractMenuFromVision(ctx.repo, { id: ctx.userId, role: 'merchant' }, {
        image_data_url: imageDataUrl,
        place_id: t.placeId,
        create_proposal: false
      });
      if (!visionOut.sandbox) {
        const extractedLines = [
          ...(visionOut.matched_items || []).map(x => `${x.name} - ${x.price || ''}`),
          ...(visionOut.unmatched_items || []).map(x => `${x.name}${x.price_vnd ? ` - ${x.price_vnd}` : ''}`)
        ].filter(Boolean);
        if (extractedLines.length) {
          lines = extractedLines.slice(0, 40);
          visionModelUsed = visionOut.model || 'vision-llm';
        }
      }
    }
    if (!lines.length && (image || imageDataUrl)) { lines = SANDBOX_MENU.split('\n'); sandbox = true; }
    if (!lines.length) return util.bad('Cần dán chữ trên bảng giá (raw_text) hoặc chọn ảnh thực đơn');
    const items = await parseScan(ctx, t.place, lines);
    const rec = await ms.insert({ module: M, kind: 'ocr_scan', data: { place_id: t.placeId, source: visionModelUsed ? 'vision_llm' : (sandbox ? 'image' : 'text'), image_name: image || null,
      vision_model: visionModelUsed,
      sandbox, sandbox_note: sandbox ? 'OCR ảnh chưa cấu hình Vision LLM: đây là kết quả mẫu, không phải chữ đọc từ ảnh của bạn.' : null,
      status: 'draft', created_by: ctx.userId, raw_text: lines.join('\n'),
      items: items.map(({ idx, ...i }) => ({ id: null, ...i })) } });
    const withIds = await ms.update(rec.id, cur => ({ ...cur, items: cur.items.map((i, n) => ({ ...i, id: `${rec.id}-${n + 1}` })) }));
    return { status: 201, data: scanOut(withIds) };
  }
  const pubM = sub.match(/^\/menu\/ocr\/([^/]+)\/publish$/);
  if (pubM && method === 'POST') {
    const scan = await ms.get(decodeURIComponent(pubM[1]));
    if (!scan || scan.module !== M || scan.kind !== 'ocr_scan') return util.notFound('Không tìm thấy lượt quét');
    const role = acc.places.get(scan.place_id);
    if (!role) return fail(403, 'Bạn không quản lý quán này');
    if (!PERMS[role].includes('ocr')) return fail(403, `Vai trò ${ROLE_LABEL[role]} không được xuất bản thực đơn`);
    let won = false;
    await ms.update(scan.id, cur => { if (cur.status !== 'draft') return null; won = true; return { ...cur, status: 'published', published_by: ctx.userId, published_at: new Date().toISOString() }; });
    if (!won) return fail(409, 'Lượt quét này đã được xuất bản');
    const created = [];
    for (const i of scan.items) {
      const pending = i.status !== 'ready';
      created.push(await ms.insert({ module: M, kind: 'menu_item', data: { place_id: scan.place_id, dish_id: i.dish_id, name: i.name,
        price_vnd: i.price_vnd ?? 0, available: !pending, category: 'Món chính', img_key: null, core_synced: false,
        status: pending ? 'pending_review' : 'published', source: 'ocr', ocr_item_id: i.id, ocr_confidence: i.confidence, created_by: ctx.userId } }));
    }
    return { status: 200, data: { scan_id: scan.id, published: created.filter(c => c.status === 'published').length,
      pending_review: created.filter(c => c.status === 'pending_review').length, items: created.map(c => c.id),
      note: 'Món mới vào Thực đơn Quán; chỉ lên gợi ý M3 sau khi M9 ghép món chuẩn.' } };
  }

  // M6-S07 — daily special & promotions (legacy shapes: promotions[], daily_special[]).
  // Promotions run between valid_from and valid_until (local dates, inclusive); older demo rows
  // without dates show as "Không thời hạn".
  const promoState = p => {
    const today = dayKey();
    if (p.type === 'daily_special') return p.active && p.valid_date === today ? 'running' : 'expired';
    if (p.valid_until && p.valid_until < today) return 'expired';
    if (!p.active) return 'paused';
    if (p.valid_from && p.valid_from > today) return 'scheduled';
    return 'running';
  };
  const PROMO_STATE = { running: 'Đang chạy', scheduled: 'Sắp diễn ra', paused: 'Tạm dừng', expired: 'Hết hạn' };
  const promoOut = (p, dishes) => {
    const state = promoState(p);
    return { ...p, img_key: p.img_key || dishes.get(p.dish_id)?.img_key || null, is_today: p.type === 'daily_special' ? p.valid_date === dayKey() : true,
      state, state_label: PROMO_STATE[state], valid_from: p.valid_from || null, valid_until: p.valid_until || null,
      period_label: p.valid_until ? `${p.valid_from ? fmtDate(p.valid_from) : 'Từ nay'} → ${fmtDate(p.valid_until)}` : p.type === 'daily_special' ? 'Hôm nay' : 'Không thời hạn' };
  };
  const listPromos = async placeId => {
    const dishes = await dishMap(ctx);
    return (await ms.list(M, 'promotion', { where: p => p.place_id === placeId })).map(p => promoOut(p, dishes)).reverse();
  };
  const dailyOut = list => list.filter(p => p.type === 'daily_special' && p.active && p.is_today)
    .map(p => ({ ...p, id: p.dish_id || p.id, special_id: p.id, name: p.title, special_label: p.detail || 'Món đặc biệt hôm nay' }));
  if ((sub === '/promotions' || sub === '/daily-special') && method === 'GET') {
    const t = await placeFor(ctx, acc, 'read'); if (t.error) return t.error;
    const all = await listPromos(t.placeId);
    const daily = dailyOut(all);
    return { status: 200, data: { place_id: t.placeId, place_name: t.place.name, promotions: all.filter(p => p.type !== 'daily_special'),
      daily_special: daily, specials: all.filter(p => p.type === 'daily_special'), is_demo: isDemo(all),
      message: 'Danh sách món đặc biệt hôm nay', signal_note: 'Lưu ở Cổng Quán; phần gợi ý món của app chưa dùng tín hiệu này.' } };
  }
  if ((sub === '/promotions' || sub === '/daily-special') && method === 'POST') {
    const t = await placeFor(ctx, acc, 'promo'); if (t.error) return t.error;
    const type = sub === '/daily-special' || body.type === 'daily_special' ? 'daily_special' : 'promotion';
    const items = await ms.list(M, 'menu_item', { where: i => i.place_id === t.placeId });
    let menuItem = null;
    if (body.menu_item_id) menuItem = items.find(i => i.id === body.menu_item_id) || null;
    else if (body.dish_id) menuItem = items.find(i => i.dish_id === body.dish_id && i.core_synced) || items.find(i => i.dish_id === body.dish_id) || null;
    if ((body.menu_item_id || (type === 'daily_special' && body.dish_id)) && !menuItem) return util.bad('Món không có trong thực đơn quán');
    if (type === 'daily_special' && !menuItem) return util.bad('Chọn một món trong thực đơn (menu_item_id)');
    const title = util.cleanText(body.title, 120) || (type === 'daily_special' ? menuItem.name : '');
    if (title.length < 2) return util.bad('Cần tiêu đề khuyến mãi');
    const detail = util.cleanText(body.detail ?? body.label, 200);
    const discount = body.discount_pct === undefined || body.discount_pct === '' ? 0 : Number(body.discount_pct);
    if (!Number.isFinite(discount) || discount < 0 || discount > 90) return util.bad('Giảm giá từ 0 đến 90%');
    const hm = v => (v === undefined || v === '' ? null : /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : false);
    const st = hm(body.start_time), en = hm(body.end_time);
    if (st === false || en === false) return util.bad('Giờ dạng HH:MM');
    let validFrom = null, validUntil = null;
    if (type === 'promotion') {
      const dv = dates(body.valid_from, body.valid_until);
      if (dv.error) return util.bad(dv.error);
      validFrom = dv.from; validUntil = dv.until;
    }
    if (type === 'daily_special') {
      // One special per place per day: the new one replaces today's.
      for (const p of await ms.list(M, 'promotion', { where: p => p.place_id === t.placeId && p.type === 'daily_special' && p.active }))
        await ms.update(p.id, { active: false });
    }
    const rec = await ms.insert({ module: M, kind: 'promotion', data: { place_id: t.placeId, type, menu_item_id: menuItem?.id || null,
      dish_id: menuItem?.dish_id || null, tag: util.cleanText(body.tag, 60) || null, title, detail, start_time: st, end_time: en,
      discount_pct: Math.round(discount), valid_date: type === 'daily_special' ? dayKey() : null, valid_from: validFrom, valid_until: validUntil, active: true,
      img_key: menuItem?.img_key || null, created_by: ctx.userId } });
    const out = promoOut(rec, await dishMap(ctx));
    if (sub === '/daily-special') return { status: 200, data: { tagged: true, dish_id: out.dish_id, label: out.detail || 'Món đặc biệt hôm nay', special: out } };
    return { status: 200, data: { ...out, status: 'active' } };
  }
  const promoM = sub.match(/^\/promotions\/([^/]+)$/);
  if (promoM && ['PATCH', 'PUT', 'DELETE'].includes(method)) {
    const p = await ms.get(decodeURIComponent(promoM[1]));
    if (!p || p.module !== M || p.kind !== 'promotion') return util.notFound('Không tìm thấy khuyến mãi');
    const role = acc.places.get(p.place_id);
    if (!role) return fail(403, 'Bạn không quản lý quán này');
    if (!PERMS[role].includes('promo')) return fail(403, `Vai trò ${ROLE_LABEL[role]} không được sửa khuyến mãi`);
    if (method === 'DELETE') { await ms.remove(p.id); return { status: 200, data: { deleted: true, id: p.id } }; }
    const patch = { updated_by: ctx.userId };
    if (body.valid_until !== undefined && p.type !== 'daily_special') {
      const dv = dates(p.valid_from || dayKey(), body.valid_until, { keepFrom: true });
      if (dv.error) return util.bad(dv.error);
      patch.valid_until = dv.until;
    }
    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean') return util.bad('active phải là true/false');
      if (body.active && promoState({ ...p, ...patch, active: true }) === 'expired') return fail(409, 'Khuyến mãi đã hết hạn; gia hạn ngày kết thúc trước khi bật lại');
      patch.active = body.active;
    }
    if (Object.keys(patch).length === 1) return util.bad('Không có thay đổi');
    const next = await ms.update(p.id, patch);
    return { status: 200, data: promoOut(next, await dishMap(ctx)) };
  }

  // M6-S03 — photos of the place (uploaded by the owner; wait for review before customers see them).
  const photosM = sub.match(/^\/places\/([^/]+)\/photos$/);
  if (photosM && (method === 'GET' || method === 'POST')) {
    const placeId = decodeURIComponent(photosM[1]);
    const t = await placeFor({ ...ctx, body: { place_id: placeId }, searchParams: new URLSearchParams() }, acc, method === 'GET' ? 'read' : 'photos');
    if (t.error) return t.error;
    const list = await ms.list(M, 'photo', { where: x => x.place_id === placeId });
    if (method === 'GET') return { status: 200, data: { place_id: placeId, items: list.map(photoOut), max: MAX_PHOTOS, review_note: PHOTO_NOTE } };
    if (list.length >= MAX_PHOTOS) return fail(409, `Tối đa ${MAX_PHOTOS} ảnh mỗi quán; xoá bớt ảnh cũ trước`);
    const dataUrl = typeof body.data_url === 'string' ? body.data_url : '';
    const m = dataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return util.bad('Ảnh phải là JPEG/PNG/WebP');
    if (dataUrl.length > MAX_PHOTO_CHARS) return fail(413, 'Ảnh quá lớn (tối đa ~500 KB sau khi thu nhỏ)');
    if (body.rights_confirmed !== true) return util.bad('Cần xác nhận ảnh do quán chụp hoặc có quyền sử dụng');
    const rec = await ms.insert({ module: M, kind: 'photo', data: { place_id: placeId, data_url: dataUrl, mime: 'image/' + m[1],
      caption: util.cleanText(body.caption, 120), status: 'pending_review', rights_confirmed: true, uploaded_by: ctx.userId } });
    return { status: 201, data: { ...photoOut(rec), review_note: PHOTO_NOTE } };
  }
  const photoOne = sub.match(/^\/photos\/([^/]+)$/);
  if (photoOne && method === 'DELETE') {
    const ph = await ms.get(decodeURIComponent(photoOne[1]));
    if (!ph || ph.module !== M || ph.kind !== 'photo') return util.notFound('Không tìm thấy ảnh');
    const role = acc.places.get(ph.place_id);
    if (!role) return fail(403, 'Bạn không quản lý quán này');
    if (!PERMS[role].includes('photos')) return fail(403, `Vai trò ${ROLE_LABEL[role]} không được xoá ảnh`);
    await ms.remove(ph.id);
    return { status: 200, data: { deleted: true, id: ph.id } };
  }

  // M6-S02 overview — table bookings of the place (M13 records): confirm or reject (the table is released).
  if (sub === '/bookings' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'booking'); if (t.error) return t.error;
    const when = ['upcoming', 'past', 'all'].includes(ctx.searchParams.get('when')) ? ctx.searchParams.get('when') : 'upcoming';
    const now = Date.now();
    const all = (await ms.list('M13', 'booking', { where: b => b.place_id === t.placeId })).map(b => bookingOut(b, now));
    const pick = all.filter(b => when === 'all' || (when === 'upcoming' ? b.is_upcoming : !b.is_upcoming))
      .sort((a, b) => (when === 'upcoming' ? 1 : -1) * (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 100);
    // Guest CRM: compute past completed/checked-in visits & prior no-shows per customer key
    const crmMap = new Map();
    for (const b of all) {
      const key = b.source === 'walk_in' ? (b.guest_phone || b.guest_name || '') : (b.owner_id || '');
      if (!key) continue;
      const st = crmMap.get(key) || { past_visits: 0, past_no_shows: 0 };
      if (b.status === 'completed' || b.status === 'checked_in') st.past_visits += 1;
      if (b.status === 'no_show') st.past_no_shows += 1;
      crmMap.set(key, st);
    }
    for (const b of pick) {
      const key = b.source === 'walk_in' ? (b.guest_phone || b.guest_name || '') : (b.owner_id || '');
      const crm = crmMap.get(key) || { past_visits: 0, past_no_shows: 0 };
      const baseCust = b.source === 'walk_in'
        ? { name: b.guest_name || 'Khách vãng lai / gọi điện', phone_masked: b.guest_phone || '' }
        : await customerOf(ctx, b.owner_id);
      b.customer = { ...baseCust, ...crm };
      delete b.owner_id;
    }
    const up = all.filter(b => b.is_upcoming);
    const cfg = await ms.get(`M13-CFG-${t.placeId}`);
    const todayStr = dayKey();
    const tablesCap = cfg?.tables_per_slot ?? 5;
    const todaySlotMap = new Map();
    for (const b of all) {
      if (b.date === todayStr && ['confirmed_instant', 'checked_in'].includes(b.status)) {
        todaySlotMap.set(b.time, (todaySlotMap.get(b.time) || 0) + 1);
      }
    }
    // Dynamic slots_summary respecting opening hours (adds morning slots for breakfast shops + M13 WINDOWS)
    const openH = Number.isFinite(Number(t.place.open_hour)) ? Number(t.place.open_hour) : 10;
    const closeH = Number.isFinite(Number(t.place.close_hour)) ? Number(t.place.close_hour) : 22;
    const slotSet = new Set();
    const windows = openH <= 9 ? [['07:00', '09:30'], ...BOOKING_WINDOWS] : BOOKING_WINDOWS;
    for (const [a, b] of windows) {
      const sMin = Number(a.slice(0, 2)) * 60 + Number(a.slice(3));
      const eMin = Number(b.slice(0, 2)) * 60 + Number(b.slice(3));
      for (let m = sMin; m <= eMin; m += 30) {
        if (m < openH * 60 || m + 30 > closeH * 60) continue;
        slotSet.add(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
      }
    }
    const slotList = slotSet.size > 0 ? [...slotSet] : ['11:00', '11:30', '12:00', '12:30', '18:00', '18:30', '19:00', '19:30', '20:00'];
    const slotsSummary = slotList.map(tm => ({
      time: tm,
      used: todaySlotMap.get(tm) || 0,
      capacity: tablesCap
    }));
    return { status: 200, data: { place_id: t.placeId, place_name: t.place.name, role: t.role, when, items: pick, total: pick.length,
      today: todayStr,
      slots_summary: slotsSummary,
      counts: {
        upcoming: up.length,
        waiting: up.filter(b => b.place_status === 'pending').length,
        confirmed: up.filter(b => b.place_status === 'confirmed' && b.status === 'confirmed_instant').length,
        checked_in: all.filter(b => b.status === 'checked_in').length,
        completed: all.filter(b => b.status === 'completed').length,
        no_show: all.filter(b => b.status === 'no_show').length,
        rejected: all.filter(b => b.status === 'rejected_by_place').length
      },
      bookable: !!cfg,
      booking_config: cfg
        ? { enabled: true, tables_per_slot: cfg.tables_per_slot ?? 5, max_party: cfg.max_party ?? 10, lead_minutes: cfg.lead_minutes ?? 30, auto_confirm: !!cfg.auto_confirm, blackout_dates: Array.isArray(cfg.blackout_dates) ? cfg.blackout_dates : [] }
        : { enabled: false, tables_per_slot: 5, max_party: 10, lead_minutes: 30, auto_confirm: false, blackout_dates: [] },
      notify_note: 'Khách thấy trạng thái trong mục Đặt bàn của ứng dụng; chưa gửi Zalo/SMS (sandbox).' } };
  }

  // Walk-In / Phone Booking Entry (ownerId: null so deleting staff account never wipes restaurant walk-ins!)
  if (sub === '/bookings/walk-in' && method === 'POST') {
    const t = await placeFor(ctx, acc, 'booking'); if (t.error) return t.error;
    const guestName = util.cleanText(body.guest_name || '', 80);
    if (guestName.length < 2) return util.bad('Cần nhập tên khách (≥2 ký tự)');
    const guestPhone = util.cleanText(body.guest_phone || '', 24);
    const partySize = Math.min(50, Math.max(1, Math.round(Number(body.party_size) || 2)));
    const date = isDay(body.date) ? body.date : dayKey();
    const time = typeof body.time === 'string' && /^([01]\d|2[0-3]):[03]0$/.test(body.time) ? body.time : '12:00';
    const tableLabel = util.cleanText(body.table_label || '', 32);
    const note = util.cleanText(body.note || '', 200);
    const cfg = await ms.get(`M13-CFG-${t.placeId}`);
    const cap = cfg?.tables_per_slot ?? 10;
    const code = 'WK-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const reserved = await reserveBookingSlot(ms, t.placeId, date, time, cap, code, 'walk_in');
    if (!reserved) return fail(409, `Khung giờ ${time} ngày ${date} đã hết sức chứa (${cap} bàn)`);
    const rec = await ms.insert({
      module: 'M13', kind: 'booking', ownerId: null, id: code, isDemo: false,
      data: {
        code, place_id: t.placeId, place_name: t.place.name, place_address: t.place.address, place_phone: t.place.phone || null,
        date, time, party_size: partySize, has_baby_chair: body.has_baby_chair === true, ac_room: body.ac_room === true,
        note, source: 'walk_in', guest_name: guestName, guest_phone: guestPhone, table_label: tableLabel || null,
        status: body.check_in_now ? 'checked_in' : 'confirmed_instant',
        place_status: body.check_in_now ? 'checked_in' : 'confirmed',
        ...(body.check_in_now ? { checked_in_at: new Date().toISOString(), checked_in_by: ctx.userId } : {}),
        booked_by: ctx.userId
      }
    });
    await logActivity(ctx, t.placeId, 'booking_action', `Ghi sổ khách gọi điện/Walk-in: ${guestName} (${partySize} khách · ${date} ${time})`);
    return { status: 201, data: { ...bookingOut(rec), customer: { name: guestName, phone_masked: guestPhone, past_visits: 0, past_no_shows: 0 } } };
  }
  const bkM = sub.match(/^\/bookings\/([^/]+)\/(confirm|reject|check_in|complete|no_show)$/);
  if (bkM && method === 'POST') {
    const bk = await ms.get(decodeURIComponent(bkM[1]));
    if (!bk || bk.module !== 'M13' || bk.kind !== 'booking') return util.notFound('Không tìm thấy lượt đặt bàn');
    const role = acc.places.get(bk.place_id);
    if (!role) return fail(403, 'Bạn không quản lý quán này');
    if (!PERMS[role].includes('booking')) return fail(403, `Vai trò ${ROLE_LABEL[role]} không xử lý đặt bàn`);
    const act = bkM[2];
    const at = new Date().toISOString();
    if (act === 'check_in') {
      if (bk.status !== 'confirmed_instant') return fail(409, 'Chỉ nhận khách cho lượt đặt đang giữ chỗ');
      const tableLabel = body.table_label !== undefined ? util.cleanText(body.table_label, 32) : bk.table_label || null;
      const next = await ms.update(bk.id, cur => ({ ...cur, status: 'checked_in', place_status: 'checked_in', table_label: tableLabel, checked_in_at: at, checked_in_by: ctx.userId }));
      return { status: 200, data: bookingOut(next) };
    }
    if (act === 'complete') {
      if (!['confirmed_instant', 'checked_in'].includes(bk.status)) return fail(409, 'Không thể hoàn tất lượt đặt này');
      const next = await ms.update(bk.id, cur => ({ ...cur, status: 'completed', place_status: 'completed', completed_at: at, completed_by: ctx.userId }));
      return { status: 200, data: bookingOut(next) };
    }
    if (act === 'no_show') {
      if (bk.status !== 'confirmed_instant') return fail(409, 'Chỉ đánh dấu khách không đến cho lượt đặt đang giữ chỗ');
      const next = await ms.update(bk.id, cur => ({ ...cur, status: 'no_show', place_status: 'no_show', place_reason: util.cleanText(body.reason || 'Khách không đến đúng giờ', 200), place_answered_at: at, place_answered_by: ctx.userId }));
      await releaseBookingSlot(ms, bk);
      return { status: 200, data: { ...bookingOut(next), table_released: true } };
    }
    if (bk.status !== 'confirmed_instant') return fail(409, bk.status === 'rejected_by_place' ? 'Lượt đặt đã bị từ chối' : 'Khách đã huỷ lượt đặt này');
    if (!bookingOut(bk).is_upcoming) return fail(409, 'Giờ hẹn đã qua');
    if (act === 'confirm') {
      if (bk.place_status === 'confirmed') return fail(409, 'Lượt đặt đã được xác nhận');
      const next = await ms.update(bk.id, cur => (cur.status !== 'confirmed_instant' ? null : { ...cur, place_status: 'confirmed', place_answered_at: at, place_answered_by: ctx.userId }));
      if (next.status !== 'confirmed_instant') return fail(409, 'Khách đã huỷ lượt đặt này');
      return { status: 200, data: bookingOut(next) };
    }
    const reason = util.cleanText(body.reason, 200);
    if (reason.length < 3) return util.bad('Cần ghi lý do từ chối cho khách (ít nhất 3 ký tự)');
    let won = false;
    const next = await ms.update(bk.id, cur => { if (cur.status !== 'confirmed_instant') return null; won = true;
      return { ...cur, status: 'rejected_by_place', place_status: 'rejected', place_reason: reason, place_answered_at: at, place_answered_by: ctx.userId }; });
    if (!won) return fail(409, 'Khách đã huỷ lượt đặt này');
    await releaseBookingSlot(ms, bk);
    return { status: 200, data: { ...bookingOut(next), table_released: true } };
  }

  // Self-serve Booking Config per place (owner/manager) — now supports auto_confirm & blackout_dates
  if (sub === '/booking-config' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'read'); if (t.error) return t.error;
    const cfg = await ms.get(`M13-CFG-${t.placeId}`);
    return { status: 200, data: { place_id: t.placeId, place_name: t.place.name, can_edit: PERMS[t.role].includes('profile'), enabled: !!cfg,
      tables_per_slot: cfg?.tables_per_slot ?? 5, max_party: cfg?.max_party ?? 10, lead_minutes: cfg?.lead_minutes ?? 30,
      auto_confirm: !!cfg?.auto_confirm, blackout_dates: Array.isArray(cfg?.blackout_dates) ? cfg.blackout_dates : [] } };
  }
  if (sub === '/booking-config' && (method === 'PUT' || method === 'POST')) {
    const t = await placeFor(ctx, acc, 'profile'); if (t.error) return t.error;
    const cfgId = `M13-CFG-${t.placeId}`;
    const existing = await ms.get(cfgId);
    if (body.enabled === false) {
      if (existing) await ms.remove(cfgId);
      return { status: 200, data: { place_id: t.placeId, enabled: false, tables_per_slot: 5, max_party: 10, lead_minutes: 30, auto_confirm: false, blackout_dates: [] } };
    }
    const tablesPerSlot = Math.min(50, Math.max(1, Math.round(Number(body.tables_per_slot) || 5)));
    const maxParty = Math.min(50, Math.max(1, Math.round(Number(body.max_party) || 10)));
    const leadMinutes = Math.min(240, Math.max(0, Math.round(Number(body.lead_minutes) || 30)));
    const autoConfirm = body.auto_confirm === true;
    const blackoutDates = Array.isArray(body.blackout_dates)
      ? [...new Set(body.blackout_dates.map(String).filter(isDay))].sort().slice(0, 60)
      : (Array.isArray(existing?.blackout_dates) ? existing.blackout_dates : []);
    const data = { place_id: t.placeId, tables_per_slot: tablesPerSlot, max_party: maxParty, lead_minutes: leadMinutes, auto_confirm: autoConfirm, blackout_dates: blackoutDates, updated_by: ctx.userId };
    if (existing) await ms.update(cfgId, data);
    else await ms.insert({ module: 'M13', kind: 'config', id: cfgId, ownerId: ctx.userId, isDemo: false, data });
    await logActivity(ctx, t.placeId, 'booking_action', `Lưu cấu hình đặt bàn (${tablesPerSlot} bàn/khung · ${autoConfirm ? 'Tự động duyệt' : 'Duyệt tay'} · ${blackoutDates.length} ngày chặn)`);
    return { status: 200, data: { place_id: t.placeId, enabled: true, tables_per_slot: tablesPerSlot, max_party: maxParty, lead_minutes: leadMinutes, auto_confirm: autoConfirm, blackout_dates: blackoutDates } };
  }

  // Real-time Shift Handover Summary (Báo cáo Chốt ca Quán)
  if (sub === '/shift-summary' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'read'); if (t.error) return t.error;
    const todayStr = dayKey();
    const [bks, allV, wallets, menuItems, reviews, prof] = await Promise.all([
      ms.list('M13', 'booking', { where: b => b.place_id === t.placeId && b.date === todayStr }),
      ms.list('M13', 'voucher'),
      ms.list('M13', 'wallet'),
      ms.list(M, 'menu_item', { where: i => i.place_id === t.placeId }),
      ms.list('M12', 'review', { where: r => r.place_id === t.placeId }),
      profileOf(ctx, t.placeId)
    ]);
    const vMap = new Map(allV.map(v => [v.id, v]));
    const todayVouchers = wallets.filter(w =>
      w.status === 'used' && w.used_at && dayKey(w.used_at) === todayStr &&
      (w.place_id === t.placeId || (vMap.get(w.voucher_id)?.place_ids || []).includes(t.placeId))
    );
    const outItems = menuItems.filter(i => i.available === false && i.status !== 'pending_review');
    return {
      status: 200,
      data: {
        place_id: t.placeId,
        place_name: t.place.name,
        today: todayStr,
        generated_at: new Date().toISOString(),
        bookings: {
          total_today: bks.length,
          guests_today: bks.filter(b => !['cancelled', 'rejected_by_place', 'no_show'].includes(b.status)).reduce((s, b) => s + (Number(b.party_size) || 0), 0),
          pending: bks.filter(b => b.status === 'confirmed_instant' && (b.place_status || 'pending') === 'pending').length,
          confirmed: bks.filter(b => b.status === 'confirmed_instant' && b.place_status === 'confirmed').length,
          checked_in: bks.filter(b => b.status === 'checked_in').length,
          completed: bks.filter(b => b.status === 'completed').length,
          no_show: bks.filter(b => b.status === 'no_show').length
        },
        vouchers: {
          redeemed_today: todayVouchers.length,
          discount_today_vnd: todayVouchers.reduce((s, w) => s + (Number(w.discount_vnd) || 0), 0),
          bill_today_vnd: todayVouchers.reduce((s, w) => s + (Number(w.bill_vnd) || 0), 0)
        },
        menu: {
          total: menuItems.length,
          out_of_stock_count: outItems.length,
          out_of_stock_names: outItems.map(i => i.name)
        },
        reviews: {
          total: reviews.length,
          unanswered: reviews.filter(r => !r.reply).length
        },
        status: {
          is_open: t.place.is_open_override !== false,
          crowd_level: prof?.crowd_level || 'normal',
          prep_wait_minutes: Number(prof?.prep_wait_minutes) || 12
        }
      }
    };
  }

  // Merchant Activity Log & Operational Alerts (who toggled 86, prices, busy mode, bookings + admin reviews)
  if (sub === '/activity' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'read'); if (t.error) return t.error;
    const [acts, photos] = await Promise.all([
      ms.list(M, 'activity', { where: a => a.place_id === t.placeId }),
      ms.list(M, 'photo', { where: ph => ph.place_id === t.placeId && ph.status !== 'pending_review' })
    ]);
    const items = [
      ...acts.map(a => ({ id: a.id, kind: a.kind || 'ops', summary: a.summary, actor: a.actor || 'Quán', at: a.at || a.created_at })),
      ...photos.map(ph => ({
        id: `PH-${ph.id}`,
        kind: ph.status === 'approved' ? 'admin_approved' : 'admin_rejected',
        summary: ph.status === 'approved' ? `Ảnh quán "${ph.caption || ph.id}" đã được duyệt hiển thị` : `Ảnh quán "${ph.caption || ph.id}" bị từ chối: ${ph.reject_reason || 'Không đạt chuẩn'}`,
        actor: 'Đội kiểm duyệt',
        at: ph.reviewed_at || ph.updated_at || ph.created_at
      }))
    ].sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))).slice(0, 60);
    return { status: 200, data: { place_id: t.placeId, total: items.length, items } };
  }

  // General Partner Support & Dispute Tickets (SYS/ticket — merchant <-> Admin)
  if (sub === '/tickets' && method === 'GET') {
    const mine = (await ms.list('SYS', 'ticket', { ownerId: ctx.userId }))
      .map(t => ({
        id: t.id, subject: t.subject, detail: t.detail, category: t.category || 'merchant_support',
        priority: t.priority || 'medium', status: t.status || 'open', resolution_note: t.resolution_note || null,
        created_at: t.created_at, updated_at: t.updated_at
      }))
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    return { status: 200, data: { total: mine.length, items: mine } };
  }
  if (sub === '/tickets' && method === 'POST') {
    const subject = util.cleanText(body.subject || '', 140);
    const detail = util.cleanText(body.detail || '', 1000);
    if (subject.length < 4 || detail.length < 8) return util.bad('Cần nhập tiêu đề (≥4 ký tự) và nội dung chi tiết (≥8 ký tự)');
    const priority = ['low', 'medium', 'high'].includes(body.priority) ? body.priority : 'medium';
    const placeId = util.cleanText(body.place_id || '', 40) || null;
    const tId = `TKT-M-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    const rec = await ms.insert({
      module: 'SYS', kind: 'ticket', id: tId, ownerId: ctx.userId, isDemo: false,
      data: {
        subject, detail, category: 'merchant_support', priority, status: 'open',
        target_ref: placeId, created_by: ctx.userId, created_at: now, updated_at: now
      }
    });
    return { status: 201, data: { id: rec.id, subject, detail, priority, status: 'open', created_at: now } };
  }

  // Self-serve Merchant M13 O2O Vouchers (owner/manager can publish real QR vouchers for their place)
  if (sub === '/vouchers' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'read'); if (t.error) return t.error;
    const [allV, wallets] = await Promise.all([ms.list('M13', 'voucher'), ms.list('M13', 'wallet')]);
    const mine = allV.filter(v => (v.place_ids || []).includes(t.placeId));
    const stat = new Map();
    for (const w of wallets) {
      const c = stat.get(w.voucher_id) || { saved_count: 0, redeemed_count: 0, total_discount_vnd: 0 };
      c.saved_count += 1;
      if (w.status === 'used') { c.redeemed_count += 1; c.total_discount_vnd += Number(w.discount_vnd) || 0; }
      stat.set(w.voucher_id, c);
    }
    const items = mine.map(v => ({ ...v, ...(stat.get(v.id) || { saved_count: 0, redeemed_count: 0, total_discount_vnd: 0 }) }))
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    return { status: 200, data: { place_id: t.placeId, place_name: t.place.name, can_manage: PERMS[t.role].includes('promo'), total: items.length, items } };
  }
  if (sub === '/vouchers' && method === 'POST') {
    const t = await placeFor(ctx, acc, 'promo'); if (t.error) return t.error;
    const code = util.cleanText(body.code || '', 32).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 3) return util.bad('Mã voucher tối thiểu 3 ký tự (chữ hoa/số)');
    const title = util.cleanText(body.title || '', 140);
    if (title.length < 4) return util.bad('Tiêu đề ưu đãi tối thiểu 4 ký tự');
    const allV = await ms.list('M13', 'voucher');
    if (allV.some(v => String(v.code || '').toUpperCase() === code)) return fail(409, `Mã "${code}" đã tồn tại trên hệ thống`);
    const discountType = ['amount', 'percent', 'gift'].includes(body.discount_type) ? body.discount_type : 'amount';
    const discountVnd = discountType === 'amount' ? Math.max(0, Math.round(Number(body.discount_vnd) || 15000)) : 0;
    const percent = discountType === 'percent' ? Math.min(80, Math.max(1, Math.round(Number(body.percent) || 10))) : undefined;
    const maxDiscount = discountType === 'percent' ? Math.max(0, Math.round(Number(body.max_discount_vnd) || 40000)) : undefined;
    const minBill = Math.max(0, Math.round(Number(body.min_bill_vnd) || 80000));
    const maxRedemptions = body.max_redemptions !== undefined && Number(body.max_redemptions) > 0 ? Math.min(100000, Math.round(Number(body.max_redemptions))) : null;
    const daysValid = Math.min(365, Math.max(1, Math.round(Number(body.days_valid) || 30)));
    const expiresAt = body.expires_at && Number.isFinite(Date.parse(body.expires_at)) ? body.expires_at : new Date(Date.now() + daysValid * 86400000).toISOString();
    const id = `VC-M-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const created = await ms.insert({
      module: 'M13', kind: 'voucher', id, ownerId: ctx.userId, isDemo: false,
      data: {
        code, title, description: util.cleanText(body.description || `Ưu đãi riêng tại ${t.place.name}`, 300),
        place_ids: [t.placeId], discount_type: discountType, discount_vnd: discountVnd,
        ...(percent != null ? { percent } : {}), ...(maxDiscount != null ? { max_discount_vnd: maxDiscount } : {}),
        ...(discountType === 'gift' ? { gift: util.cleanText(body.gift || 'Quà tặng kèm', 80) } : {}),
        ...(maxRedemptions != null ? { max_redemptions: maxRedemptions } : {}),
        min_bill_vnd: minBill, expires_at: expiresAt, active: true, created_by_merchant: true
      }
    });
    return { status: 201, data: { ...created, saved_count: 0, redeemed_count: 0, total_discount_vnd: 0 } };
  }
  // Voucher Shift Closing Redemption Ledger
  if (sub === '/vouchers/redemptions' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'booking'); if (t.error) return t.error;
    const [allV, wallets] = await Promise.all([ms.list('M13', 'voucher'), ms.list('M13', 'wallet')]);
    const vMap = new Map(allV.map(v => [v.id, v]));
    const todayStr = dayKey();
    const used = wallets
      .filter(w => w.status === 'used' && (w.place_id === t.placeId || (vMap.get(w.voucher_id)?.place_ids || []).includes(t.placeId)))
      .map(w => {
        const v = vMap.get(w.voucher_id);
        return {
          wallet_id: w.id,
          voucher_id: w.voucher_id,
          code: v?.code || w.voucher_id,
          title: v?.title || 'Ưu đãi quán',
          bill_vnd: Number(w.bill_vnd) || 0,
          discount_vnd: Number(w.discount_vnd) || 0,
          redeemed_by: w.redeemed_by || w.redeemed_by_staff || 'Khách tự dùng',
          used_at: w.used_at || w.updated_at || null
        };
      })
      .sort((a, b) => String(b.used_at || '').localeCompare(String(a.used_at || '')));
    const todayItems = used.filter(x => x.used_at && dayKey(x.used_at) === todayStr);
    return {
      status: 200,
      data: {
        place_id: t.placeId,
        today: todayStr,
        today_count: todayItems.length,
        today_discount_vnd: todayItems.reduce((s, x) => s + x.discount_vnd, 0),
        total_count: used.length,
        total_discount_vnd: used.reduce((s, x) => s + x.discount_vnd, 0),
        items: used.slice(0, 60)
      }
    };
  }
  const vcOne = sub.match(/^\/vouchers\/([^/]+)$/);
  if (vcOne && ['PATCH', 'DELETE'].includes(method)) {
    const v = await ms.get(decodeURIComponent(vcOne[1]));
    if (!v || v.module !== 'M13' || v.kind !== 'voucher') return util.notFound('Không tìm thấy voucher');
    const shared = (v.place_ids || []).filter(p => PERMS[acc.places.get(p)]?.includes('promo'));
    if (!shared.length || (v.place_ids || []).length > 1) return fail(403, 'Chỉ chỉnh sửa được voucher riêng của quán bạn');
    if (method === 'DELETE') { await ms.remove(v.id); return { status: 200, data: { deleted: true, id: v.id } }; }
    const patch = {};
    if (typeof body.active === 'boolean') patch.active = body.active;
    if (body.title !== undefined) patch.title = util.cleanText(body.title, 140) || v.title;
    const next = await ms.update(v.id, patch);
    return { status: 200, data: next };
  }

  // M6-S02 overview — reviews of the place (M12 GPS-verified reviews): read, reply, remove the reply.
  if (sub === '/reviews' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'read'); if (t.error) return t.error;
    const rows = (await ms.list('M12', 'review', { where: r => r.place_id === t.placeId }))
      .sort((a, b) => String(b.visited_at || b.created_at).localeCompare(String(a.visited_at || a.created_at)));
    const items = rows.map(reviewOut);
    const histogram = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const r of items) {
      const k = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 5)));
      histogram[k] = (histogram[k] || 0) + 1;
    }
    const answered = items.filter(r => !!r.reply).length;
    return { status: 200, data: { place_id: t.placeId, place_name: t.place.name, can_reply: PERMS[t.role].includes('reviews'), items, total: items.length,
      unanswered: items.length - answered,
      response_rate_pct: items.length ? Math.round((answered / items.length) * 100) : 100,
      histogram,
      avg_rating: items.length ? Math.round(items.reduce((a, r) => a + r.rating, 0) / items.length * 10) / 10 : null } };
  }
  const rvRepM = sub.match(/^\/reviews\/([^/]+)\/report$/);
  if (rvRepM && method === 'POST') {
    const rv = await ms.get(decodeURIComponent(rvRepM[1]));
    if (!rv || rv.module !== 'M12' || rv.kind !== 'review') return util.notFound('Không tìm thấy đánh giá');
    const role = acc.places.get(rv.place_id);
    if (!role || !PERMS[role].includes('reviews')) return fail(403, 'Chỉ chủ quán / quản lý mới báo cáo được đánh giá');
    const reason = util.cleanText(body.reason || 'Nội dung đánh giá không phù hợp / nghi spam', 300);
    const tId = `TKT-RV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    await ms.insert({
      module: 'SYS', kind: 'ticket', id: tId, ownerId: ctx.userId, isDemo: false,
      data: {
        subject: `Báo cáo đánh giá vi phạm (${rv.id})`,
        detail: `Quán ${rv.place_id} báo cáo đánh giá ${rv.rating}★: "${util.cleanText(rv.text || '', 200)}". Lý do: ${reason}`,
        category: 'merchant_support',
        priority: 'medium',
        status: 'open',
        target_ref: rv.id,
        created_by: ctx.userId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }
    });
    return { status: 201, data: { reported: true, ticket_id: tId, review_id: rv.id } };
  }
  const rvM = sub.match(/^\/reviews\/([^/]+)\/reply$/);
  if (rvM && ['POST', 'PUT', 'DELETE'].includes(method)) {
    const rv = await ms.get(decodeURIComponent(rvM[1]));
    if (!rv || rv.module !== 'M12' || rv.kind !== 'review') return util.notFound('Không tìm thấy đánh giá');
    const role = acc.places.get(rv.place_id);
    if (!role) return fail(403, 'Bạn không quản lý quán này');
    if (!PERMS[role].includes('reviews')) return fail(403, `Vai trò ${ROLE_LABEL[role]} không được trả lời đánh giá`);
    if (method === 'DELETE') {
      const next = await ms.update(rv.id, cur => { const { reply, ...rest } = cur; return rest; });
      return { status: 200, data: reviewOut(next) };
    }
    const text = util.cleanText(body.text, 500);
    if (text.length < 3) return util.bad('Phản hồi cần ít nhất 3 ký tự');
    const next = await ms.update(rv.id, cur => ({ ...cur, reply: { text, at: new Date().toISOString(), by: ctx.userId, place_id: rv.place_id } }));
    if (rv.owner_id && rv.owner_id !== ctx.userId) {
      await pushUserNotification(ctx.repo, rv.owner_id, {
        slot: 'community',
        title: `🏪 ${rv.place_name || 'Chủ quán'} vừa phản hồi đánh giá của bạn`,
        body: `"${text.slice(0, 140)}"`,
        link: '/community?tab=reviews',
        meta: { type: 'merchant_review_reply', review_id: rv.id, place_id: rv.place_id }
      });
    }
    return { status: 200, data: reviewOut(next) };
  }

  // M6-S08 — real place statistics (no demo): views, shown in suggestions, saves, bookings, redirects.
  if (sub === '/stats' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'stats'); if (t.error) return t.error;
    const n = ctx.searchParams.get('days') === '30' ? 30 : 7;
    const series = await placeStatSeries(ms, t.placeId, n);
    const from = series[0].date;
    const bks = await ms.list('M13', 'booking', { where: b => b.place_id === t.placeId && dayKey(b.created_at) >= from });
    const red = await realRedirects(ctx, [t.placeId], Date.parse(from + 'T00:00:00+07:00'));
    const daily = series.map(r => ({ ...r, label: weekdayOf(r.date), bookings: bks.filter(b => dayKey(b.created_at) === r.date).length }));
    const totals = { views: 0, impressions: 0, saves: 0, bookings: bks.length, directions: 0, orders: 0, calls: 0 };
    for (const r of series) { totals.views += r.views; totals.impressions += r.impressions; totals.saves += r.saves; }
    for (const o of red) { const a = actionOf(o); totals[a === 'direction' ? 'directions' : a === 'call' ? 'calls' : 'orders'] += 1; }
    const empty = Object.values(totals).every(v => v === 0);
    return { status: 200, data: { place_id: t.placeId, place_name: t.place.name, days: n, from, totals, daily, empty,
      bookings_by_status: {
        kept: bks.filter(b => b.status === 'confirmed_instant').length,
        checked_in: bks.filter(b => b.status === 'checked_in').length,
        completed: bks.filter(b => b.status === 'completed').length,
        no_show: bks.filter(b => b.status === 'no_show').length,
        cancelled: bks.filter(b => b.status === 'cancelled').length,
        rejected: bks.filter(b => b.status === 'rejected_by_place').length
      },
      message: empty ? `Chưa có lượt xem, lượt gợi ý, lượt lưu hay đặt bàn nào trong ${n} ngày qua.` : null,
      definitions: { views: 'Lượt mở trang quán trong ứng dụng', impressions: 'Số lần quán là nơi gần nhất của món được gợi ý (Hôm nay, vòng quay, Măm)',
        saves: 'Lượt bấm ❤ Lưu món kèm quán này', bookings: 'Lượt đặt bàn mới (M13)', directions: 'Bấm Chỉ đường', orders: 'Bấm đặt món qua đối tác', calls: 'Bấm gọi quán' },
      since_note: 'Đếm lượt xem / gợi ý / lưu bắt đầu từ bản cập nhật 02/12/2026; trước đó không có số liệu.', is_demo: false } };
  }

  // M6-S09 — staff & roles.
  if (sub === '/staff' && method === 'GET') {
    const t = await placeFor(ctx, acc, 'read'); if (t.error) return t.error;
    const staff = (await ms.list(M, 'membership', { where: m => (m.place_ids || []).includes(t.placeId) }))
      .sort((a, b) => RANK[b.role] - RANK[a.role]).map(staffOut);
    return { status: 200, data: { place_id: t.placeId, place_name: t.place.name, my_role: t.role, can_manage: PERMS[t.role].includes('staff'), staff, is_demo: isDemo(staff) } };
  }
  if (sub === '/staff' && method === 'POST') {
    const t = await placeFor(ctx, acc, 'staff'); if (t.error) return t.error;
    const name = util.cleanText(body.name, 80);
    const phone = normalizePhone(String(body.phone || ''));
    const role = body.role === 'manager' ? 'manager' : body.role === 'staff' ? 'staff' : null;
    if (name.length < 2) return util.bad('Cần họ tên nhân viên');
    if (!phone) return util.bad('Số điện thoại không hợp lệ');
    if (!role) return util.bad('Vai trò chỉ có thể là manager hoặc staff');
    const ownedPlaces = [...acc.places.entries()].filter(([, r]) => PERMS[r].includes('staff')).map(([pid]) => pid);
    const reqPlaceIds = Array.isArray(body.place_ids) ? [...new Set(body.place_ids.map(String).filter(pid => ownedPlaces.includes(pid)))] : [];
    const targetPlaces = reqPlaceIds.length ? reqPlaceIds : [t.placeId];
    const exists = await ms.list(M, 'membership', { where: m => m.phone === phone && (m.place_ids || []).some(pid => targetPlaces.includes(pid)) });
    if (exists.length) return fail(409, 'Số điện thoại này đã có trong danh sách nhân viên quán');
    const rec = await ms.insert({ module: M, kind: 'membership', data: { phone, name, title: util.cleanText(body.title, 60) || (role === 'manager' ? 'Quản lý' : 'Nhân viên'),
      role, place_ids: targetPlaces, user_id: null, invited_by: ctx.userId } });
    await logActivity(ctx, t.placeId, 'staff_update', `Mời ${ROLE_LABEL[role]} "${name}" (${targetPlaces.length} cơ sở)`);
    return { status: 201, data: { ...staffOut(rec), invite: { sent: false, sandbox: true,
      note: 'Chưa gửi SMS mời (sandbox). Nhân viên đăng nhập bằng số này khi số đã được cấp quyền chủ quán.' } } };
  }
  const staffM = sub.match(/^\/staff\/([^/]+)$/);
  if (staffM && ['PATCH', 'PUT', 'DELETE'].includes(method)) {
    const m = await ms.get(decodeURIComponent(staffM[1]));
    if (!m || m.module !== M || m.kind !== 'membership') return util.notFound('Không tìm thấy nhân viên');
    const shared = (m.place_ids || []).filter(p => PERMS[acc.places.get(p)]?.includes('staff'));
    if (!shared.length) return fail(403, 'Chỉ chủ quán được quản lý nhân viên');
    if (m.role === 'owner') return fail(409, 'Không đổi hoặc xoá quyền chủ quán tại đây');
    if (method === 'DELETE') { await ms.remove(m.id); return { status: 200, data: { deleted: true, id: m.id } }; }
    const role = body.role !== undefined ? (body.role === 'manager' ? 'manager' : body.role === 'staff' ? 'staff' : null) : m.role;
    if (!role) return util.bad('Vai trò chỉ có thể là manager hoặc staff');
    const title = body.title !== undefined ? util.cleanText(body.title, 60) : m.title;
    const ownedPlaces = [...acc.places.entries()].filter(([, r]) => PERMS[r].includes('staff')).map(([pid]) => pid);
    const nextPlaceIds = Array.isArray(body.place_ids)
      ? [...new Set(body.place_ids.map(String).filter(pid => ownedPlaces.includes(pid)))]
      : null;
    if (nextPlaceIds && !nextPlaceIds.length) return util.bad('Nhân sự cần được phân công ít nhất 1 cơ sở');
    const next = await ms.update(m.id, { role, ...(title !== undefined ? { title } : {}), ...(nextPlaceIds ? { place_ids: nextPlaceIds } : {}), updated_by: ctx.userId });
    return { status: 200, data: staffOut(next) };
  }
  return null;
}

// PDPD account deletion: claims go with owner_id (personalKinds); memberships are keyed by
// user_id / phone, so remove the ones bound to this user and the unlinked invites for their phone.
async function onDeleteUser({ ms }, userId, user = {}) {
  const phone = normalizePhone(user.phone || '') || null;
  const mine = await ms.list(M, 'membership', { where: m => m.user_id === userId || (!m.user_id && phone && m.phone === phone) });
  for (const m of mine) await ms.remove(m.id);
}

export default { id: M, personalKinds: ['claim'], seed, route, onDeleteUser };
