// =============================================================================
// ADMIN OPS CONSOLE (Đợt 12) — Enterprise cross-module administration APIs
// Mounted inside handleAdminConsole() under RBAC (adminPolicy.js) & atomic audit.
// Zero fabricated data; respects hard Lá Guard, Vietnamese copy, & sandbox labels.
// =============================================================================
import crypto from 'node:crypto';
import { PolicyError } from '../services/adminPolicy.js';
import { dishInput, verifyDish, verifyPlace } from '../services/dataEntry.js';
import { cleanText } from './router.js';
import { moduleStore } from '../modules/moduleStore.js';
import { effectiveAllergens } from '../services/allergenLexicon.js';
import { vnDay } from '../services/mamVision.js';
import { removeVietnameseTones } from '../services/textUtils.js';

const ok = data => ({ status: 200, data });
const changed = (data, action, target, before, after, reason, status = 200) =>
  ({ status, data, audit: { action, target, before: structuredClone(before ?? null), after: structuredClone(after ?? null), reason } });

const fold = s => removeVietnameseTones(String(s || '')).toLowerCase();
const maskPhone = p => (p ? String(p).replace(/^(\+84)(\d{2})\d+(\d{3})$/, '0$2****$3') : null);

function reasonOf(body, fallback = 'Thao tác từ Admin CMS') {
  const raw = typeof body?.reason === 'string' && body.reason.trim().length >= 3 ? body.reason : fallback;
  return cleanText(raw, 1000);
}

