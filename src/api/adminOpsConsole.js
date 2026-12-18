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
import { releaseBookingSlot } from '../modules/m13.js';
import { ALLERGEN_RULES, allergensForIngredient, effectiveAllergens, inferredDishAllergens } from '../services/allergenLexicon.js';
import { areasFromPlaces } from '../services/areas.js';
import { buildCandidates } from '../services/candidatePipeline.js';
import { getTodaySuggestions } from '../services/recommender.js';
import {
  chatCompletion,
  decryptSecret,
  encryptSecret,
  LLM_PROVIDER_PRESETS,
  llmHealth,
  maskSecret,
  resetLlmStatus,
  setRuntimeLlmOverride,
  testProviderConfig
} from '../services/llmClient.js';
import { parseMenuOcrText } from '../services/ocrEngine.js';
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
    repo.listRecipes().then(rs => rs.filter(r => r.author_id === id || r.owner_id === id || r.user_id === id)),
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
    .map(p => {
      const members = Array.isArray(p.members) ? p.members : [];
      const opts = Array.isArray(p.options) ? p.options : (Array.isArray(p.candidates) ? p.candidates : []);
      const combinedAllergies = Array.isArray(p.combined_allergies) && p.combined_allergies.length
        ? p.combined_allergies
        : [...new Set(members.flatMap(m => Array.isArray(m.allergies) ? m.allergies : []))];
      const votes = p.votes && typeof p.votes === 'object' ? p.votes : {};
      const counts = new Map();
      for (const optId of Object.values(votes)) {
        if (optId) counts.set(optId, (counts.get(optId) || 0) + 1);
      }
      const topOpt = [...opts].sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0))[0] || null;
      return {
        id: p.id,
        title: p.title || 'Bình chọn ăn nhóm',
        status: p.status || 'open',
        meal_slot: p.meal_slot || null,
        member_count: members.length,
        candidate_count: opts.length,
        combined_allergies: combinedAllergies,
        winner_dish_name: p.winner?.dish_name || p.winner?.name || (counts.size ? (topOpt?.name || null) : null),
        created_at: p.created_at || null
      };
    })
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
  const CONFIRMED_TIP_STATUSES = new Set(['confirmed', 'sandbox_confirmed', 'CONFIRMED_BY_TIPPER']);
  const totalVnd = tips.filter(t => CONFIRMED_TIP_STATUSES.has(t.status)).reduce((s, t) => s + (Number(t.amount_vnd) || 0), 0);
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