function ean13Valid(code) {
  if (!/^\d{13}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(code[i]) * (i % 2 === 0 ? 1 : 3);
  const check = (10 - (sum % 10)) % 10;
  return check === Number(code[12]);
}

export const SYS_SETTINGS_ID = 'SYS-OPS-SETTINGS';
export const DEFAULT_SYS_SETTINGS = {
  app_banner_text: '',
  app_banner_type: 'info',
  default_city: 'Biên Hòa, Đồng Nai',
  mam_image_daily_limit: Number(process.env.MAM_IMAGE_DAILY_LIMIT) || 20,
  auto_pause_report_threshold: 3,
  require_safety_approval: String(process.env.REQUIRE_SAFETY_APPROVAL || '').trim().toLowerCase() === 'true',
  maintenance_notice: ''
};

// ── 1. Unified 8-Queue Action Inbox ──────────────────────────────────────────
export async function getActionInbox(repo) {
  const ms = moduleStore(repo);
  const [aiProps, claims, reports, ocr, campaigns, photos, profiles, mMenu, dishes] = await Promise.all([
    ms.list('M9', 'ai_proposal'),
    ms.list('M6', 'claim'),
    repo.listUserReports(),
    repo.listOcrQueue(),
    repo.listCampaigns(),
    ms.list('M6', 'photo'),
    ms.list('M6', 'profile'),
    ms.list('M6', 'menu_item'),
    repo.listDishes()
  ]);
  const places = await repo.listPlaces();
  const placeMap = new Map(places.map(p => [p.id, p.name]));

  const items = [];
  const pAi = aiProps.filter(x => x.status === 'pending_review');
  for (const x of pAi.slice(0, 10)) {
    items.push({
      queue: 'ai_proposal', queue_label: 'Đề xuất AI', target_view: 'ai_copilot',
      id: x.id, title: x.payload?.name || x.id,
      subtitle: `${x.entity_type === 'place' ? 'Quán mới' : x.entity_type === 'dish_update' ? 'Làm giàu công thức' : 'Món mới'} · ${x.source || 'AI'}`,
      created_at: x.created_at || null
    });
  }
  const pClaims = claims.filter(c => c.status === 'pending_review');
  for (const c of pClaims.slice(0, 10)) {
    items.push({
      queue: 'claim', queue_label: 'Nhận quán M6', target_view: 'places',
      id: c.id, title: placeMap.get(c.place_id) || c.place_id,
      subtitle: `Người gửi: ${c.evidence?.contact_name || c.owner_id || 'Chủ quán'}`,
      created_at: c.created_at || null
    });
  }
  const pReports = reports.filter(r => ['pending_review', 'auto_paused'].includes(r.status));
  for (const r of pReports.slice(0, 10)) {
    items.push({
      queue: 'report', queue_label: 'Báo sai quán', target_view: 'reports',
      id: r.id, title: r.place_name || placeMap.get(r.place_id) || r.place_id,
      subtitle: `${r.reason || 'Báo lỗi'}${r.status === 'auto_paused' ? ' · Đã tự tạm dừng' : ''}`,
      created_at: r.created_at || null
    });
  }
  const pOcr = ocr.filter(o => o.status === 'pending_review');
  for (const o of pOcr.slice(0, 10)) {
    items.push({
      queue: 'ocr', queue_label: 'AI Menu OCR', target_view: 'ocr',
      id: o.id, title: o.extracted_name || o.id,
      subtitle: `Quán: ${placeMap.get(o.place_id) || o.place_id || '—'} · Giá: ${o.extracted_price || 0}đ`,
      created_at: o.created_at || null
    });
  }
  const pAds = campaigns.filter(a => a.status === 'pending_review');
  for (const a of pAds.slice(0, 10)) {
    items.push({
      queue: 'ads', queue_label: 'Quảng cáo M7', target_view: 'ads',
      id: a.id, title: a.name || a.title || a.id,
      subtitle: `Quán: ${placeMap.get(a.place_id) || a.place_id || '—'}`,
      created_at: a.created_at || null
    });
  }
  const pPhotos = photos.filter(ph => (ph.status || 'pending_review') === 'pending_review');
  for (const ph of pPhotos.slice(0, 10)) {
    items.push({
      queue: 'merchant_photo', queue_label: 'Ảnh quán M6', target_view: 'places',
      id: ph.id, title: placeMap.get(ph.place_id) || ph.place_id,
      subtitle: ph.caption || 'Ảnh quán chủ quán tải lên chờ duyệt',
      created_at: ph.created_at || null
    });
  }
  const pProfiles = profiles.filter(pr => pr.pending && Object.keys(pr.pending).some(k => ['name', 'address', 'opening_hours', 'hours_text'].includes(k)));
  for (const pr of pProfiles.slice(0, 10)) {
    items.push({
      queue: 'profile_change', queue_label: 'Đổi hồ sơ quán', target_view: 'places',
      id: pr.place_id, title: placeMap.get(pr.place_id) || pr.place_id,
      subtitle: pr.pending?.name ? `Đổi tên → ${pr.pending.name}` : pr.pending?.address ? `Đổi địa chỉ → ${pr.pending.address}` : 'Đổi giờ mở cửa',
      created_at: pr.pending?.requested_at || pr.updated_at || null
    });
  }
  const pMenu = mMenu.filter(m => m.status === 'pending_review');
  for (const m of pMenu.slice(0, 10)) {
    items.push({
      queue: 'merchant_menu', queue_label: 'Món mới quán M6', target_view: 'places',
      id: m.id, title: m.name || m.id,
      subtitle: `Quán: ${placeMap.get(m.place_id) || m.place_id} · ${m.price_vnd || 0}đ`,
      created_at: m.created_at || null
    });
  }
  const pDraftDishes = dishes.filter(d => (d.cms?.status === 'draft' || d.safety_status === 'pending') && d.cms?.status !== 'archived');

  items.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const counts = {
    ai_proposals: pAi.length,
    claims: pClaims.length,
    reports: pReports.length,
    ocr: pOcr.length,
    ads: pAds.length,
    merchant_photos: pPhotos.length,
    profile_changes: pProfiles.length,
    merchant_menu_items: pMenu.length,
    draft_dishes: pDraftDishes.length
  };
  const totalPending = Object.values(counts).reduce((s, n) => s + n, 0) - counts.draft_dishes;
  return ok({ total_pending: totalPending, total_with_drafts: totalPending + counts.draft_dishes, counts, items: items.slice(0, 40) });
}

// ── 2. Global Cross-Entity Search (Ctrl+K Admin) ─────────────────────────────
export async function globalAdminSearch(repo, q) {
  const term = cleanText(q.get('q') || '', 80);
  if (!term) return ok({ q: '', total: 0, results: [] });
  const t = fold(term);
  const ms = moduleStore(repo);
  const [dishes, places, users, bookings, vouchers, reports] = await Promise.all([
    repo.listDishes(), repo.listPlaces(), repo.listUsersForAdmin(),
    ms.list('M13', 'booking'), ms.list('M13', 'voucher'), repo.listUserReports()
  ]);

  const results = [];
  for (const d of dishes) {
    if (fold(d.name).includes(t) || fold(d.id).includes(t)) {
      results.push({ type: 'dish', id: d.id, title: d.name, subtitle: `${d.id} · ${d.region || 'Việt Nam'} · ${d.ref_price || 0}đ`, target_view: 'dishes' });
      if (results.length >= 8) break;
    }
  }
  let c = 0;
  for (const p of places) {
    if (fold(p.name).includes(t) || fold(p.address).includes(t) || fold(p.id).includes(t)) {
      results.push({ type: 'place', id: p.id, title: p.name, subtitle: `${p.id} · ${p.address || ''}`, target_view: 'places' });
      if (++c >= 6) break;
    }
  }
  c = 0;
  for (const u of users.filter(x => !x.guest)) {
    if (fold(u.name).includes(t) || fold(u.email).includes(t) || String(u.phone || '').includes(term) || fold(u.id).includes(t)) {
      results.push({ type: 'user', id: u.id, title: u.name || u.email || u.id, subtitle: `${u.role} · ${u.email || maskPhone(u.phone) || ''}`, target_view: 'rbac' });
      if (++c >= 6) break;
    }
  }
  c = 0;
  for (const b of bookings) {
    if (fold(b.code).includes(t) || fold(b.place_name).includes(t) || fold(b.id).includes(t)) {
      results.push({ type: 'booking', id: b.id, title: `Đặt bàn ${b.code || b.id}`, subtitle: `${b.place_name || b.place_id} · ${b.time} ${b.date}`, target_view: 'vouchers' });
      if (++c >= 5) break;
    }
  }
  c = 0;
  for (const v of vouchers) {
    if (fold(v.code).includes(t) || fold(v.title).includes(t)) {
      results.push({ type: 'voucher', id: v.id, title: `Voucher ${v.code}`, subtitle: v.title, target_view: 'vouchers' });
      if (++c >= 5) break;
    }
  }
  c = 0;
  for (const r of reports) {
    if (fold(r.place_name).includes(t) || fold(r.reason).includes(t)) {
      results.push({ type: 'report', id: r.id, title: `Báo cáo: ${r.place_name || r.place_id}`, subtitle: `${r.reason} · ${r.status}`, target_view: 'reports' });
      if (++c >= 4) break;
    }
  }
  return ok({ q: term, total: results.length, results });
}

// ── 3. Bulk Dishes, Clone Dish, Bulk Places, Restore Place ───────────────────
export async function bulkDishesAction(repo, actor, body = {}) {
  const action = cleanText(body.action || '', 24);
  if (!['hide', 'show', 'publish', 'archive'].includes(action)) throw new PolicyError(400, 'action phải là hide | show | publish | archive');
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(x => cleanText(x, 60)).filter(Boolean))].slice(0, 50) : [];
  if (!ids.length) throw new PolicyError(400, 'Cần chọn ít nhất 1 món ăn');
  const reason = reasonOf(body, `Thao tác hàng loạt (${action}) trên ${ids.length} món`);
  const updated = [];
  const skipped = [];

  for (const id of ids) {
    const d = await repo.getDish(id);
    if (!d) { skipped.push({ id, reason: 'Không tồn tại' }); continue; }
    if (action === 'hide' || action === 'show') {
      await repo.setDishHidden(id, action === 'hide');
      updated.push(id);
    } else if (action === 'archive') {
      const nextCms = { ...(d.cms || {}), status: 'archived', version: (d.cms?.version || 1) + 1 };
      await repo.updateDish(id, { cms: nextCms });
      updated.push(id);
    } else if (action === 'publish') {
      let cur = structuredClone(d);
      if (cur.safety_status !== 'approved' || !cur.cms?.verified_at) {
        if (!cur.cms) cur = dishInput({}, cur);
        cur = verifyDish(cur, actor, { evidence: reason });
      }
      const nextCms = { ...(cur.cms || {}), status: 'published', version: (cur.cms?.version || 1) + 1 };
      await repo.updateDish(id, { safety_status: 'approved', cms: nextCms });
      updated.push(id);
    }
  }
  return changed({ action, updated_count: updated.length, skipped_count: skipped.length, updated, skipped }, `BULK_${action.toUpperCase()}_DISHES`, `dishes(${updated.length})`, null, { action, ids: updated }, reason);
}