// ── 11. Đợt 13: Ads Admin CRUD / Wallets / Invoice Confirm ──────────────────
export async function createAdminAdCampaign(repo, actor, body = {}) {
  const placeId = cleanText(body.place_id || '', 40);
  const dishId = cleanText(body.dish_id || '', 40);
  const [place, dish] = await Promise.all([repo.getPlace(placeId), repo.getDish(dishId)]);
  if (!place) throw new PolicyError(404, 'Không tìm thấy quán ăn');
  if (!place.is_verified || place.is_open_override === false) throw new PolicyError(400, 'Chỉ tạo quảng cáo cho quán đã xác minh và không tạm dừng (Quy tắc 5)');
  if (!dish) throw new PolicyError(404, 'Không tìm thấy món ăn');
  if (dish.category === 'drink') throw new PolicyError(400, 'Đồ uống không được phép quảng bá trong gợi ý bữa ăn (Quy tắc 4)');
  const title = cleanText(body.title || `${dish.name} — ${place.name}`, 140);
  const budgetVnd = Math.max(50000, Math.min(100000000, Math.round(Number(body.budget_vnd) || 500000)));
  const radiusM = Math.max(1000, Math.min(5000, Math.round(Number(body.radius_m) || 3000)));
  const cpcVnd = Math.max(500, Math.min(50000, Math.round(Number(body.cpc_vnd) || 1500)));
  const status = ['pending_review', 'paused', 'active'].includes(body.status) ? body.status : 'pending_review';
  const id = `AD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const campaign = {
    id, title, place_id: place.id, dish_id: dish.id, badge_label: 'Tài trợ',
    budget_vnd: budgetVnd, daily_budget: Math.round(budgetVnd / 7), spent_vnd: 0, cpc_vnd: cpcVnd,
    radius_m: radiusM, impressions: 0, clicks: 0, status,
    created_by_admin: actor.id, created_at: new Date().toISOString()
  };
  await repo.createCampaign(campaign);
  return changed({ campaign }, 'CREATE_AD_ADMIN', id, null, campaign, reasonOf(body, `Admin tạo chiến dịch quảng cáo "${title}"`), 201);
}

export async function updateAdminAdCampaign(repo, id, body = {}) {
  const before = await repo.getCampaign(id);
  if (!before) throw new PolicyError(404, 'Không tìm thấy chiến dịch quảng cáo');
  const patch = {};
  if (body.title !== undefined) patch.title = cleanText(body.title, 140) || before.title;
  if (body.budget_vnd !== undefined && Number.isFinite(Number(body.budget_vnd))) patch.budget_vnd = Math.max(50000, Math.min(100000000, Math.round(Number(body.budget_vnd))));
  if (body.radius_m !== undefined && Number.isFinite(Number(body.radius_m))) patch.radius_m = Math.max(1000, Math.min(5000, Math.round(Number(body.radius_m))));
  if (body.cpc_vnd !== undefined && Number.isFinite(Number(body.cpc_vnd))) patch.cpc_vnd = Math.max(500, Math.min(50000, Math.round(Number(body.cpc_vnd))));
  const after = await repo.updateCampaign(id, patch);
  return changed({ campaign: after }, 'UPDATE_AD_ADMIN', id, before, after, reasonOf(body, `Cập nhật chiến dịch quảng cáo ${id}`));
}

export async function listAdminAdWallets(repo) {
  const ms = moduleStore(repo);
  const [accounts, places] = await Promise.all([ms.list('M7', 'account'), repo.listPlaces()]);
  const placeMap = new Map(places.map(p => [p.id, p.name]));
  const items = accounts.map(a => ({
    id: a.id,
    place_id: a.place_id || null,
    place_name: a.place_id ? (placeMap.get(a.place_id) || a.place_id) : (a.owner_id || a.id),
    balance_vnd: Number(a.balance_vnd) || 0,
    spent_total_vnd: Number(a.spent_total_vnd) || 0,
    is_demo: Boolean(a.is_demo),
    updated_at: a.updated_at || a.created_at || null
  }));
  return ok({ total: items.length, total_balance_vnd: items.reduce((s, x) => s + x.balance_vnd, 0), items });
}

export async function confirmAdminAdPayment(repo, actor, invoiceId, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(invoiceId);
  if (!before || before.module !== 'M7' || before.kind !== 'invoice') throw new PolicyError(404, 'Không tìm thấy hóa đơn quảng cáo');
  const curSt = String(before.status || '').toUpperCase();
  if (['PAID', 'CONFIRMED', 'DEMO_PAID', 'SANDBOX_PAID'].includes(curSt)) throw new PolicyError(409, 'Hóa đơn này đã được đối soát thanh toán');
  const isSandbox = String(process.env.PAYMENTS_SANDBOX || '').trim().toLowerCase() !== 'false';
  const nextStatus = isSandbox ? 'SANDBOX_PAID' : 'PAID';
  const nowIso = new Date().toISOString();
  const after = await ms.update(invoiceId, {
    status: nextStatus,
    sandbox: isSandbox,
    paid_at: nowIso,
    confirmed_at: nowIso,
    confirmed_by_admin: actor.id,
    reconcile_note: cleanText(body.note || (isSandbox ? 'Xác nhận mô phỏng Sandbox từ Admin' : 'Đã đối soát sao kê VietQR'), 200)
  });
  return changed(
    { invoice: after, sandbox: isSandbox, note: isSandbox ? 'Chế độ Sandbox: chỉ đánh dấu mô phỏng, không có tiền thật chuyển.' : 'Đã xác nhận thanh toán thật.' },
    'CONFIRM_AD_PAYMENT', invoiceId, { status: before.status }, { status: nextStatus, sandbox: isSandbox },
    reasonOf(body, `Đối soát hóa đơn ${invoiceId} (${nextStatus})`)
  );
}

// ── 12. Đợt 13: Admin OCR Direct Test & Queue ────────────────────────────────
export async function testAdminMenuOcr(repo, actor, body = {}, store = null) {
  const placeId = cleanText(body.place_id || '', 40);
  const place = await repo.getPlace(placeId);
  if (!place) throw new PolicyError(404, 'Không tìm thấy quán ăn để chạy OCR');
  const rawText = typeof body.raw_text === 'string' ? body.raw_text.trim().slice(0, 4000) : '';
  if (rawText.length < 4) throw new PolicyError(400, 'Cần nhập văn bản thực đơn thô (ít nhất 4 ký tự)');
  const dishes = await repo.listDishes();
  const sandbox = { places: [{ ...structuredClone(place), menu: [] }], dishes, ocrQueue: [] };
  const parsed = parseMenuOcrText(sandbox, place.id, rawText);
  const byId = new Map(dishes.map(d => [d.id, d]));
  const items = parsed.items.map(it => {
    const matched = byId.get(it.matched_dish_id) || null;
    const allergens = matched ? effectiveAllergens(matched) : inferredDishAllergens({ name: it.extracted_name });
    return {
      ...it,
      place_name: place.name,
      allergen_tags: allergens,
      version: 1,
      status: 'pending_review',
      created_at: new Date().toISOString()
    };
  });
  let queued = 0;
  if (body.push_to_queue && Array.isArray(store?.ocrQueue)) {
    for (const it of items) {
      store.ocrQueue.unshift(it);
      queued++;
    }
  }
  return changed(
    { place_id: place.id, place_name: place.name, extracted_count: items.length, queued_count: queued, items },
    'TEST_MENU_OCR', place.id, null, { extracted_count: items.length, queued_count: queued },
    reasonOf(body, `Chạy kiểm thử AI Menu OCR cho "${place.name}"`)
  );
}

// ── 13. Đợt 13: Măm AI Full Conversation Transcript QA ───────────────────────
export async function getMamConversationDetail(repo, convId) {
  const ms = moduleStore(repo);
  const conv = await ms.get(convId);
  if (!conv || conv.module !== 'M3' || conv.kind !== 'conversation') throw new PolicyError(404, 'Không tìm thấy hội thoại Măm AI');
  const users = await repo.listUsersForAdmin();
  const u = users.find(x => x.id === conv.owner_id);
  return ok({
    id: conv.id,
    title: conv.title || 'Hội thoại Măm AI',
    owner_id: conv.owner_id,
    user_name: u?.name || u?.email || (u?.guest ? 'Khách vãng lai' : conv.owner_id),
    created_at: conv.created_at || null,
    updated_at: conv.updated_at || null,
    messages: (conv.messages || []).map((m, idx) => ({
      idx: idx + 1,
      role: m.role || 'user',
      text: m.text || m.content || '',
      at: m.at || m.created_at || null,
      options_count: Array.isArray(m.options) ? m.options.length : 0
    }))
  });
}

// ── 14. Đợt 13: Admin Full Booking Status Control (M13) ──────────────────────
export async function updateAdminBookingStatus(repo, actor, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M13' || before.kind !== 'booking') throw new PolicyError(404, 'Không tìm thấy lượt đặt bàn');
  const action = cleanText(body.action || '', 24);
  if (!['confirm', 'check_in', 'complete', 'no_show', 'cancel'].includes(action)) {
    throw new PolicyError(400, 'action phải là confirm | check_in | complete | no_show | cancel');
  }
  const nowIso = new Date().toISOString();
  const reason = reasonOf(body, `Admin cập nhật trạng thái đặt bàn ${before.code || id} -> ${action}`);
  let patch = {};
  if (action === 'confirm') patch = { place_status: 'confirmed', confirmed_at: nowIso, updated_by_admin: actor.id };
  if (action === 'check_in') patch = { status: 'checked_in', place_status: 'confirmed', checked_in_at: nowIso, updated_by_admin: actor.id };
  if (action === 'complete') patch = { status: 'completed', completed_at: nowIso, updated_by_admin: actor.id };
  if (action === 'no_show') { patch = { status: 'no_show', no_show_at: nowIso, updated_by_admin: actor.id }; await releaseBookingSlot(ms, before); }
  if (action === 'cancel') { patch = { status: 'cancelled', cancelled_at: nowIso, cancelled_by_admin: actor.id, admin_cancel_reason: reason }; await releaseBookingSlot(ms, before); }
  const after = await ms.update(id, cur => ({ ...cur, ...patch }));
  return changed(after, `ADMIN_BOOKING_${action.toUpperCase()}`, id, { status: before.status, place_status: before.place_status }, { status: after.status, place_status: after.place_status }, reason);
}

// ── 15. Đợt 13: M16 Menu Glossary CMS & M8 Notification Templates CMS ────────
export async function listAdminGlossary(repo, q) {
  const ms = moduleStore(repo);
  const [rows, dishes] = await Promise.all([ms.list('M16', 'glossary'), repo.listDishes()]);
  const byDish = new Map(rows.map(r => [r.dish_id, r]));
  const term = cleanText(q.get('q') || '', 80);
  const t = fold(term);
  let items = dishes.filter(d => d.category !== 'drink').map(d => {
    const g = byDish.get(d.id);
    return {
      dish_id: d.id,
      dish_name: d.name,
      configured: Boolean(g),
      en: g?.en || '',
      ko: g?.ko || '',
      ja: g?.ja || '',
      zh: g?.zh || '',
      note_en: g?.note_en || ''
    };
  });
  if (t) items = items.filter(x => fold(x.dish_name).includes(t) || fold(x.en).includes(t) || fold(x.dish_id).includes(t));
  return ok({ total: items.length, configured_count: items.filter(x => x.configured).length, items: items.slice(0, 80) });
}

export async function upsertAdminGlossary(repo, actor, dishId, body = {}) {
  const dish = await repo.getDish(dishId);
  if (!dish) throw new PolicyError(404, 'Không tìm thấy món ăn');
  const ms = moduleStore(repo);
  const existing = (await ms.list('M16', 'glossary')).find(g => g.dish_id === dishId);
  const data = {
    dish_id: dishId,
    dish_name: dish.name,
    en: cleanText(body.en || '', 120),
    ko: cleanText(body.ko || '', 120),
    ja: cleanText(body.ja || '', 120),
    zh: cleanText(body.zh || '', 120),
    note_en: cleanText(body.note_en || '', 260)
  };
  if (!data.en && !data.ko && !data.ja && !data.zh) throw new PolicyError(400, 'Cần nhập ít nhất 1 ngôn ngữ dịch (EN/KO/JA/ZH)');
  const saved = existing
    ? await ms.update(existing.id, data)
    : await ms.insert({ module: 'M16', kind: 'glossary', id: `M16-GL-${dishId}`, ownerId: actor.id, isDemo: false, data });
  return changed(saved, 'UPSERT_GLOSSARY', dishId, existing || null, saved, reasonOf(body, `Cập nhật từ điển dịch đa ngôn ngữ cho "${dish.name}"`));
}

export async function deleteAdminGlossary(repo, dishId, body = {}) {
  const ms = moduleStore(repo);
  const existing = (await ms.list('M16', 'glossary')).find(g => g.dish_id === dishId);
  if (!existing) throw new PolicyError(404, 'Món này chưa có bản dịch tùy chỉnh');
  await ms.remove(existing.id);
  return changed({ deleted: true, dish_id: dishId }, 'DELETE_GLOSSARY', dishId, existing, null, reasonOf(body, `Xóa bản dịch tùy chỉnh ${dishId}`));
}

export async function listNotificationTemplates(repo) {
  const ms = moduleStore(repo);
  const rows = await ms.list('M8', 'template');
  return ok({ total: rows.length, items: rows });
}

export async function createNotificationTemplate(repo, actor, body = {}) {
  const slot = ['breakfast', 'lunch', 'dinner', 'weather_rain', 'weather_hot', 'promo', 'general'].includes(body.slot) ? body.slot : 'general';
  const title = cleanText(body.title || '', 120);
  const text = cleanText(body.body || body.text || '', 320);
  if (title.length < 3 || text.length < 5) throw new PolicyError(400, 'Tiêu đề (≥3) và nội dung mẫu (≥5 ký tự) là bắt buộc');
  const ms = moduleStore(repo);
  const id = `M8-TPL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const created = await ms.insert({
    module: 'M8', kind: 'template', id, ownerId: actor.id, isDemo: false,
    data: { slot, title, body: text, active: body.active !== false }
  });
  return changed(created, 'CREATE_NOTIF_TEMPLATE', id, null, created, reasonOf(body, `Tạo mẫu thông báo M8 "${title}"`), 201);
}

export async function updateNotificationTemplate(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M8' || before.kind !== 'template') throw new PolicyError(404, 'Không tìm thấy mẫu thông báo');
  const patch = {};
  if (body.title !== undefined) patch.title = cleanText(body.title, 120) || before.title;
  if (body.body !== undefined) patch.body = cleanText(body.body, 320) || before.body;
  if (typeof body.active === 'boolean') patch.active = body.active;
  const after = await ms.update(id, patch);
  return changed(after, 'UPDATE_NOTIF_TEMPLATE', id, before, after, reasonOf(body, `Cập nhật mẫu thông báo ${id}`));
}

export async function deleteNotificationTemplate(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M8' || before.kind !== 'template') throw new PolicyError(404, 'Không tìm thấy mẫu thông báo');
  await ms.remove(id);
  return changed({ deleted: true, id }, 'DELETE_NOTIF_TEMPLATE', id, before, null, reasonOf(body, `Xóa mẫu thông báo ${id}`));
}

// ── 16. Đợt 13: M10 A/B Experiments, NLU Cases & M17 FMCG Campaigns CRUD ────
export async function listAdminExperiments(repo) {
  const ms = moduleStore(repo);
  const rows = await ms.list('M10', 'experiment');
  return ok({ total: rows.length, items: rows });
}

export async function createAdminExperiment(repo, actor, body = {}) {
  const name = cleanText(body.name || '', 160);
  if (name.length < 4) throw new PolicyError(400, 'Tên thử nghiệm A/B tối thiểu 4 ký tự');
  const ms = moduleStore(repo);
  const id = `EXP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const created = await ms.insert({
    module: 'M10', kind: 'experiment', id, ownerId: actor.id, isDemo: false,
    data: {
      name,
      metric: cleanText(body.metric || 'conversion_rate', 40),
      metric_label: cleanText(body.metric_label || 'Tỷ lệ chuyển đổi', 80),
      variants: { A: cleanText(body.variant_a || 'Bản gốc (A)', 60), B: cleanText(body.variant_b || 'Bản thử nghiệm (B)', 60) },
      status: ['draft', 'running', 'paused', 'completed'].includes(body.status) ? body.status : 'running',
      started_at: new Date().toISOString()
    }
  });
  return changed(created, 'CREATE_EXPERIMENT', id, null, created, reasonOf(body, `Tạo thử nghiệm A/B "${name}"`), 201);
}

export async function updateOrDeleteExperiment(repo, id, method, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M10' || before.kind !== 'experiment') throw new PolicyError(404, 'Không tìm thấy thử nghiệm A/B');
  if (method === 'DELETE') {
    await ms.remove(id);
    return changed({ deleted: true, id }, 'DELETE_EXPERIMENT', id, before, null, reasonOf(body, `Xóa thử nghiệm A/B ${id}`));
  }
  const patch = {};
  if (body.name !== undefined) patch.name = cleanText(body.name, 160) || before.name;
  if (['draft', 'running', 'paused', 'completed'].includes(body.status)) patch.status = body.status;
  const after = await ms.update(id, patch);
  return changed(after, 'UPDATE_EXPERIMENT', id, before, after, reasonOf(body, `Cập nhật thử nghiệm A/B ${id}`));
}

export async function listAdminNluCases(repo) {
  const ms = moduleStore(repo);
  const rows = await ms.list('M10', 'nlu_case');
  return ok({ total: rows.length, items: rows });
}

export async function createAdminNluCase(repo, actor, body = {}) {
  const text = cleanText(body.text || body.sentence || '', 260);
  if (text.length < 5) throw new PolicyError(400, 'Câu mẫu tiếng Việt tối thiểu 5 ký tự');
  const expected = {};
  if (Number.isFinite(Number(body.party_size)) && Number(body.party_size) > 0) expected.party_size = Math.round(Number(body.party_size));
  if (Number.isFinite(Number(body.total_budget_vnd)) && Number(body.total_budget_vnd) > 0) expected.total_budget_vnd = Math.round(Number(body.total_budget_vnd));
  if (['breakfast', 'lunch', 'snack', 'dinner'].includes(body.meal_slot)) expected.meal_slot = body.meal_slot;
  if (typeof body.has_kids === 'boolean') expected.has_kids = body.has_kids;
  const ms = moduleStore(repo);
  const id = `NLU-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const created = await ms.insert({
    module: 'M10', kind: 'nlu_case', id, ownerId: actor.id, isDemo: false,
    data: { text, expected }
  });
  return changed(created, 'CREATE_NLU_CASE', id, null, created, reasonOf(body, `Thêm câu test NLU tiếng Việt`), 201);
}

export async function deleteAdminNluCase(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M10' || before.kind !== 'nlu_case') throw new PolicyError(404, 'Không tìm thấy câu test NLU');
  await ms.remove(id);
  return changed({ deleted: true, id }, 'DELETE_NLU_CASE', id, before, null, reasonOf(body, `Xóa câu test NLU ${id}`));
}

export async function listAdminFmcgCampaigns(repo) {
  const ms = moduleStore(repo);
  const rows = await ms.list('M17', 'campaign');
  return ok({ total: rows.length, items: rows });
}