export async function cloneAdminDish(repo, actor, id, body = {}) {
  const src = await repo.getDish(id);
  if (!src) throw new PolicyError(404, 'Không tìm thấy món cần nhân bản');
  const newName = cleanText(body.name || `${src.name} (Bản sao)`, 120);
  const reason = reasonOf(body, `Nhân bản món "${src.name}" thành "${newName}"`);
  const cloned = dishInput({
    name: newName,
    region: src.region || 'Miền Nam',
    ref_price: src.ref_price || 45000,
    calories: src.calories || 450,
    prep_minutes: src.prep_minutes || 25,
    description: src.description || '',
    img_key: src.img_key || '',
    allergen_tags: effectiveAllergens(src),
    diet_flags: src.diet_flags || [],
    meal_slots: src.meal_slots || ['lunch', 'dinner'],
    spice_level: src.spice_level ?? 1,
    base_servings: src.base_servings || 2,
    market_cost_base: src.market_cost_base || 0,
    ingredients: structuredClone(src.ingredients || []),
    steps: structuredClone(src.steps || []),
    macros: src.macros ? structuredClone(src.macros) : undefined,
    source: { author: actor.email || actor.id || 'Admin CMS', url: '', license: `Nhân bản từ ${src.id}` }
  });
  await repo.createDish(cloned);
  const saved = await repo.getDish(cloned.id);
  await repo.saveContentVersion('dish', saved.id, saved.cms.version, saved);
  return changed({ dish: saved, cloned_from: src.id }, 'CLONE_DISH', saved.id, { source_id: src.id }, { id: saved.id, name: saved.name }, reason, 201);
}

export async function bulkPlacesAction(repo, actor, body = {}) {
  const action = cleanText(body.action || '', 24);
  if (!['approve', 'pause', 'unpause', 'hide', 'show', 'archive'].includes(action)) {
    throw new PolicyError(400, 'action phải là approve | pause | unpause | hide | show | archive');
  }
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(x => cleanText(x, 60)).filter(Boolean))].slice(0, 50) : [];
  if (!ids.length) throw new PolicyError(400, 'Cần chọn ít nhất 1 quán ăn');
  const reason = reasonOf(body, `Thao tác hàng loạt (${action}) trên ${ids.length} quán`);
  const updated = [];
  const skipped = [];

  for (const id of ids) {
    const p = await repo.getPlace(id);
    if (!p) { skipped.push({ id, reason: 'Không tồn tại' }); continue; }
    if (action === 'hide' || action === 'show') {
      await repo.setPlaceHidden(id, action === 'hide');
      updated.push(id);
    } else if (action === 'pause') {
      await repo.savePlace({ ...p, is_open_override: false, pause_reason: reason, paused_at: new Date().toISOString() });
      updated.push(id);
    } else if (action === 'unpause') {
      await repo.savePlace({ ...p, is_open_override: true, pause_reason: null });
      updated.push(id);
    } else if (action === 'archive') {
      await repo.savePlace({ ...p, is_verified: false, cms: { ...(p.cms || {}), status: 'archived', version: (p.cms?.version || 1) + 1 } });
      updated.push(id);
    } else if (action === 'approve') {
      const verified = p.cms ? verifyPlace(structuredClone(p), actor, { evidence: reason }) : { ...p, is_verified: true, verified_at: new Date().toISOString() };
      await repo.savePlace(verified);
      updated.push(id);
    }
  }
  return changed({ action, updated_count: updated.length, skipped_count: skipped.length, updated, skipped }, `BULK_${action.toUpperCase()}_PLACES`, `places(${updated.length})`, null, { action, ids: updated }, reason);
}

export async function restoreAdminPlace(repo, id, body = {}) {
  const before = await repo.getPlace(id);
  if (!before) throw new PolicyError(404, 'Không tìm thấy quán ăn');
  const reason = reasonOf(body, `Khôi phục quán "${before.name}" từ kho lưu trữ`);
  let next = structuredClone(before);
  if (Number.isInteger(body.restore_version)) {
    const versions = await repo.listContentVersions('place', id);
    const rev = versions.find(v => v.version === body.restore_version);
    if (!rev) throw new PolicyError(404, `Không tìm thấy phiên bản v${body.restore_version}`);
    next = { ...structuredClone(rev.snapshot), id: before.id };
  }
  next.admin_hidden = false;
  next.is_open_override = true;
  next.cms = { ...(next.cms || {}), status: next.is_verified ? 'verified' : 'pending', version: (before.cms?.version || 1) + 1 };
  const saved = await repo.savePlace(next);
  await repo.saveContentVersion('place', saved.id, saved.cms.version, saved);
  return changed({ place: saved }, 'RESTORE_PLACE', id, { status: before.cms?.status }, { status: saved.cms?.status }, reason);
}

// ── 4. User 360° Detail, Revoke All Sessions & 14-Day Deletions (M1) ─────────
export async function getUserDetail360(repo, id) {
  const users = await repo.listUsersForAdmin();
  const u = users.find(x => x.id === id);
  if (!u) throw new PolicyError(404, 'Không tìm thấy tài khoản người dùng');
  const ms = moduleStore(repo);
  const today = vnDay();

  const [history, bookings, reviews, dishRatings, recipes, memberships, sessions, deletions, chatSessions, convs] = await Promise.all([
    typeof repo.listHistory === 'function' ? repo.listHistory(id).catch(() => []) : Promise.resolve([]),
    ms.list('M13', 'booking', { ownerId: id }),
    ms.list('M12', 'review', { ownerId: id }),
    ms.list('M12', 'dish_rating', { ownerId: id }),
    repo.listRecipes().then(rs => rs.filter(r => r.owner_id === id || r.user_id === id)),
    ms.list('M6', 'membership').then(msRows => msRows.filter(m => m.user_id === id || (u.phone && m.phone === u.phone))),
    ms.list('M1', 'session', { ownerId: id }),
    ms.list('M1', 'deletion', { ownerId: id }),
    ms.list('M3', 'chat_session', { ownerId: id }),
    ms.list('M3', 'conversation', { ownerId: id })
  ]);

  const places = await repo.listPlaces();
  const placeMap = new Map(places.map(p => [p.id, p.name]));
  const profile = u.profile || {};
  const chatSess = chatSessions[0] || null;
  const activeDeletion = deletions.find(d => d.status === 'pending' || !d.cancelled_at) || null;

  return ok({
    user: {
      id: u.id, name: u.name || profile.name || null, email: u.email || null,
      phone_masked: maskPhone(u.phone), role: u.role, guest: !!u.guest,
      created_at: u.created_at || null,
      locked: !!u.locked_at, locked_at: u.locked_at || null, locked_reason: u.locked_reason || null
    },
    profile: {
      hard_allergies: profile.hard_allergies || [],
      diet_mode: profile.diet_mode || 'normal',
      spice_max: profile.spice_max ?? 2,
      budget_tier: profile.budget_tier || null,
      age_group: profile.age_group || null
    },
    counts: {
      history: history.length,
      bookings: bookings.length,
      reviews: reviews.length,
      dish_ratings: dishRatings.length,
      recipes: recipes.length,
      conversations: convs.length,
      active_sessions: sessions.length
    },
    mam_vision: {
      images_today: chatSess?.image_day === today ? (chatSess.image_count || 0) : 0,
      tokens_total: chatSess?.tokens_total || 0,
      day: today
    },
    recent_history: history.slice(0, 10),
    recent_bookings: bookings.slice(0, 10).map(b => ({ id: b.id, code: b.code, place_name: b.place_name || placeMap.get(b.place_id), date: b.date, time: b.time, party_size: b.party_size, status: b.status })),
    recent_reviews: reviews.slice(0, 8).map(r => ({ id: r.id, place_name: r.place_name || placeMap.get(r.place_id), rating: r.rating, text: r.text, created_at: r.created_at })),
    recent_dish_ratings: dishRatings.slice(0, 8).map(r => ({ id: r.id, dish_id: r.dish_id, dish_name: r.dish_name, rating: r.rating, comment: r.comment, created_at: r.created_at })),
    memberships: memberships.map(m => ({ id: m.id, role: m.role, place_names: (m.place_ids || []).map(pid => placeMap.get(pid) || pid) })),
    sessions: sessions.map(s => ({ id: s.id, device: s.device || s.user_agent || 'Trình duyệt web', ip: s.ip || null, last_seen: s.last_seen || s.created_at || null })),
    deletion: activeDeletion
  });
}

export async function revokeUserSessionsAdmin(repo, actor, id, body = {}) {
  const users = await repo.listUsersForAdmin();
  const u = users.find(x => x.id === id);
  if (!u) throw new PolicyError(404, 'Không tìm thấy tài khoản người dùng');
  const reason = reasonOf(body, `Đăng xuất toàn bộ thiết bị của ${u.name || u.email || id}`);
  const ms = moduleStore(repo);
  const sessions = await ms.list('M1', 'session', { ownerId: id });
  for (const s of sessions) await ms.remove(s.id);
  if (typeof repo.bumpSessionsValidAfter === 'function') {
    await repo.bumpSessionsValidAfter(id).catch(() => {});
  }
  return changed({ user_id: id, revoked_count: sessions.length }, 'REVOKE_USER_SESSIONS', id, { active_sessions: sessions.length }, { active_sessions: 0 }, reason);
}

export async function listPendingDeletions(repo) {
  const ms = moduleStore(repo);
  const [rows, users] = await Promise.all([ms.list('M1', 'deletion'), repo.listUsersForAdmin()]);
  const uMap = new Map(users.map(u => [u.id, u]));
  const items = rows
    .filter(r => r.status !== 'cancelled' && !r.cancelled_at)
    .map(r => {
      const u = uMap.get(r.owner_id || r.user_id);
      return {
        id: r.id,
        user_id: r.owner_id || r.user_id,
        user_name: u?.name || u?.email || r.owner_id,
        user_email: u?.email || null,
        phone_masked: maskPhone(u?.phone),
        requested_at: r.requested_at || r.created_at || null,
        delete_after: r.delete_after || r.scheduled_for || null,
        reason: r.reason || ''
      };
    });
  return ok({ total: items.length, items });
}

export async function cancelPendingDeletion(repo, actor, userId, body = {}) {
  const ms = moduleStore(repo);
  const rows = await ms.list('M1', 'deletion');
  const target = rows.find(r => (r.owner_id === userId || r.user_id === userId) && r.status !== 'cancelled' && !r.cancelled_at);
  if (!target) throw new PolicyError(404, 'Không có yêu cầu xóa tài khoản đang chờ cho người dùng này');
  const reason = reasonOf(body, `Hủy yêu cầu xóa tài khoản cho ${userId} theo xác nhận hỗ trợ`);
  await ms.remove(target.id);
  return changed({ cancelled: true, user_id: userId }, 'CANCEL_ACCOUNT_DELETION', userId, target, null, reason);
}

// ── 5. M6 Merchant Pending Menu Items & Promotions Moderation ────────────────
export async function listAdminMerchantMenuItems(repo, q) {
  const ms = moduleStore(repo);
  const [rows, places] = await Promise.all([ms.list('M6', 'menu_item'), repo.listPlaces()]);
  const placeMap = new Map(places.map(p => [p.id, p.name]));
  const status = cleanText(q.get('status') || 'pending_review', 24);
  let items = rows.map(m => ({
    id: m.id,
    place_id: m.place_id,
    place_name: placeMap.get(m.place_id) || m.place_id,
    dish_id: m.dish_id || null,
    name: m.name || 'Món quán',
    price_vnd: Number(m.price_vnd) || 0,
    category: m.category || 'Món chính',
    status: m.status || 'published',
    source: m.source || 'merchant',
    allergen_tags: m.allergen_tags || [],
    available: m.available !== false,
    created_at: m.created_at || null
  }));
  if (status && status !== 'all') items = items.filter(x => x.status === status);
  items.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return ok({ total: items.length, pending: rows.filter(x => x.status === 'pending_review').length, items });
}

export async function decideAdminMerchantMenuItem(repo, actor, id, decision, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M6' || before.kind !== 'menu_item') throw new PolicyError(404, 'Không tìm thấy món quán chờ duyệt');
  const reason = reasonOf(body, decision === 'approve' ? `Duyệt món "${before.name}" lên thực đơn quán` : `Từ chối món "${before.name}"`);
  const after = await ms.update(id, {
    status: decision === 'approve' ? 'published' : 'rejected',
    available: decision === 'approve',
    reviewed_by: actor.id,
    reviewed_at: new Date().toISOString(),
    ...(decision === 'reject' ? { reject_reason: reason } : {})
  });
  return changed(after, decision === 'approve' ? 'APPROVE_MERCHANT_MENU_ITEM' : 'REJECT_MERCHANT_MENU_ITEM', id, { status: before.status }, { status: after.status }, reason);
}

export async function listAdminMerchantPromotions(repo) {
  const ms = moduleStore(repo);
  const [rows, places] = await Promise.all([ms.list('M6', 'promotion'), repo.listPlaces()]);
  const placeMap = new Map(places.map(p => [p.id, p.name]));
  const items = rows
    .map(p => ({
      id: p.id,
      place_id: p.place_id,
      place_name: placeMap.get(p.place_id) || p.place_id,
      type: p.type || 'promotion',
      title: p.title || p.detail || 'Khuyến mãi',
      detail: p.detail || '',
      discount_pct: p.discount_pct || 0,
      valid_from: p.valid_from || null,
      valid_until: p.valid_until || null,
      active: p.active !== false,
      created_at: p.created_at || null
    }))
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return ok({ total: items.length, items });
}