export async function createAdminFmcgCampaign(repo, actor, body = {}) {
  const brand = cleanText(body.brand || '', 120);
  const title = cleanText(body.title || '', 180);
  const ingredient = cleanText(body.ingredient || '', 80);
  if (brand.length < 2 || title.length < 4) throw new PolicyError(400, 'Tên nhãn hàng và tiêu đề chiến dịch FMCG là bắt buộc');
  const dishIds = Array.isArray(body.dish_ids) ? body.dish_ids.map(x => cleanText(x, 40)).filter(Boolean).slice(0, 20) : [];
  const ms = moduleStore(repo);
  const id = `BRAND-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const created = await ms.insert({
    module: 'M17', kind: 'campaign', id, ownerId: actor.id, isDemo: false,
    data: {
      brand, title, ingredient: ingredient || 'Gia vị Việt',
      dish_ids: dishIds,
      placement_screens: ['M2-S06', 'M11-S02'],
      placement_label: cleanText(body.placement_label || `Tài trợ nguyên liệu "${ingredient || 'Gia vị'}" trong công thức & giỏ đi chợ`, 180),
      start: cleanText(body.start || new Date().toISOString().slice(0, 10), 16),
      end: cleanText(body.end || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10), 16),
      status: ['active', 'paused'].includes(body.status) ? body.status : 'active',
      weeks: [{ impressions: 0, clicks: 0, add_to_cart: 0 }]
    }
  });
  return changed(created, 'CREATE_FMCG_CAMPAIGN', id, null, created, reasonOf(body, `Tạo chiến dịch FMCG "${brand}"`), 201);
}

export async function updateOrDeleteFmcgCampaign(repo, id, method, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M17' || before.kind !== 'campaign') throw new PolicyError(404, 'Không tìm thấy chiến dịch FMCG');
  if (method === 'DELETE') {
    await ms.remove(id);
    return changed({ deleted: true, id }, 'DELETE_FMCG_CAMPAIGN', id, before, null, reasonOf(body, `Xóa chiến dịch FMCG ${id}`));
  }
  const patch = {};
  if (['active', 'paused'].includes(body.status)) patch.status = body.status;
  if (body.title !== undefined) patch.title = cleanText(body.title, 180) || before.title;
  if (body.end !== undefined) patch.end = cleanText(body.end, 16) || before.end;
  const after = await ms.update(id, patch);
  return changed(after, 'UPDATE_FMCG_CAMPAIGN', id, before, after, reasonOf(body, `Cập nhật chiến dịch FMCG ${id}`));
}

// ── 17. Đợt 13: Internal Ops Support Tickets (SYS/ticket) ────────────────────
export async function listAdminTickets(repo, q) {
  const ms = moduleStore(repo);
  let rows = await ms.list('SYS', 'ticket');
  const status = cleanText(q.get('status') || '', 24);
  if (status && status !== 'all') rows = rows.filter(t => (t.status || 'open') === status);
  rows.sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')));
  return ok({
    total: rows.length,
    open_count: rows.filter(t => (t.status || 'open') === 'open').length,
    items: rows.slice(0, 80)
  });
}

export async function createAdminTicket(repo, actor, body = {}) {
  const subject = cleanText(body.subject || '', 160);
  const detail = cleanText(body.detail || '', 1000);
  if (subject.length < 4) throw new PolicyError(400, 'Tiêu đề phiếu hỗ trợ tối thiểu 4 ký tự');
  const ms = moduleStore(repo);
  const id = `TKT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const created = await ms.insert({
    module: 'SYS', kind: 'ticket', id, ownerId: actor.id, isDemo: false,
    data: {
      subject,
      detail,
      category: ['merchant_support', 'user_issue', 'data_bug', 'payment', 'other'].includes(body.category) ? body.category : 'other',
      priority: ['low', 'medium', 'high'].includes(body.priority) ? body.priority : 'medium',
      status: 'open',
      assignee: cleanText(body.assignee || actor.email || actor.id, 80),
      target_ref: cleanText(body.target_ref || '', 80),
      resolution_note: '',
      created_by: actor.email || actor.id,
      created_at: nowIso,
      updated_at: nowIso
    }
  });
  return changed(created, 'CREATE_OPS_TICKET', id, null, created, reasonOf(body, `Tạo phiếu hỗ trợ vận hành "${subject}"`), 201);
}

export async function updateOrDeleteAdminTicket(repo, actor, id, method, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'SYS' || before.kind !== 'ticket') throw new PolicyError(404, 'Không tìm thấy phiếu hỗ trợ');
  if (method === 'DELETE') {
    await ms.remove(id);
    return changed({ deleted: true, id }, 'DELETE_OPS_TICKET', id, before, null, reasonOf(body, `Xóa phiếu hỗ trợ ${id}`));
  }
  const patch = { updated_at: new Date().toISOString() };
  if (['open', 'in_progress', 'resolved'].includes(body.status)) patch.status = body.status;
  if (['low', 'medium', 'high'].includes(body.priority)) patch.priority = body.priority;
  if (body.assignee !== undefined) patch.assignee = cleanText(body.assignee, 80);
  if (body.resolution_note !== undefined) patch.resolution_note = cleanText(body.resolution_note, 600);
  if (patch.status === 'resolved') patch.resolved_by = actor.email || actor.id;
  const after = await ms.update(id, patch);
  return changed(after, 'UPDATE_OPS_TICKET', id, before, after, reasonOf(body, `Cập nhật phiếu hỗ trợ ${id}`));
}

// ── 18. Đợt 14: Areas CMS (SYS/area) ─────────────────────────────────────────
const ALLERGEN_VOCAB_14 = ['shrimp', 'shellfish', 'shrimp_paste', 'fish', 'egg', 'soy', 'peanut', 'gluten', 'dairy'];
const areaSlug = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'area';

export async function listAdminAreas(repo) {
  const ms = moduleStore(repo);
  const [places, custom] = await Promise.all([repo.listPlaces(), ms.list('SYS', 'area')]);
  const derived = areasFromPlaces(places).map(a => ({ ...a, source: 'verified_places', active: true }));
  const customItems = custom.map(c => ({
    id: c.id,
    slug: c.slug || areaSlug(c.name),
    name: c.name,
    lat: Number(c.lat),
    lng: Number(c.lng),
    radius_m: Number(c.radius_m) || 3000,
    active: c.active !== false,
    note: c.note || '',
    source: 'admin_custom',
    created_at: c.created_at || null
  }));
  return ok({ derived_count: derived.length, custom_count: customItems.length, derived, custom: customItems });
}