export async function deleteAdminMerchantPromotion(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M6' || before.kind !== 'promotion') throw new PolicyError(404, 'Không tìm thấy khuyến mãi quán');
  const reason = reasonOf(body, `Gỡ khuyến mãi "${before.title || id}" từ Admin CMS`);
  await ms.remove(id);
  return changed({ deleted: true, id }, 'DELETE_MERCHANT_PROMOTION', id, before, null, reason);
}

// ── 6. M3 Măm AI Conversations & Vision Quota Oversight ──────────────────────
export async function getMamAiAdminOverview(repo, q) {
  const ms = moduleStore(repo);
  const today = vnDay();
  const [convs, sessions, memories, users] = await Promise.all([
    ms.list('M3', 'conversation'),
    ms.list('M3', 'chat_session'),
    ms.list('M3', 'memory'),
    repo.listUsersForAdmin()
  ]);
  const uMap = new Map(users.map(u => [u.id, u]));
  const term = cleanText(q.get('q') || '', 80);
  const t = fold(term);

  let convItems = convs.map(c => {
    const msgs = Array.isArray(c.messages) ? c.messages : [];
    const u = uMap.get(c.owner_id);
    const firstUser = msgs.find(m => m.role === 'user')?.text || c.title || 'Hội thoại Măm AI';
    const lastMsg = msgs[msgs.length - 1];
    return {
      id: c.id,
      owner_id: c.owner_id,
      user_name: u?.name || u?.email || (u?.guest ? 'Khách vãng lai' : c.owner_id),
      title: c.title || firstUser.slice(0, 80),
      message_count: msgs.length,
      user_messages: msgs.filter(m => m.role === 'user').length,
      last_role: lastMsg?.role || null,
      last_preview: String(lastMsg?.text || '').slice(0, 140),
      updated_at: c.updated_at || c.created_at || null
    };
  });
  if (t) {
    convItems = convItems.filter(c => fold(c.title).includes(t) || fold(c.user_name).includes(t) || fold(c.last_preview).includes(t));
  }
  convItems.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));

  const quotaRows = sessions
    .map(s => {
      const u = uMap.get(s.owner_id);
      return {
        user_id: s.owner_id,
        user_name: u?.name || u?.email || (u?.guest ? 'Khách' : s.owner_id),
        images_today: s.image_day === today ? (s.image_count || 0) : 0,
        tokens_total: s.tokens_total || 0,
        updated_at: s.updated_at || s.created_at || null
      };
    })
    .sort((a, b) => b.images_today - a.images_today || b.tokens_total - a.tokens_total);

  return ok({
    day: today,
    daily_limit: Number(process.env.MAM_IMAGE_DAILY_LIMIT) || 20,
    summary: {
      total_conversations: convs.length,
      total_messages: convs.reduce((s, c) => s + (c.messages || []).length, 0),
      images_today: quotaRows.reduce((s, r) => s + r.images_today, 0),
      tokens_total: quotaRows.reduce((s, r) => s + r.tokens_total, 0),
      memory_facts: memories.length
    },
    conversations: convItems.slice(0, 40),
    vision_usage: quotaRows.slice(0, 30)
  });
}

export async function resetMamUserQuota(repo, actor, userId, body = {}) {
  const ms = moduleStore(repo);
  const sessions = await ms.list('M3', 'chat_session', { ownerId: userId });
  const reason = reasonOf(body, `Đặt lại hạn mức ảnh Măm Vision hôm nay cho ${userId}`);
  const today = vnDay();
  let resetCount = 0;
  for (const s of sessions) {
    await ms.update(s.id, { image_day: today, image_count: 0 });
    resetCount++;
  }
  return changed({ user_id: userId, reset_sessions: resetCount, day: today }, 'RESET_MAM_VISION_QUOTA', userId, { reset_sessions: resetCount }, { image_count: 0, day: today }, reason);
}

// ── 7. M5 Global Order Redirects & Partner Attribution Ledger ────────────────
export async function listAdminOrderRedirects(repo, q, store) {
  let rows = [];
  if (typeof repo.listAllOrderRedirects === 'function') {
    rows = await repo.listAllOrderRedirects(250);
  } else if (repo.kind === 'postgres' && repo.pool) {
    const res = await repo.pool.query(
      `SELECT id, user_id, place_id, place_name, dish_id, dish_name, partner, target_url, confirmed_at, loopback_confirmed_eaten, created_at
       FROM order_redirects ORDER BY created_at DESC LIMIT 250`
    ).catch(() => ({ rows: [] }));
    rows = res.rows || [];
  } else if (Array.isArray(store?.orderRedirects)) {
    rows = store.orderRedirects.slice(0, 250);
  }

  const byPartner = {};
  let confirmedTotal = 0;
  for (const r of rows) {
    const pt = r.partner || 'other';
    byPartner[pt] = (byPartner[pt] || 0) + 1;
    if (r.loopback_confirmed_eaten || r.confirmed_at) confirmedTotal++;
  }

  const partnerFilter = cleanText(q.get('partner') || '', 32);
  const confirmedFilter = cleanText(q.get('confirmed') || '', 16);
  const term = cleanText(q.get('q') || '', 80);
  let filtered = rows;
  if (partnerFilter) filtered = filtered.filter(r => r.partner === partnerFilter);
  if (confirmedFilter === 'yes') filtered = filtered.filter(r => r.loopback_confirmed_eaten || r.confirmed_at);
  if (confirmedFilter === 'no') filtered = filtered.filter(r => !r.loopback_confirmed_eaten && !r.confirmed_at);
  if (term) {
    const t = fold(term);
    filtered = filtered.filter(r => fold(r.place_name).includes(t) || fold(r.dish_name).includes(t) || fold(r.partner).includes(t));
  }

  return ok({
    total: rows.length,
    filtered_total: filtered.length,
    confirmed_eaten_total: confirmedTotal,
    confirm_rate_pct: rows.length ? Math.round((confirmedTotal / rows.length) * 1000) / 10 : 0,
    by_partner: byPartner,
    items: filtered.slice(0, 100)
  });
}

// ── 8. Reference Data CMS (M18 Barcodes, M16 FX, M19 GI, M11 Completeness) ───
export async function listAdminBarcodes(repo, q) {
  const ms = moduleStore(repo);
  let rows = await ms.list('M18', 'product');
  const term = cleanText(q.get('q') || '', 80);
  if (term) {
    const t = fold(term);
    rows = rows.filter(r => String(r.barcode || r.code || '').includes(term) || fold(r.name).includes(t) || fold(r.brand).includes(t));
  }
  return ok({ total: rows.length, items: rows });
}

export async function createAdminBarcode(repo, actor, body = {}) {
  const code = String(body.barcode || body.code || '').replace(/\D/g, '');
  if (!ean13Valid(code)) throw new PolicyError(400, 'Mã vạch EAN-13 không hợp lệ (cần đủ 13 chữ số đúng checksum)');
  const name = cleanText(body.name || '', 120);
  if (name.length < 2) throw new PolicyError(400, 'Tên sản phẩm tối thiểu 2 ký tự');
  const ms = moduleStore(repo);
  const existing = await ms.list('M18', 'product');
  if (existing.some(p => (p.barcode || p.code) === code)) throw new PolicyError(409, `Mã vạch ${code} đã tồn tại`);
  const item = await ms.insert({
    module: 'M18', kind: 'product', id: `EAN-${code}`, ownerId: actor.id, isDemo: false,
    data: {
      barcode: code,
      code,
      name,
      brand: cleanText(body.brand || '', 80),
      category: cleanText(body.category || 'Thực phẩm', 40),
      compartment: ['chill', 'freezer', 'veggie', 'door', 'pantry'].includes(body.compartment) ? body.compartment : 'chill',
      shelf_life_days: Math.max(1, Math.min(730, Math.round(Number(body.shelf_life_days) || 7))),
      default_qty: cleanText(body.default_qty || '1 gói', 40)
    }
  });
  return changed(item, 'CREATE_BARCODE', item.id, null, item, reasonOf(body, `Thêm mã vạch EAN-13 ${code} (${name})`), 201);
}

export async function deleteAdminBarcode(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M18' || before.kind !== 'product') throw new PolicyError(404, 'Không tìm thấy mã vạch');
  await ms.remove(id);
  return changed({ deleted: true, id }, 'DELETE_BARCODE', id, before, null, reasonOf(body, `Xóa mã vạch ${before.barcode || id}`));
}

export async function getAdminFxRates(repo) {
  const ms = moduleStore(repo);
  const rows = await ms.list('M16', 'fx');
  const latest = rows[0] || null;
  return ok({
    record_id: latest?.id || null,
    as_of: latest?.as_of || new Date().toISOString().slice(0, 10),
    is_demo: Boolean(latest?.is_demo),
    rates: latest?.rates || { USD: 25400, KRW: 18.5, JPY: 168, CNY: 3500 }
  });
}

export async function updateAdminFxRates(repo, actor, body = {}) {
  const rates = body.rates || {};
  const nextRates = {};
  for (const cur of ['USD', 'KRW', 'JPY', 'CNY']) {
    const val = Number(rates[cur]);
    if (!Number.isFinite(val) || val <= 0 || val > 1e6) throw new PolicyError(400, `Tỷ giá ${cur} không hợp lệ`);
    nextRates[cur] = Math.round(val * 100) / 100;
  }
  const ms = moduleStore(repo);
  const rows = await ms.list('M16', 'fx');
  const existing = rows[0] || null;
  const asOf = new Date().toISOString().slice(0, 10);
  const data = { as_of: asOf, rates: nextRates, is_demo: false, updated_by: actor.id };
  const saved = existing
    ? await ms.update(existing.id, data)
    : await ms.insert({ module: 'M16', kind: 'fx', id: 'M16-FX-RATES', ownerId: actor.id, isDemo: false, data });
  return changed(saved, 'UPDATE_FX_RATES', saved.id, existing?.rates || null, nextRates, reasonOf(body, `Cập nhật tỷ giá quy đổi M16 (${asOf})`));
}

export async function listAdminNutritionGi(repo) {
  const ms = moduleStore(repo);
  const [rows, dishes] = await Promise.all([ms.list('M19', 'gi'), repo.listDishes()]);
  const giByDish = new Map(rows.map(r => [r.dish_id, r]));
  const items = dishes
    .filter(d => d.category !== 'drink')
    .map(d => {
      const g = giByDish.get(d.id);
      return {
        dish_id: d.id,
        dish_name: d.name,
        calories: d.calories ?? null,
        gi_id: g?.id || null,
        gi_level: g?.gi_level || null,
        gi_estimate: g?.gi_estimate ?? null,
        low_gi_tip: g?.low_gi_tip || '',
        is_demo: Boolean(g?.is_demo)
      };
    });
  return ok({ total: items.length, configured: items.filter(x => x.gi_level).length, items });
}

export async function upsertAdminNutritionGi(repo, actor, dishId, body = {}) {
  const dish = await repo.getDish(dishId);
  if (!dish) throw new PolicyError(404, 'Không tìm thấy món ăn');
  const level = ['low', 'medium', 'high'].includes(body.gi_level) ? body.gi_level : null;
  if (!level) throw new PolicyError(400, 'gi_level phải là low | medium | high');
  const est = Math.max(10, Math.min(110, Math.round(Number(body.gi_estimate) || (level === 'low' ? 45 : level === 'medium' ? 62 : 78))));
  const tip = cleanText(body.low_gi_tip || '', 260);
  const ms = moduleStore(repo);
  const existing = (await ms.list('M19', 'gi')).find(g => g.dish_id === dishId);
  const data = { dish_id: dishId, dish_name: dish.name, gi_level: level, gi_estimate: est, low_gi_tip: tip, is_demo: false };
  const saved = existing
    ? await ms.update(existing.id, data)
    : await ms.insert({ module: 'M19', kind: 'gi', id: `M19-GI-${dishId}`, ownerId: actor.id, isDemo: false, data });
  return changed(saved, 'UPSERT_NUTRITION_GI', dishId, existing || null, saved, reasonOf(body, `Cập nhật chỉ số GI cho "${dish.name}" (${level} · ${est})`));
}