export async function createAdminArea(repo, actor, body = {}) {
  const name = cleanText(body.name || '', 120);
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (name.length < 3) throw new PolicyError(400, 'Tên khu vực (vd: P. Thảo Điền, TP. Thủ Đức) tối thiểu 3 ký tự');
  if (!Number.isFinite(lat) || lat < 8 || lat > 24 || !Number.isFinite(lng) || lng < 102 || lng > 110) {
    throw new PolicyError(400, 'Tọa độ phải nằm trong phạm vi Việt Nam (lat 8–24, lng 102–110)');
  }
  const radiusM = Math.max(500, Math.min(25000, Math.round(Number(body.radius_m) || 3000)));
  const ms = moduleStore(repo);
  const slug = areaSlug(name);
  const id = `AREA-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const created = await ms.insert({
    module: 'SYS', kind: 'area', id, ownerId: actor.id, isDemo: false,
    data: {
      slug, name, lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)),
      radius_m: radiusM, active: body.active !== false, note: cleanText(body.note || '', 240),
      created_by: actor.email || actor.id, created_at: new Date().toISOString()
    }
  });
  return changed(created, 'CREATE_AREA', id, null, created, reasonOf(body, `Thêm khu vực phủ sóng "${name}"`), 201);
}

export async function updateOrDeleteAdminArea(repo, id, method, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'SYS' || before.kind !== 'area') throw new PolicyError(404, 'Không tìm thấy khu vực tùy chỉnh');
  if (method === 'DELETE') {
    await ms.remove(id);
    return changed({ deleted: true, id }, 'DELETE_AREA', id, before, null, reasonOf(body, `Xóa khu vực "${before.name}"`));
  }
  const patch = {};
  if (body.name !== undefined) { const n = cleanText(body.name, 120); if (n.length >= 3) { patch.name = n; patch.slug = areaSlug(n); } }
  if (body.lat !== undefined && Number.isFinite(Number(body.lat))) patch.lat = Number(Number(body.lat).toFixed(6));
  if (body.lng !== undefined && Number.isFinite(Number(body.lng))) patch.lng = Number(Number(body.lng).toFixed(6));
  if (body.radius_m !== undefined && Number.isFinite(Number(body.radius_m))) patch.radius_m = Math.max(500, Math.min(25000, Math.round(Number(body.radius_m))));
  if (typeof body.active === 'boolean') patch.active = body.active;
  if (body.note !== undefined) patch.note = cleanText(body.note, 240);
  const after = await ms.update(id, patch);
  return changed(after, 'UPDATE_AREA', id, before, after, reasonOf(body, `Cập nhật khu vực "${after.name}"`));
}

// ── 19. Đợt 14: Custom Lá Guard Allergen Lexicon Rules (SYS/allergen_rule) ───
export async function listAdminAllergenRules(repo, q) {
  const ms = moduleStore(repo);
  const custom = await ms.list('SYS', 'allergen_rule');
  const builtin = ALLERGEN_RULES.map(([re, tags, except], idx) => ({
    id: `BUILTIN-${idx + 1}`,
    pattern: re.source,
    allergen_tags: tags,
    exception: except ? except.source : null,
    builtin: true
  }));
  const testInput = cleanText(q.get('test') || '', 200);
  let testResult = null;
  if (testInput) {
    const matched = new Set(allergensForIngredient(testInput));
    const norm = testInput.normalize('NFC').toLowerCase();
    const customHits = [];
    for (const r of custom) {
      if (r.keyword && norm.includes(String(r.keyword).normalize('NFC').toLowerCase())) {
        (r.allergen_tags || []).forEach(t => matched.add(t));
        customHits.push(r.keyword);
      }
    }
    testResult = { input: testInput, allergen_tags: [...matched].sort(), custom_hits: customHits };
  }
  return ok({ builtin_count: builtin.length, custom_count: custom.length, builtin, custom, test_result: testResult });
}

export async function createAdminAllergenRule(repo, actor, body = {}) {
  const keyword = cleanText(body.keyword || '', 80).normalize('NFC').toLowerCase();
  if (keyword.length < 2) throw new PolicyError(400, 'Từ khóa nguyên liệu tối thiểu 2 ký tự');
  const tags = (Array.isArray(body.allergen_tags) ? body.allergen_tags : []).filter(t => ALLERGEN_VOCAB_14.includes(t));
  if (!tags.length) throw new PolicyError(400, 'Cần chọn ít nhất 1 nhãn dị ứng Lá Guard hợp lệ');
  const ms = moduleStore(repo);
  const existing = (await ms.list('SYS', 'allergen_rule')).find(r => r.keyword === keyword);
  if (existing) throw new PolicyError(409, `Từ khóa "${keyword}" đã có trong từ điển tùy chỉnh`);
  const id = `ALR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const created = await ms.insert({
    module: 'SYS', kind: 'allergen_rule', id, ownerId: actor.id, isDemo: false,
    data: { keyword, allergen_tags: [...new Set(tags)], note: cleanText(body.note || '', 200), created_by: actor.email || actor.id, created_at: new Date().toISOString() }
  });
  return changed(created, 'CREATE_ALLERGEN_RULE', id, null, created, reasonOf(body, `Bổ sung từ khóa Lá Guard "${keyword}" -> ${tags.join(', ')}`), 201);
}

export async function deleteAdminAllergenRule(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'SYS' || before.kind !== 'allergen_rule') throw new PolicyError(404, 'Không tìm thấy quy tắc dị ứng tùy chỉnh');
  await ms.remove(id);
  return changed({ deleted: true, id }, 'DELETE_ALLERGEN_RULE', id, before, null, reasonOf(body, `Xóa quy tắc Lá Guard tùy chỉnh "${before.keyword}"`));
}

// ── 20. Đợt 14: Live Recommendation & Lá Guard Simulator ─────────────────────
export async function simulateAdminRecommender(repo, body = {}) {
  const [dishes, places, campaigns] = await Promise.all([repo.listDishes(), repo.listPlaces(), repo.listCampaigns()]);
  const mode = body.mode === 'cook' ? 'cook' : 'eat_out';
  const mealSlot = ['breakfast', 'lunch', 'snack', 'dinner'].includes(body.meal_slot) ? body.meal_slot : 'lunch';
  const weatherCond = ['rain', 'hot', 'cool', 'any'].includes(body.weather) ? body.weather : 'any';
  const budgetVnd = Math.max(15000, Math.min(5000000, Math.round(Number(body.budget_vnd) || 100000)));
  const radiusM = Math.max(500, Math.min(20000, Math.round(Number(body.radius_m) || 5000)));
  const lat = Number.isFinite(Number(body.lat)) ? Number(body.lat) : 10.9574;
  const lng = Number.isFinite(Number(body.lng)) ? Number(body.lng) : 106.8427;
  const hardAllergies = (Array.isArray(body.hard_allergies) ? body.hard_allergies : []).filter(t => ALLERGEN_VOCAB_14.includes(t));
  const region = ['bac', 'trung', 'nam'].includes(body.region) ? body.region : null;
  const simStore = {
    dishes,
    places,
    campaigns,
    suggestionHistory: [],
    weather: weatherCond === 'any' ? null : { condition: weatherCond, label: weatherCond === 'rain' ? 'Trời mưa' : weatherCond === 'hot' ? 'Nắng nóng' : 'Mát mẻ' },
    userProfile: {
      lat, lng, radius_m: radiusM, budget_vnd: budgetVnd,
      hard_allergies: hardAllergies, disliked_dish_ids: [], disliked_ingredients: [],
      preferred_region: region
    }
  };
  const opts = { mode, meal_slot: mealSlot, budget_vnd: budgetVnd, radius_m: radiusM, lat, lng, ...(region ? { region } : {}) };
  const built = buildCandidates(simStore, opts);
  const today = getTodaySuggestions(simStore, opts);
  const allergenLeaks = built.candidates.filter(c => effectiveAllergens(c.dish).some(t => hardAllergies.includes(t))).length;
  const drinkLeaks = built.candidates.filter(c => c.dish.category === 'drink').length;
  return ok({
    params: { mode, meal_slot: mealSlot, weather: weatherCond, budget_vnd: budgetVnd, radius_m: radiusM, lat, lng, hard_allergies: hardAllergies, region },
    total_dishes_in_db: dishes.length,
    eligible_count: built.candidates.length,
    sponsored_ratio: today.sponsored_ratio,
    latency_ms: today.latency_ms,
    safety_checks: {
      allergen_leaks: allergenLeaks,
      drink_leaks: drinkLeaks,
      sponsored_within_limit: today.sponsored_ratio <= 0.34,
      passed_all: allergenLeaks === 0 && drinkLeaks === 0 && today.sponsored_ratio <= 0.34
    },
    reasons: built.reasons || [],
    top3: today.items,
    top10: built.candidates.slice(0, 10).map((c, idx) => ({
      rank: idx + 1,
      dish_id: c.dish_id,
      name: c.dish.name,
      region: c.dish.region || null,
      price_vnd: c.price_vnd,
      score: c.score,
      allergen_tags: effectiveAllergens(c.dish),
      open_places_count: c.open_places.length,
      nearest_place_name: c.nearest_place?.name || null
    }))
  });
}