export async function getCatalogCompleteness(repo) {
  const dishes = (await repo.listDishes()).filter(d => d.category !== 'drink' && d.cms?.status !== 'archived');
  const missingCost = [];
  const missingRecipe = [];
  const missingImage = [];
  const missingMacros = [];
  for (const d of dishes) {
    const item = { id: d.id, name: d.name, region: d.region || 'Việt Nam', ref_price: d.ref_price || 0, market_cost_base: d.market_cost_base || 0, steps_count: (d.steps || []).length };
    if (!d.market_cost_base || d.market_cost_base <= 0) missingCost.push(item);
    if (!(d.steps || []).length || !(d.ingredients || []).length) missingRecipe.push(item);
    if (!d.img_key) missingImage.push(item);
    if (!d.macros || (!d.macros.protein && !d.macros.carbs)) missingMacros.push(item);
  }
  return ok({
    total_food_dishes: dishes.length,
    summary: {
      missing_market_cost: missingCost.length,
      missing_recipe: missingRecipe.length,
      missing_image: missingImage.length,
      missing_macros: missingMacros.length
    },
    missing_market_cost: missingCost.slice(0, 60),
    missing_recipe: missingRecipe.slice(0, 60),
    missing_image: missingImage.slice(0, 60)
  });
}

// ── 9. M12 Group Polls, M20 Tips, M8 Broadcast Log & Persistent SYS Settings ─
export async function listAdminPolls(repo) {
  const ms = moduleStore(repo);
  const rows = await ms.list('M12', 'poll');
  const items = rows
    .map(p => ({
      id: p.id,
      title: p.title || 'Bình chọn ăn nhóm',
      status: p.status || 'open',
      meal_slot: p.meal_slot || null,
      member_count: Array.isArray(p.members) ? p.members.length : 0,
      candidate_count: Array.isArray(p.candidates) ? p.candidates.length : 0,
      combined_allergies: p.combined_allergies || [],
      winner_dish_name: p.winner?.dish_name || null,
      created_at: p.created_at || null
    }))
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return ok({ total: items.length, open_count: items.filter(x => x.status === 'open').length, items });
}

export async function closeOrDeleteAdminPoll(repo, id, mode, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M12' || before.kind !== 'poll') throw new PolicyError(404, 'Không tìm thấy phòng ăn nhóm');
  if (mode === 'delete') {
    await ms.remove(id);
    return changed({ deleted: true, id }, 'DELETE_POLL', id, before, null, reasonOf(body, `Xóa phòng ăn nhóm "${before.title}"`));
  }
  const after = await ms.update(id, { status: 'closed', closed_at: new Date().toISOString() });
  return changed(after, 'CLOSE_POLL', id, { status: before.status }, { status: 'closed' }, reasonOf(body, `Đóng phòng ăn nhóm "${before.title}"`));
}

export async function listAdminCommunityTips(repo) {
  const ms = moduleStore(repo);
  const [tips, payouts] = await Promise.all([ms.list('M20', 'tip'), ms.list('M20', 'payout')]);
  const totalVnd = tips.filter(t => t.status === 'confirmed' || t.status === 'sandbox_confirmed').reduce((s, t) => s + (Number(t.amount_vnd) || 0), 0);
  return ok({
    total_tips: tips.length,
    total_vnd: totalVnd,
    payout_accounts_count: payouts.length,
    tips: tips.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, 60),
    payouts: payouts.slice(0, 40)
  });
}

export async function listBroadcastHistory(repo) {
  const ms = moduleStore(repo);
  const [logs, notifs] = await Promise.all([ms.list('M8', 'broadcast_log'), ms.list('M8', 'notification')]);
  const readByBc = new Map();
  for (const n of notifs) {
    if (n.broadcast_id) {
      const cur = readByBc.get(n.broadcast_id) || { sent: 0, read: 0 };
      cur.sent++;
      if (n.read) cur.read++;
      readByBc.set(n.broadcast_id, cur);
    }
  }
  const items = logs
    .map(l => {
      const st = readByBc.get(l.id) || { sent: l.sent || 0, read: 0 };
      return { ...l, read_count: st.read, read_rate_pct: st.sent ? Math.round((st.read / st.sent) * 100) : 0 };
    })
    .sort((a, b) => String(b.sent_at || b.created_at || '').localeCompare(String(a.sent_at || a.created_at || '')));
  return ok({ total: items.length, items: items.slice(0, 40) });
}

export async function getAdminSettings(repo) {
  const ms = moduleStore(repo);
  const rec = await ms.get(SYS_SETTINGS_ID);
  const settings = { ...DEFAULT_SYS_SETTINGS, ...(rec?.settings || rec || {}) };
  delete settings.id; delete settings.module; delete settings.kind; delete settings.owner_id; delete settings.is_demo; delete settings.created_at; delete settings.updated_at;
  return ok({ settings, updated_at: rec?.updated_at || null, updated_by: rec?.updated_by || null });
}

export async function updateAdminSettings(repo, actor, body = {}) {
  const ms = moduleStore(repo);
  const existing = await ms.get(SYS_SETTINGS_ID);
  const before = { ...DEFAULT_SYS_SETTINGS, ...(existing?.settings || {}) };
  const next = {
    app_banner_text: body.app_banner_text !== undefined ? cleanText(body.app_banner_text, 240) : before.app_banner_text,
    app_banner_type: ['info', 'herb', 'warning'].includes(body.app_banner_type) ? body.app_banner_type : before.app_banner_type,
    default_city: body.default_city !== undefined ? (cleanText(body.default_city, 80) || 'Biên Hòa, Đồng Nai') : before.default_city,
    mam_image_daily_limit: body.mam_image_daily_limit !== undefined ? Math.max(1, Math.min(200, Math.round(Number(body.mam_image_daily_limit) || 20))) : before.mam_image_daily_limit,
    auto_pause_report_threshold: body.auto_pause_report_threshold !== undefined ? Math.max(1, Math.min(20, Math.round(Number(body.auto_pause_report_threshold) || 3))) : before.auto_pause_report_threshold,
    require_safety_approval: typeof body.require_safety_approval === 'boolean' ? body.require_safety_approval : before.require_safety_approval,
    maintenance_notice: body.maintenance_notice !== undefined ? cleanText(body.maintenance_notice, 240) : before.maintenance_notice
  };
  const data = { settings: next, updated_by: actor.id, updated_at: new Date().toISOString() };
  if (existing) await ms.update(SYS_SETTINGS_ID, data);
  else await ms.insert({ module: 'SYS', kind: 'setting', id: SYS_SETTINGS_ID, ownerId: actor.id, isDemo: false, data });
  return changed({ settings: next, updated_at: data.updated_at }, 'UPDATE_SYSTEM_SETTINGS', SYS_SETTINGS_ID, before, next, reasonOf(body, 'Cập nhật cấu hình vận hành hệ thống'));
}