// ── 21. Đợt 14: LLM Live Ping & Circuit Breaker Reset ────────────────────────
export async function testAdminLlm() {
  const healthBefore = llmHealth();
  if (!healthBefore.configured) {
    return ok({ ok: false, configured: false, error_code: 'not_configured', message: 'Chưa cấu hình LLM_API_KEY hoặc GEMINI_API_KEY trên server — hệ thống đang chạy bộ xử lý cục bộ an toàn.', health: healthBefore });
  }
  const res = await chatCompletion({
    messages: [{ role: 'user', content: 'Trả lời ngắn gọn 1 từ: OK' }],
    maxTokens: 512,
    temperature: 0,
    timeoutMs: 15000
  });
  return ok({
    ok: Boolean(res.ok),
    configured: true,
    latency_ms: res.latency_ms ?? null,
    model: res.model || healthBefore.model,
    provider: healthBefore.provider,
    reply_preview: res.ok ? cleanText(res.content || '', 80) : null,
    error_code: res.ok ? null : (res.error_code || 'unknown_error'),
    error_detail: res.ok ? null : (res.error_detail || null),
    health: llmHealth()
  });
}

export async function resetAdminLlmBreaker(body = {}) {
  const before = llmHealth();
  resetLlmStatus();
  const after = llmHealth();
  return changed({ reset: true, health: after }, 'RESET_LLM_BREAKER', 'LLM_CLIENT', { failed_calls: before.failed_calls, paused_until: before.paused_until }, { failed_calls: 0, paused_until: null }, reasonOf(body, 'Mở khóa Circuit Breaker & đặt lại bộ đếm LLM'));
}

// ── 22. Đợt 14: Bulk Users Action + Executive Operations Summary ─────────────
export async function bulkUsersAction(repo, actor, body = {}) {
  const action = cleanText(body.action || '', 24);
  if (!['lock', 'unlock', 'revoke_sessions'].includes(action)) {
    throw new PolicyError(400, 'action phải là lock | unlock | revoke_sessions');
  }
  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(x => cleanText(x, 64)).filter(Boolean))].slice(0, 50);
  if (!ids.length) throw new PolicyError(400, 'Cần chọn ít nhất 1 tài khoản');
  const reason = reasonOf(body, `Thao tác hàng loạt (${action}) trên ${ids.length} tài khoản`);
  const ms = moduleStore(repo);
  const allSessions = action === 'revoke_sessions' ? await ms.list('M1', 'session') : [];
  const updated = [];
  const skipped = [];
  for (const id of ids) {
    if (id === actor.id && action === 'lock') { skipped.push({ id, reason: 'Không thể tự khóa tài khoản đang đăng nhập' }); continue; }
    const u = await repo.getUser(id);
    if (!u) { skipped.push({ id, reason: 'Không tìm thấy' }); continue; }
    if (u.role === 'super_admin' && action === 'lock') { skipped.push({ id, reason: 'Không thể khóa Super Admin hàng loạt' }); continue; }
    if (action === 'lock') {
      await repo.setUserLock(id, { reason, by: actor.id });
      updated.push(id);
    } else if (action === 'unlock') {
      await repo.setUserLock(id, null);
      updated.push(id);
    } else if (action === 'revoke_sessions') {
      if (typeof repo.bumpSessionsValidAfter === 'function') {
        await repo.bumpSessionsValidAfter(id).catch(() => {});
      } else if (typeof repo.bumpTokenVersion === 'function') {
        await repo.bumpTokenVersion(id).catch(() => {});
      }
      for (const s of allSessions.filter(x => x.owner_id === id && !x.revoked_at)) {
        await ms.update(s.id, { revoked_at: new Date().toISOString(), revoked_by_admin: actor.id });
      }
      updated.push(id);
    }
  }
  return changed({ action, updated_count: updated.length, updated, skipped }, `BULK_USERS_${action.toUpperCase()}`, `BULK:${updated.length}`, null, { action, ids: updated }, reason);
}

export async function getExecutiveSummary(repo, store = null) {
  const ms = moduleStore(repo);
  const [users, dishes, places, bookings, invoices, tickets, reports, redirectCounts] = await Promise.all([
    repo.listUsersForAdmin(), repo.listDishes(), repo.listPlaces(),
    ms.list('M13', 'booking'), ms.list('M7', 'invoice'), ms.list('SYS', 'ticket'),
    repo.listUserReports(),
    repo.countOrderRedirects ? repo.countOrderRedirects() : Promise.resolve({ total: (store?.orderRedirects || []).length, confirmed: (store?.orderRedirects || []).filter(r => r.confirmed_at || r.loopback_confirmed_eaten).length })
  ]);
  const realUsers = users.filter(u => !u.guest);
  const foodDishes = dishes.filter(d => d.category !== 'drink');
  const withRecipe = foodDishes.filter(d => Array.isArray(d.ingredients) && d.ingredients.length > 0 && Array.isArray(d.steps) && d.steps.length > 0).length;
  const verifiedPlaces = places.filter(p => p.is_verified && p.cms?.status !== 'archived').length;
  const realBookings = bookings.filter(b => !b.is_demo);
  const completedBookings = realBookings.filter(b => b.status === 'completed').length;
  const noShowBookings = realBookings.filter(b => b.status === 'no_show').length;
  const confirmedEats = Number(redirectCounts?.confirmed || 0);
  const redirectsTotal = Number(redirectCounts?.total || 0);
  let realRevenueVnd = 0;
  let sandboxRevenueVnd = 0;
  for (const inv of invoices) {
    const st = String(inv.status || '').toUpperCase();
    const amt = Number(inv.amount_vnd) || 0;
    if (st === 'PAID' || st === 'CONFIRMED') realRevenueVnd += amt;
    else if (st === 'SANDBOX_PAID' || st === 'DEMO_PAID') sandboxRevenueVnd += amt;
  }
  return ok({
    generated_at: new Date().toISOString(),
    users: { total: realUsers.length, locked: realUsers.filter(u => u.locked).length },
    catalog: {
      total_food_dishes: foodDishes.length,
      with_recipe: withRecipe,
      recipe_coverage_pct: foodDishes.length ? Math.round((withRecipe / foodDishes.length) * 100) : 0,
      verified_places: verifiedPlaces,
      total_places: places.length,
      verified_place_pct: places.length ? Math.round((verifiedPlaces / places.length) * 100) : 0
    },
    commerce: {
      bookings_total: realBookings.length,
      bookings_completed: completedBookings,
      bookings_no_show: noShowBookings,
      redirects_total: redirectsTotal,
      redirects_confirmed_eaten: confirmedEats,
      ads_real_revenue_vnd: realRevenueVnd,
      ads_sandbox_revenue_vnd: sandboxRevenueVnd
    },
    operations: {
      open_reports: reports.filter(r => ['pending_review', 'auto_paused'].includes(r.status)).length,
      open_tickets: tickets.filter(t => (t.status || 'open') !== 'resolved').length,
      total_tickets: tickets.length
    }
  });
}

// ── 23. Đợt 15: AI Providers & Models CMS (SYS/llm_provider) ─────────────────
const PROVIDER_TYPE_SET = new Set(LLM_PROVIDER_PRESETS.map(p => p.id));

function validProviderUrl(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s || s.length > 300) return null;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:') return s;
    if (u.protocol === 'http:' && ['localhost', '127.0.0.1', '::1', 'host.docker.internal'].includes(u.hostname)) return s;
    return null;
  } catch {
    return null;
  }
}

function publicLlmProvider(row) {
  if (!row) return null;
  const { api_key_enc, api_key, ...rest } = row;
  return {
    ...rest,
    has_api_key: Boolean(api_key_enc || row.has_api_key),
    api_key_masked: row.api_key_masked || ''
  };
}

export async function hydrateRuntimeLlmFromRepo(repo) {
  try {
    const ms = moduleStore(repo);
    const rows = await ms.list('SYS', 'llm_provider');
    const active = rows.find(r => r.is_active && r.enabled !== false);
    if (active) setRuntimeLlmOverride(active);
    return Boolean(active);
  } catch {
    return false;
  }
}