// ── 10. Real 7-Day Time-Series Builder for Overview Stats ────────────────────
export async function build7DayTimeSeries(repo, store) {
  const ms = moduleStore(repo);
  const [users, bookings, convs, audits] = await Promise.all([
    repo.listUsersForAdmin(),
    ms.list('M13', 'booking'),
    ms.list('M3', 'conversation'),
    typeof repo.listAudit === 'function' ? repo.listAudit(300) : Promise.resolve([])
  ]);
  let redirects = [];
  if (repo.kind === 'postgres' && repo.pool) {
    const res = await repo.pool.query(`SELECT created_at FROM order_redirects WHERE created_at >= NOW() - INTERVAL '8 days'`).catch(() => ({ rows: [] }));
    redirects = res.rows || [];
  } else if (Array.isArray(store?.orderRedirects)) {
    redirects = store.orderRedirects;
  }

  const VN_OFFSET = 7 * 3600000;
  const dayStr = ts => {
    const t = typeof ts === 'number' ? ts : Date.parse(ts || '');
    if (!Number.isFinite(t)) return null;
    return new Date(t + VN_OFFSET).toISOString().slice(0, 10);
  };
  const days = [];
  const byDay = new Map();
  for (let i = 6; i >= 0; i--) {
    const k = dayStr(Date.now() - i * 86400000);
    const row = { day: k, label: `${k.slice(8, 10)}/${k.slice(5, 7)}`, new_users: 0, bookings: 0, redirects: 0, mam_messages: 0, audit_actions: 0 };
    days.push(row);
    byDay.set(k, row);
  }
  for (const u of users.filter(x => !x.guest)) { const r = byDay.get(dayStr(u.created_at)); if (r) r.new_users++; }
  for (const b of bookings.filter(x => !x.is_demo)) { const r = byDay.get(dayStr(b.created_at || b.date)); if (r) r.bookings++; }
  for (const o of redirects) { const r = byDay.get(dayStr(o.created_at)); if (r) r.redirects++; }
  for (const c of convs) {
    for (const m of (c.messages || [])) {
      if (m.role === 'user') { const r = byDay.get(dayStr(m.at || m.created_at || c.updated_at)); if (r) r.mam_messages++; }
    }
  }
  for (const a of audits) { const r = byDay.get(dayStr(a.timestamp || a.created_at)); if (r) r.audit_actions++; }
  return days;
}

// ── Dispatcher for handleAdminConsole() ──────────────────────────────────────
export async function handleAdminOpsConsole(repo, actor, method, p, q, body, store) {
  if (p === '/action-inbox' && method === 'GET') return getActionInbox(repo);
  if (p === '/search' && method === 'GET') return globalAdminSearch(repo, q);
  if (p === '/dishes/bulk' && method === 'POST') return bulkDishesAction(repo, actor, body);
  let m = p.match(/^\/dishes\/([^/]+)\/clone$/);
  if (m && method === 'POST') return cloneAdminDish(repo, actor, decodeURIComponent(m[1]), body);
  if (p === '/places/bulk' && method === 'POST') return bulkPlacesAction(repo, actor, body);
  m = p.match(/^\/places\/([^/]+)\/restore$/);
  if (m && method === 'POST') return restoreAdminPlace(repo, decodeURIComponent(m[1]), body);
  m = p.match(/^\/users\/([^/]+)\/detail$/);
  if (m && method === 'GET') return getUserDetail360(repo, decodeURIComponent(m[1]));
  m = p.match(/^\/users\/([^/]+)\/revoke-sessions$/);
  if (m && method === 'POST') return revokeUserSessionsAdmin(repo, actor, decodeURIComponent(m[1]), body);
  if (p === '/deletions' && method === 'GET') return listPendingDeletions(repo);
  m = p.match(/^\/deletions\/([^/]+)\/cancel$/);
  if (m && method === 'POST') return cancelPendingDeletion(repo, actor, decodeURIComponent(m[1]), body);
  if (p === '/merchant-menu-items' && method === 'GET') return listAdminMerchantMenuItems(repo, q);
  m = p.match(/^\/merchant-menu-items\/([^/]+)\/(approve|reject)$/);
  if (m && method === 'POST') return decideAdminMerchantMenuItem(repo, actor, decodeURIComponent(m[1]), m[2], body);
  if (p === '/merchant-promotions' && method === 'GET') return listAdminMerchantPromotions(repo);
  m = p.match(/^\/merchant-promotions\/([^/]+)$/);
  if (m && method === 'DELETE') return deleteAdminMerchantPromotion(repo, decodeURIComponent(m[1]), body);
  if (p === '/mam/overview' && method === 'GET') return getMamAiAdminOverview(repo, q);
  m = p.match(/^\/mam\/users\/([^/]+)\/reset-quota$/);
  if (m && method === 'POST') return resetMamUserQuota(repo, actor, decodeURIComponent(m[1]), body);
  if (p === '/order-redirects' && method === 'GET') return listAdminOrderRedirects(repo, q, store);
  if (p === '/barcodes' && method === 'GET') return listAdminBarcodes(repo, q);
  if (p === '/barcodes' && method === 'POST') return createAdminBarcode(repo, actor, body);
  m = p.match(/^\/barcodes\/([^/]+)$/);
  if (m && method === 'DELETE') return deleteAdminBarcode(repo, decodeURIComponent(m[1]), body);
  if (p === '/fx-rates' && method === 'GET') return getAdminFxRates(repo);
  if (p === '/fx-rates' && method === 'PUT') return updateAdminFxRates(repo, actor, body);
  if (p === '/nutrition-gi' && method === 'GET') return listAdminNutritionGi(repo);
  m = p.match(/^\/nutrition-gi\/([^/]+)$/);
  if (m && method === 'PUT') return upsertAdminNutritionGi(repo, actor, decodeURIComponent(m[1]), body);
  if (p === '/catalog/completeness' && method === 'GET') return getCatalogCompleteness(repo);
  if (p === '/polls' && method === 'GET') return listAdminPolls(repo);
  m = p.match(/^\/polls\/([^/]+)\/close$/);
  if (m && method === 'POST') return closeOrDeleteAdminPoll(repo, decodeURIComponent(m[1]), 'close', body);
  m = p.match(/^\/polls\/([^/]+)$/);
  if (m && method === 'DELETE') return closeOrDeleteAdminPoll(repo, decodeURIComponent(m[1]), 'delete', body);
  if (p === '/community/tips' && method === 'GET') return listAdminCommunityTips(repo);
  if (p === '/notifications/broadcasts' && method === 'GET') return listBroadcastHistory(repo);
  if (p === '/settings' && method === 'GET') return getAdminSettings(repo);
  if (p === '/settings' && method === 'PUT') return updateAdminSettings(repo, actor, body);
  return null;
}