export async function listAdminLlmProviders(repo) {
  const ms = moduleStore(repo);
  const rows = await ms.list('SYS', 'llm_provider');
  rows.sort((a, b) => Number(Boolean(b.is_active)) - Number(Boolean(a.is_active)) || String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')));
  const health = llmHealth();
  return ok({
    presets: LLM_PROVIDER_PRESETS,
    active_source: health.source || 'env',
    live_health: health,
    total: rows.length,
    items: rows.map(publicLlmProvider)
  });
}

export async function createAdminLlmProvider(repo, actor, body = {}) {
  const providerType = PROVIDER_TYPE_SET.has(body.provider_type) ? body.provider_type : 'custom';
  const preset = LLM_PROVIDER_PRESETS.find(p => p.id === providerType) || LLM_PROVIDER_PRESETS.at(-1);
  const name = cleanText(body.name || preset.label, 120);
  if (name.length < 2) throw new PolicyError(400, 'Tên cấu hình nhà cung cấp AI tối thiểu 2 ký tự');
  const apiFormat = body.api_format === 'anthropic' ? 'anthropic' : (body.api_format === 'openai' ? 'openai' : preset.api_format);
  const baseUrl = validProviderUrl(body.base_url || preset.base_url);
  if (!baseUrl) throw new PolicyError(400, 'Base URL phải là https:// (hoặc http://127.0.0.1 / localhost cho Ollama & ChatGPT Bridge)');
  const model = cleanText(body.model || preset.default_model || '', 120);
  if (model.length < 2) throw new PolicyError(400, 'Cần nhập tên Model AI (vd: gpt-5-mini, gemini-2.5-flash, claude-sonnet-4-20250514)');
  const visionModel = cleanText(body.vision_model ?? preset.default_vision_model ?? '', 120);
  const rawKey = typeof body.api_key === 'string' ? body.api_key.trim() : '';
  if (!rawKey && !preset.key_optional) {
    throw new PolicyError(400, `Nhà cung cấp "${preset.label}" cần nhập API Key / Token`);
  }
  const timeoutMs = Math.max(1000, Math.min(60000, Math.round(Number(body.timeout_ms) || 12000)));
  const maxTokens = Math.max(64, Math.min(8192, Math.round(Number(body.max_tokens) || 1024)));
  const reasoningEffort = ['none', 'minimal', 'low', 'medium', 'high'].includes(body.reasoning_effort) ? body.reasoning_effort : null;
  const note = cleanText(body.note || '', 260);
  const activate = body.activate === true;

  const ms = moduleStore(repo);
  if (activate) {
    const existing = await ms.list('SYS', 'llm_provider');
    for (const r of existing) {
      if (r.is_active) await ms.update(r.id, { is_active: false });
    }
  }
  const id = `LLM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const saved = await ms.insert({
    module: 'SYS', kind: 'llm_provider', id, ownerId: actor.id, isDemo: false,
    data: {
      name,
      provider_type: providerType,
      api_format: apiFormat,
      base_url: baseUrl,
      model,
      vision_model: visionModel,
      api_key_enc: encryptSecret(rawKey),
      api_key_masked: maskSecret(rawKey),
      key_optional: Boolean(preset.key_optional),
      timeout_ms: timeoutMs,
      max_tokens: maxTokens,
      reasoning_effort: reasoningEffort,
      note,
      enabled: body.enabled !== false,
      is_active: activate,
      last_test_ok: null,
      last_test_at: null,
      last_latency_ms: null,
      last_error_code: null,
      created_by: actor.email || actor.id,
      created_at: nowIso,
      updated_at: nowIso
    }
  });
  if (activate && saved.enabled !== false) setRuntimeLlmOverride(saved);
  const pub = publicLlmProvider(saved);
  return changed({ provider: pub, live_health: llmHealth() }, 'CREATE_LLM_PROVIDER', id, null, pub, reasonOf(body, `Thêm cấu hình AI Provider "${name}" (${model})`), 201);
}

export async function updateOrDeleteLlmProvider(repo, id, method, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'SYS' || before.kind !== 'llm_provider') throw new PolicyError(404, 'Không tìm thấy cấu hình nhà cung cấp AI');
  const beforePub = publicLlmProvider(before);
  if (method === 'DELETE') {
    await ms.remove(id);
    if (before.is_active) setRuntimeLlmOverride(null);
    return changed({ deleted: true, id, live_health: llmHealth() }, 'DELETE_LLM_PROVIDER', id, beforePub, null, reasonOf(body, `Xóa cấu hình AI Provider "${before.name}"`));
  }
  const patch = { updated_at: new Date().toISOString() };
  if (body.name !== undefined) { const n = cleanText(body.name, 120); if (n.length >= 2) patch.name = n; }
  if (body.provider_type !== undefined && PROVIDER_TYPE_SET.has(body.provider_type)) patch.provider_type = body.provider_type;
  if (body.api_format === 'openai' || body.api_format === 'anthropic') patch.api_format = body.api_format;
  if (body.base_url !== undefined) {
    const u = validProviderUrl(body.base_url);
    if (!u) throw new PolicyError(400, 'Base URL không hợp lệ (cần https:// hoặc http://localhost)');
    patch.base_url = u;
  }
  if (body.model !== undefined) { const m = cleanText(body.model, 120); if (m.length >= 2) patch.model = m; }
  if (body.vision_model !== undefined) patch.vision_model = cleanText(body.vision_model, 120);
  if (body.timeout_ms !== undefined && Number.isFinite(Number(body.timeout_ms))) patch.timeout_ms = Math.max(1000, Math.min(60000, Math.round(Number(body.timeout_ms))));
  if (body.max_tokens !== undefined && Number.isFinite(Number(body.max_tokens))) patch.max_tokens = Math.max(64, Math.min(8192, Math.round(Number(body.max_tokens))));
  if (body.reasoning_effort !== undefined) patch.reasoning_effort = ['none', 'minimal', 'low', 'medium', 'high'].includes(body.reasoning_effort) ? body.reasoning_effort : null;
  if (body.note !== undefined) patch.note = cleanText(body.note, 260);
  if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
  // Rotate API key only when explicitly provided non-empty (or clear_api_key=true)
  if (body.clear_api_key === true) {
    patch.api_key_enc = '';
    patch.api_key_masked = '';
  } else if (typeof body.api_key === 'string' && body.api_key.trim()) {
    patch.api_key_enc = encryptSecret(body.api_key.trim());
    patch.api_key_masked = maskSecret(body.api_key.trim());
  }
  const after = await ms.update(id, patch);
  if (after.is_active) {
    setRuntimeLlmOverride(after.enabled !== false ? after : null);
  }
  const afterPub = publicLlmProvider(after);
  return changed({ provider: afterPub, live_health: llmHealth() }, 'UPDATE_LLM_PROVIDER', id, beforePub, afterPub, reasonOf(body, `Cập nhật cấu hình AI Provider "${after.name}"`));
}

export async function activateAdminLlmProvider(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const target = await ms.get(id);
  if (!target || target.module !== 'SYS' || target.kind !== 'llm_provider') throw new PolicyError(404, 'Không tìm thấy cấu hình nhà cung cấp AI');
  if (target.enabled === false) throw new PolicyError(400, 'Nhà cung cấp này đang tạm tắt — hãy bật lại trước khi kích hoạt');
  const all = await ms.list('SYS', 'llm_provider');
  for (const r of all) {
    if (r.id !== id && r.is_active) await ms.update(r.id, { is_active: false });
  }
  const after = await ms.update(id, { is_active: true, updated_at: new Date().toISOString() });
  setRuntimeLlmOverride(after);
  const pub = publicLlmProvider(after);
  return changed({ provider: pub, live_health: llmHealth() }, 'ACTIVATE_LLM_PROVIDER', id, { is_active: false }, { is_active: true, model: after.model }, reasonOf(body, `Kích hoạt AI Provider "${after.name}" (${after.model})`));
}

export async function useEnvLlmProvider(repo, body = {}) {
  const ms = moduleStore(repo);
  const all = await ms.list('SYS', 'llm_provider');
  for (const r of all) {
    if (r.is_active) await ms.update(r.id, { is_active: false });
  }
  setRuntimeLlmOverride(null);
  return changed({ active_source: 'env', live_health: llmHealth() }, 'USE_ENV_LLM_PROVIDER', 'LLM_ENV', null, { active_source: 'env' }, reasonOf(body, 'Chuyển LLM về cấu hình biến môi trường server'));
}

export async function testAdminLlmProviderById(repo, id) {
  const ms = moduleStore(repo);
  const target = await ms.get(id);
  if (!target || target.module !== 'SYS' || target.kind !== 'llm_provider') throw new PolicyError(404, 'Không tìm thấy cấu hình nhà cung cấp AI');
  const res = await testProviderConfig(target);
  const nowIso = new Date().toISOString();
  const updated = await ms.update(id, {
    last_test_ok: Boolean(res.ok),
    last_test_at: nowIso,
    last_latency_ms: res.latency_ms ?? null,
    last_error_code: res.ok ? null : (res.error_code || 'unknown_error')
  });
  return ok({
    ok: Boolean(res.ok),
    latency_ms: res.latency_ms ?? null,
    model: res.model || target.model,
    reply_preview: res.ok ? cleanText(res.content || '', 80) : null,
    error_code: res.ok ? null : (res.error_code || 'unknown_error'),
    error_detail: res.ok ? null : (res.error_detail || null),
    http_status: res.status ?? null,
    provider: publicLlmProvider(updated)
  });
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
  m = p.match(/^\/mam\/conversations\/([^/]+)$/);
  if (m && method === 'GET') return getMamConversationDetail(repo, decodeURIComponent(m[1]));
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
  // Đợt 13 routes
  if (p === '/ads' && method === 'POST') return createAdminAdCampaign(repo, actor, body);
  if (p === '/ads/wallets' && method === 'GET') return listAdminAdWallets(repo);
  m = p.match(/^\/ads\/payments\/([^/]+)\/confirm$/);
  if (m && method === 'POST') return confirmAdminAdPayment(repo, actor, decodeURIComponent(m[1]), body);
  m = p.match(/^\/ads\/([^/]+)$/);
  if (m && method === 'PATCH') return updateAdminAdCampaign(repo, decodeURIComponent(m[1]), body);
  if (p === '/ocr-review/test' && method === 'POST') return testAdminMenuOcr(repo, actor, body, store);
  m = p.match(/^\/bookings\/([^/]+)\/status$/);
  if (m && method === 'POST') return updateAdminBookingStatus(repo, actor, decodeURIComponent(m[1]), body);
  if (p === '/glossary' && method === 'GET') return listAdminGlossary(repo, q);
  m = p.match(/^\/glossary\/([^/]+)$/);
  if (m && method === 'PUT') return upsertAdminGlossary(repo, actor, decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteAdminGlossary(repo, decodeURIComponent(m[1]), body);
  if (p === '/notification-templates' && method === 'GET') return listNotificationTemplates(repo);
  if (p === '/notification-templates' && method === 'POST') return createNotificationTemplate(repo, actor, body);
  m = p.match(/^\/notification-templates\/([^/]+)$/);
  if (m && method === 'PATCH') return updateNotificationTemplate(repo, decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteNotificationTemplate(repo, decodeURIComponent(m[1]), body);
  if (p === '/experiments' && method === 'GET') return listAdminExperiments(repo);
  if (p === '/experiments' && method === 'POST') return createAdminExperiment(repo, actor, body);
  m = p.match(/^\/experiments\/([^/]+)$/);
  if (m && (method === 'PATCH' || method === 'DELETE')) return updateOrDeleteExperiment(repo, decodeURIComponent(m[1]), method, body);
  if (p === '/nlu-cases' && method === 'GET') return listAdminNluCases(repo);
  if (p === '/nlu-cases' && method === 'POST') return createAdminNluCase(repo, actor, body);
  m = p.match(/^\/nlu-cases\/([^/]+)$/);
  if (m && method === 'DELETE') return deleteAdminNluCase(repo, decodeURIComponent(m[1]), body);
  if (p === '/fmcg-campaigns' && method === 'GET') return listAdminFmcgCampaigns(repo);
  if (p === '/fmcg-campaigns' && method === 'POST') return createAdminFmcgCampaign(repo, actor, body);
  m = p.match(/^\/fmcg-campaigns\/([^/]+)$/);
  if (m && (method === 'PATCH' || method === 'DELETE')) return updateOrDeleteFmcgCampaign(repo, decodeURIComponent(m[1]), method, body);
  if (p === '/tickets' && method === 'GET') return listAdminTickets(repo, q);
  if (p === '/tickets' && method === 'POST') return createAdminTicket(repo, actor, body);
  m = p.match(/^\/tickets\/([^/]+)$/);
  if (m && (method === 'PATCH' || method === 'DELETE')) return updateOrDeleteAdminTicket(repo, actor, decodeURIComponent(m[1]), method, body);
  // Đợt 14 routes
  if (p === '/areas' && method === 'GET') return listAdminAreas(repo);
  if (p === '/areas' && method === 'POST') return createAdminArea(repo, actor, body);
  m = p.match(/^\/areas\/([^/]+)$/);
  if (m && (method === 'PATCH' || method === 'DELETE')) return updateOrDeleteAdminArea(repo, decodeURIComponent(m[1]), method, body);
  if (p === '/allergen-rules' && method === 'GET') return listAdminAllergenRules(repo, q);
  if (p === '/allergen-rules' && method === 'POST') return createAdminAllergenRule(repo, actor, body);
  m = p.match(/^\/allergen-rules\/([^/]+)$/);
  if (m && method === 'DELETE') return deleteAdminAllergenRule(repo, decodeURIComponent(m[1]), body);
  if (p === '/recommender/simulate' && method === 'POST') return simulateAdminRecommender(repo, body);
  if (p === '/system/test-llm' && method === 'POST') return testAdminLlm();
  if (p === '/system/llm-reset' && method === 'POST') return resetAdminLlmBreaker(body);
  if (p === '/users/bulk' && method === 'POST') return bulkUsersAction(repo, actor, body);
  if (p === '/reports/executive-summary' && method === 'GET') return getExecutiveSummary(repo, store);
  // Đợt 15 AI Providers & Models CMS
  if (p === '/llm-providers' && method === 'GET') return listAdminLlmProviders(repo);
  if (p === '/llm-providers' && method === 'POST') return createAdminLlmProvider(repo, actor, body);
  if (p === '/llm-providers/use-env' && method === 'POST') return useEnvLlmProvider(repo, body);
  m = p.match(/^\/llm-providers\/([^/]+)\/activate$/);
  if (m && method === 'POST') return activateAdminLlmProvider(repo, decodeURIComponent(m[1]), body);
  m = p.match(/^\/llm-providers\/([^/]+)\/test$/);
  if (m && method === 'POST') return testAdminLlmProviderById(repo, decodeURIComponent(m[1]));
  m = p.match(/^\/llm-providers\/([^/]+)$/);
  if (m && (method === 'PATCH' || method === 'DELETE')) return updateOrDeleteLlmProvider(repo, decodeURIComponent(m[1]), method, body);
  return null;
}
