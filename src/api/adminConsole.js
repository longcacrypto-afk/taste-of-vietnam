// =============================================================================
// KHU QUẢN TRỊ — console API (docs/plan/ADMIN_AUDIT.md). Runs inside handleAdminRoute
// (src/api/adminRoutes.js): the caller's role is re-read under the role-grant lock and checked
// against ADMIN_ROUTES (src/services/adminPolicy.js) before anything here runs, and every change
// returns `audit` so its rbac_audit_logs row (who, when, what, before/after, reason) is written
// in the same transaction as the change.
//
//   GET  /admin/stats                         real counts from the DB (no invented figure)
//   GET  /admin/users?q&role&status&limit&offset          (super_admin)
//   POST /admin/users/:id/role   {role, reason}          user|owner|admin or an exact role id
//   POST /admin/users/:id/lock   {reason} · /unlock {reason}
//   GET  /admin/catalog/dishes?q&region&visibility&demo&allergen&limit&offset
//   GET  /admin/dishes/:id/allergens · POST {allergen_tags, reason}   (inferred tags are locked)
//   POST /admin/dishes/:id/visibility {hidden, reason}
//   GET  /admin/catalog/places?q&status&limit&offset · POST /admin/places/:id/visibility {hidden, reason}
//   GET  /admin/claims?status&limit&offset · POST /admin/claims/:id/approve|reject {reason}
//   GET  /admin/demo-data (counts + confirm token) · POST /admin/demo-data/purge (2-step)
// =============================================================================
import crypto from 'node:crypto';
import { PolicyError, ROLES } from '../services/adminPolicy.js';
import { hashPassword, normalizeEmail, normalizePhone } from '../services/authService.js';
import { defaultProfile } from '../services/profileService.js';
import { uploadAdminMedia, listAdminMedia, deleteAdminMedia } from '../services/mediaStore.js';
import { emailResetConfigured } from '../services/passwordReset.js';
import { llmHealth } from '../services/llmClient.js';
import { demoCatalogDishes } from '../data/demoCatalog.js';
import { dishInput, verifyDish } from '../services/dataEntry.js';
import { cleanText } from './router.js';
import { moduleStore } from '../modules/moduleStore.js';
import { DEMO_PURGED_ID } from '../modules/index.js';
import { allergensForIngredient, effectiveAllergens } from '../services/allergenLexicon.js';
import { vnDay } from '../services/mamVision.js';
import { removeVietnameseTones } from '../services/textUtils.js';
import {
  generateAiProposals,
  submitAgentProposal,
  listAiProposals,
  updateAiProposal,
  decideAiProposal,
  importDishesBulk,
  enrichDishWithAi,
  batchApproveAiProposals
} from '../services/adminAiCopilot.js';

const ok = data => ({ status: 200, data });
const changed = (data, action, target, before, after, reason, status = 200) =>
  ({ status, data, audit: { action, target, before: structuredClone(before ?? null), after: structuredClone(after ?? null), reason } });

export const ALLERGEN_VOCAB = ['shrimp', 'shellfish', 'shrimp_paste', 'fish', 'egg', 'soy', 'peanut', 'gluten', 'dairy'];
export const ALLERGEN_VI = { shrimp: 'Tôm', shellfish: 'Hải sản có vỏ', shrimp_paste: 'Mắm tôm/ruốc', fish: 'Cá', egg: 'Trứng',
  soy: 'Đậu nành', peanut: 'Đậu phộng', gluten: 'Gluten', dairy: 'Sữa' };
// Simple roles the owner asked for → the exact M9 role ids (src/services/adminPolicy.js ROLES).
export const SIMPLE_ROLES = { user: 'consumer', owner: 'merchant_owner', admin: 'super_admin' };
export const roleGroup = r => (['content_moderator', 'ops_admin', 'super_admin', 'admin'].includes(r) ? 'admin'
  : ['merchant', 'merchant_owner', 'merchant_staff'].includes(r) ? 'owner' : r === 'guest' ? 'guest' : 'user');
export const DEMO_CONFIRM_TEXT = 'XÓA DỮ LIỆU DEMO';

function reasonOf(body, min = 3) {
  if (typeof body.reason !== 'string' || body.reason.length > 1000) throw new PolicyError(400, 'Cần lý do bằng chữ, tối đa 1000 ký tự');
  const s = cleanText(body.reason, 1000);
  if (s.length < min) throw new PolicyError(400, `Cần nêu lý do (ít nhất ${min} ký tự)`);
  return s;
}
function paging(q, def = 20) {
  const n = (v, d, min, max) => { if (v === null || v === undefined || v === '') return d; const x = Number(v); return Number.isFinite(x) ? Math.min(max, Math.max(min, Math.trunc(x))) : d; };
  return { limit: n(q.get('limit'), def, 1, 100), offset: n(q.get('offset'), 0, 0, 1e6) };
}
const pageOf = (rows, q, def) => { const { limit, offset } = paging(q, def); return { total: rows.length, limit, offset, items: rows.slice(offset, offset + limit) }; };
const fold = s => removeVietnameseTones(String(s || '')).toLowerCase();
const maskPhone = p => (p ? String(p).replace(/^(\+84)(\d{2})\d+(\d{3})$/, '0$2****$3') : null);

// ── stats ────────────────────────────────────────────────────────────────────
async function stats(repo) {
  const ms = moduleStore(repo);
  const [users, dishes, places, campaigns, reports, ocr, convs, sessions, bookings, claims, redirects, aiProposals] = await Promise.all([
    repo.listUsersForAdmin(), repo.listDishes(), repo.listPlaces(), repo.listCampaigns(), repo.listUserReports(), repo.listOcrQueue(),
    ms.list('M3', 'conversation'), ms.list('M3', 'chat_session'), ms.list('M13', 'booking'), ms.list('M6', 'claim'), repo.countOrderRedirects(),
    ms.list('M9', 'ai_proposal')]);
  const real = users.filter(u => !u.guest);
  const byGroup = { user: 0, owner: 0, admin: 0 };
  for (const u of real) byGroup[roleGroup(u.role)] = (byGroup[roleGroup(u.role)] || 0) + 1;
  const food = dishes.filter(d => d.category !== 'drink');
  const today = vnDay();
  const count = (rows, f) => rows.filter(f).length;
  const campaignCounts = {};
  for (const c of campaigns) campaignCounts[c.status] = (campaignCounts[c.status] || 0) + 1;
  return {
    generated_at: new Date().toISOString(),
    users: { total: real.length, guests: users.length - real.length, by_group: byGroup, locked: count(real, u => u.locked_at),
      new_7d: count(real, u => Date.parse(u.created_at) > Date.now() - 7 * 86400000) },
    places: { total: places.length, verified: count(places, p => p.is_verified === true), paused: count(places, p => p.is_open_override === false),
      hidden: count(places, p => p.admin_hidden === true), pending_verification: count(places, p => !p.is_verified && p.cms?.status !== 'archived') },
    dishes: { total: food.length, drinks: dishes.length - food.length, demo: count(dishes, d => d.is_demo === true),
      hidden: count(dishes, d => d.admin_hidden === true), with_recipe: count(food, d => (d.steps || []).length > 0) },
    mam_chat: { conversations: convs.length, user_messages: convs.reduce((n, c) => n + (c.messages || []).filter(m => m.role === 'user').length, 0),
      note: 'Cuộc trò chuyện đã lưu (người dùng có tài khoản/khách có token); chat ẩn danh không lưu nên không đếm.' },
    ai_images: { today: sessions.reduce((n, s) => n + (s.image_day === today ? s.image_count || 0 : 0), 0),
      users_today: count(sessions, s => s.image_day === today && s.image_count > 0), day: today,
      llm_tokens_total: sessions.reduce((n, s) => n + (s.tokens_total || 0), 0),
      note: 'Bộ đếm ảnh chỉ giữ ngày hiện tại (hạn mức theo ngày); token cộng dồn theo phiên chat của từng người.' },
    bookings: { total: count(bookings, b => !b.is_demo), demo: count(bookings, b => b.is_demo), cancelled: count(bookings, b => b.status === 'cancelled' && !b.is_demo) },
    order_redirects: { ...redirects, note: 'Lượt chuyển sang ứng dụng giao hàng/gọi/chỉ đường — không phải đơn đã thanh toán.' },
    ads: { total: campaigns.length, pending_review: campaignCounts.pending_review || 0, active: campaignCounts.active || 0, by_status: campaignCounts },
    claims: { pending_review: count(claims, c => c.status === 'pending_review'), total: claims.length },
    reports: { pending: count(reports, r => ['pending_review', 'auto_paused'].includes(r.status)), total: reports.length },
    ocr: { pending_review: count(ocr, o => o.status === 'pending_review') },
    ai_proposals: { pending_review: count(aiProposals, x => x.status === 'pending_review'), total: aiProposals.length }
  };
}

// ── users ────────────────────────────────────────────────────────────────────
const publicUser = u => ({ id: u.id, role: u.role, group: roleGroup(u.role), guest: !!u.guest, created_at: u.created_at, email: u.email || null,
  phone_masked: maskPhone(u.phone), name: u.name || null, locked: !!u.locked_at, locked_at: u.locked_at || null, locked_reason: u.locked_reason || null });

async function listUsers(repo, q) {
  let rows = await repo.listUsersForAdmin();
  if (q.get('guests') !== 'include') rows = rows.filter(u => !u.guest);
  const role = cleanText(q.get('role') || '', 32);
  if (role) {
    if (!['user', 'owner', 'admin', 'guest'].includes(role) && !ROLES.some(r => r.id === role)) throw new PolicyError(400, 'Vai trò lọc không hợp lệ');
    rows = rows.filter(u => (['user', 'owner', 'admin', 'guest'].includes(role) ? roleGroup(u.role) === role : u.role === role));
  }
  const status = cleanText(q.get('status') || '', 16);
  if (status) {
    if (!['active', 'locked'].includes(status)) throw new PolicyError(400, 'Trạng thái lọc không hợp lệ');
    rows = rows.filter(u => (status === 'locked') === !!u.locked_at);
  }
  const term = cleanText(q.get('q') || '', 80);
  if (term) {
    const t = fold(term), digits = term.replace(/\D/g, '');
    const tail = digits.length >= 9 && digits.startsWith('0') ? digits.slice(1) : digits.length >= 10 && digits.startsWith('84') ? digits.slice(2) : digits;
    rows = rows.filter(u => fold(u.email).includes(t) || fold(u.name).includes(t) || fold(u.id).includes(t) ||
      (tail.length >= 3 && String(u.phone || '').replace(/\D/g, '').endsWith(tail)));
  }
  const p = pageOf(rows.map(publicUser), q, 20);
  return { ...p, users: p.items };
}

async function lastActiveSuperAdmins(repo, exceptId) {
  return (await repo.listUsersForAdmin()).filter(u => u.role === 'super_admin' && !u.locked_at && u.id !== exceptId).length;
}

async function createAdminUser(repo, actor, body) {
  const reason = reasonOf(body, 3);
  const name = cleanText(body.name || '', 80);
  if (name.length < 2) throw new PolicyError(400, 'Vui lòng nhập họ tên (tối thiểu 2 ký tự)');
  const email = body.email ? normalizeEmail(body.email) : null;
  if (body.email && !email) throw new PolicyError(400, 'Địa chỉ email không hợp lệ');
  const phone = body.phone ? normalizePhone(body.phone) : null;
  if (body.phone && !phone) throw new PolicyError(400, 'Số điện thoại Việt Nam không hợp lệ');
  if (!email && !phone) throw new PolicyError(400, 'Cần nhập ít nhất Email hoặc Số điện thoại');
  if (email && await repo.findUserByEmail(email)) throw new PolicyError(409, 'Email này đã tồn tại trong hệ thống');
  if (phone && await repo.findUserByPhone(phone)) throw new PolicyError(409, 'Số điện thoại này đã tồn tại trong hệ thống');

  const rawRole = SIMPLE_ROLES[body.role] || body.role || 'consumer';
  if (!ROLES.some(r => r.id === rawRole)) throw new PolicyError(400, 'Vai trò không hợp lệ');

  const rawPw = typeof body.password === 'string' && body.password.trim()
    ? body.password.trim()
    : `ToV@${crypto.randomBytes(4).toString('hex')}9`;
  if (rawPw.length < 8 || rawPw.length > 128) throw new PolicyError(400, 'Mật khẩu phải từ 8 đến 128 ký tự');

  const id = `usr-${crypto.randomBytes(8).toString('hex')}`;
  const created = await repo.registerPasswordUser({
    id,
    role: rawRole,
    email,
    phone,
    password_hash: hashPassword(rawPw),
    profile: defaultProfile(id, name, phone),
    savedCollections: [{ id: 'col-1', name: 'Món yêu thích', dish_ids: [] }],
    guestId: null
  });
  return changed(
    { created: true, user: publicUser({ ...created, name }), temporary_password: rawPw },
    'CREATE_USER',
    id,
    null,
    { id, role: rawRole, email, phone, name },
    reason,
    201
  );
}

async function userAction(repo, actor, id, action, body) {
  const reason = reasonOf(body);
  const before = await repo.getUser(id);
  if (!before) throw new PolicyError(404, 'Không tìm thấy tài khoản');
  if (before.guest) throw new PolicyError(400, 'Không thao tác trên tài khoản khách');
  const snap = u => ({ id: u.id, role: u.role, locked: !!u.locked_at, locked_reason: u.locked_reason || null });
  if (action === 'role') {
    const role = SIMPLE_ROLES[body.role] || body.role;
    if (typeof role !== 'string' || !ROLES.some(r => r.id === role)) throw new PolicyError(400, 'Vai trò không hợp lệ (user, owner, admin)');
    if (id === actor.id && role !== actor.role) throw new PolicyError(409, 'Không tự đổi vai trò của chính mình');
    if (role === before.role) throw new PolicyError(409, 'Tài khoản đã có vai trò này');
    const after = await repo.assignRole(id, role);
    return changed({ updated: true, user: publicUser({ ...after, ...(await findAdminRow(repo, id)) }) }, 'ASSIGN_ROLE', id, snap(before), snap(after), reason);
  }
  if (action === 'lock') {
    if (id === actor.id) throw new PolicyError(409, 'Không tự khóa tài khoản của chính mình');
    if (before.locked_at) throw new PolicyError(409, 'Tài khoản đã bị khóa');
    if (before.role === 'super_admin' && await lastActiveSuperAdmins(repo, id) < 1) throw new PolicyError(409, 'Không thể khóa quản trị viên cấp cao cuối cùng');
    const after = await repo.setUserLock(id, { reason, by: actor.id });
    return changed({ updated: true, user: publicUser({ ...(await findAdminRow(repo, id)) }) }, 'LOCK_USER', id, snap(before), snap(after), reason);
  }
  if (action === 'reset-password') {
    const rawPw = typeof body.new_password === 'string' && body.new_password.trim()
      ? body.new_password.trim()
      : `ToV@${crypto.randomBytes(4).toString('hex')}9`;
    if (rawPw.length < 8 || rawPw.length > 128) throw new PolicyError(400, 'Mật khẩu mới phải từ 8 đến 128 ký tự');
    await repo.setUserPassword(id, hashPassword(rawPw));
    const nextProfile = { ...(before.profile || {}), sessions_valid_after: Date.now() };
    await repo.saveProfile(id, nextProfile);
    return changed(
      { updated: true, user_id: id, temporary_password: rawPw, sessions_revoked: true },
      'RESET_USER_PASSWORD',
      id,
      snap(before),
      { ...snap(before), password_reset: true },
      reason
    );
  }
  if (!before.locked_at) throw new PolicyError(409, 'Tài khoản đang không bị khóa');
  const after = await repo.setUserLock(id, null);
  return changed({ updated: true, user: publicUser({ ...(await findAdminRow(repo, id)) }) }, 'UNLOCK_USER', id, snap(before), snap(after), reason);
}
const findAdminRow = async (repo, id) => (await repo.listUsersForAdmin()).find(u => u.id === id) || {};

// ── dishes ───────────────────────────────────────────────────────────────────
/** Why each tag is implied: the dish name and recipe/main ingredient names (allergenLexicon). */
export function allergenReasons(dish) {
  const because = {};
  const add = (tag, why) => { (because[tag] ||= []).includes(why) || because[tag].push(why); };
  if (dish?.name) allergensForIngredient(dish.name).forEach(t => add(t, 'tên món "' + dish.name + '"'));
  for (const i of Array.isArray(dish?.ingredients) ? dish.ingredients : []) {
    const n = typeof i === 'string' ? i : i?.name;
    if (n) allergensForIngredient(n).forEach(t => add(t, 'nguyên liệu "' + n + '"'));
  }
  return because;
}
function dishAllergenView(d) {
  const because = allergenReasons(d);
  const tags = effectiveAllergens(d);
  return { id: d.id, name: d.name, allergen_tags: tags, locked: Object.keys(because).sort(),
    because, missing: Object.keys(because).filter(t => !tags.includes(t)), vocabulary: ALLERGEN_VOCAB, labels: ALLERGEN_VI };
}
const REGION_KEYS = { bac: ['bac', 'miền bắc', 'mien bac'], trung: ['trung', 'miền trung', 'mien trung'], nam: ['nam', 'miền nam', 'mien nam'] };
const dishRow = d => ({ id: d.id, name: d.name, region: d.region || null, category: d.category || 'dish', img_key: d.img_key || null,
  allergen_tags: effectiveAllergens(d), calories: d.calories ?? null, ref_price: d.ref_price ?? null, is_demo: d.is_demo === true,
  hidden: d.admin_hidden === true, has_embedding: d.has_embedding === true, cms_status: d.cms?.status || null, safety_status: d.safety_status || null, has_recipe: (d.steps || []).length > 0 });

async function listDishes(repo, q) {
  let rows = await repo.listDishes();
  const term = cleanText(q.get('q') || '', 80);
  if (term) { const t = fold(term); rows = rows.filter(d => fold(d.name).includes(t) || fold(d.id).includes(t)); }
  const region = cleanText(q.get('region') || '', 16);
  if (region) {
    if (!REGION_KEYS[region]) throw new PolicyError(400, 'Vùng miền lọc không hợp lệ');
    rows = rows.filter(d => REGION_KEYS[region].includes(String(d.region || '').toLowerCase()));
  }
  const vis = cleanText(q.get('visibility') || '', 16);
  if (vis) {
    if (!['visible', 'hidden'].includes(vis)) throw new PolicyError(400, 'Lọc hiển thị không hợp lệ');
    rows = rows.filter(d => (vis === 'hidden') === (d.admin_hidden === true));
  }
  const demo = cleanText(q.get('demo') || '', 8);
  if (demo) {
    if (!['demo', 'real'].includes(demo)) throw new PolicyError(400, 'Lọc dữ liệu demo không hợp lệ');
    rows = rows.filter(d => (demo === 'demo') === (d.is_demo === true));
  }
  const allergen = cleanText(q.get('allergen') || '', 20);
  if (allergen) {
    if (!ALLERGEN_VOCAB.includes(allergen)) throw new PolicyError(400, 'Nhãn dị ứng lọc không hợp lệ');
    rows = rows.filter(d => effectiveAllergens(d).includes(allergen));
  }
  const kind = cleanText(q.get('category') || '', 8);
  if (kind) rows = rows.filter(d => (kind === 'drink') === (d.category === 'drink'));
  const p = pageOf(rows.map(dishRow), q, 20);
  return { ...p, dishes: p.items, labels: ALLERGEN_VI };
}

async function dishVisibility(repo, id, body) {
  const reason = reasonOf(body);
  if (typeof body.hidden !== 'boolean') throw new PolicyError(400, 'Cần hidden true/false');
  const before = await repo.getDish(id);
  if (!before) throw new PolicyError(404, 'Không tìm thấy món');
  if ((before.admin_hidden === true) === body.hidden) throw new PolicyError(409, body.hidden ? 'Món đã đang ẩn' : 'Món đang hiển thị');
  const after = await repo.setDishHidden(id, body.hidden);
  return changed({ dish: dishRow(after) }, body.hidden ? 'HIDE_DISH' : 'SHOW_DISH', id, { hidden: before.admin_hidden === true },
    { hidden: after.admin_hidden === true }, reason);
}

/** Catalogue-wide re-run of the allergen audit (same rule as scripts/audit-allergens.mjs: name + ingredients). */
async function catalogueAllergenAudit(repo) {
  const dishes = await repo.listDishes();
  const missing = [];
  for (const d of dishes) {
    // repository rows are already widened; compare against the raw declared list when the repo keeps it
    const declared = Array.isArray(d.allergen_tags) ? d.allergen_tags : [];
    const need = Object.keys(allergenReasons(d)).filter(t => !declared.includes(t));
    if (need.length) missing.push({ id: d.id, name: d.name, missing: need });
  }
  return { checked: dishes.length, missing_count: missing.length, missing: missing.slice(0, 20), ran_at: new Date().toISOString() };
}

async function dishAllergens(repo, id, body) {
  const before = await repo.getDish(id);
  if (!before) throw new PolicyError(404, 'Không tìm thấy món');
  const reason = reasonOf(body, 5);
  if (!Array.isArray(body.allergen_tags) || body.allergen_tags.length > ALLERGEN_VOCAB.length) throw new PolicyError(400, 'Cần danh sách nhãn dị ứng');
  const next = [...new Set(body.allergen_tags.map(t => cleanText(t, 20)))];
  const unknown = next.filter(t => !ALLERGEN_VOCAB.includes(t));
  if (unknown.length) throw new PolicyError(400, 'Nhãn dị ứng không hợp lệ: ' + unknown.join(', '));
  const view = dishAllergenView(before);
  // AGENTS.md rule 4: a tag the dish's own name/ingredients imply can never be removed.
  const blocked = view.locked.filter(t => !next.includes(t));
  if (blocked.length) {
    return { status: 422, data: { error: 'Không thể bỏ nhãn dị ứng mà tên món/nguyên liệu suy ra được: ' +
      blocked.map(t => `${ALLERGEN_VI[t] || t} (${view.because[t].join(', ')})`).join('; '), code: 'allergen_locked',
      blocked: blocked.map(t => ({ tag: t, label: ALLERGEN_VI[t] || t, because: view.because[t] })) } };
  }
  const prev = view.allergen_tags;
  if (prev.length === next.length && prev.every(t => next.includes(t))) throw new PolicyError(409, 'Nhãn dị ứng không thay đổi');
  // Keep the old order, append new tags (same style as migration 019).
  const ordered = [...prev.filter(t => next.includes(t)), ...next.filter(t => !prev.includes(t))];
  const after = await repo.updateDish(id, { allergen_tags: ordered });
  const removed = prev.filter(t => !ordered.includes(t)), added = ordered.filter(t => !prev.includes(t));
  const audit = await catalogueAllergenAudit(repo);
  return changed({ dish: dishAllergenView(after), added, removed, audit,
    note: removed.length ? 'Đã bỏ nhãn không suy ra được từ tên món/nguyên liệu — đã ghi lý do vào nhật ký.' : null },
  'UPDATE_DISH_ALLERGENS', id, { allergen_tags: prev }, { allergen_tags: effectiveAllergens(after), added, removed }, reason);
}

// ── places ───────────────────────────────────────────────────────────────────
const placeStatus = p => (p.admin_hidden === true ? 'hidden' : p.cms?.status === 'archived' ? 'archived' : p.is_open_override === false ? 'paused'
  : p.is_verified === true ? 'verified' : 'pending');
const placeRow = p => ({ id: p.id, name: p.name, address: p.address || '', status: placeStatus(p), hidden: p.admin_hidden === true,
  is_verified: p.is_verified === true, paused: p.is_open_override === false, report_count: p.closed_report_count || 0,
  menu_count: (p.menu || []).length, img_key: p.img_key || null, lat: p.lat ?? null, lng: p.lng ?? null });

async function listPlaces(repo, q) {
  let rows = (await repo.listPlaces()).map(placeRow);
  const term = cleanText(q.get('q') || '', 80);
  if (term) { const t = fold(term); rows = rows.filter(p => fold(p.name).includes(t) || fold(p.address).includes(t) || fold(p.id).includes(t)); }
  const status = cleanText(q.get('status') || '', 16);
  if (status) {
    if (!['verified', 'pending', 'paused', 'hidden', 'archived'].includes(status)) throw new PolicyError(400, 'Trạng thái lọc không hợp lệ');
    rows = rows.filter(p => p.status === status);
  }
  const p = pageOf(rows, q, 20);
  return { ...p, places: p.items };
}

async function placeVisibility(repo, id, body) {
  const reason = reasonOf(body);
  if (typeof body.hidden !== 'boolean') throw new PolicyError(400, 'Cần hidden true/false');
  await repo.lockPlace(id);
  const before = await repo.getPlace(id);
  if (!before) throw new PolicyError(404, 'Không tìm thấy quán');
  if ((before.admin_hidden === true) === body.hidden) throw new PolicyError(409, body.hidden ? 'Quán đã đang ẩn' : 'Quán đang hiển thị');
  const after = await repo.setPlaceHidden(id, body.hidden);
  return changed({ place: placeRow(after) }, body.hidden ? 'HIDE_PLACE' : 'SHOW_PLACE', id, { hidden: before.admin_hidden === true },
    { hidden: after.admin_hidden === true }, reason);
}

// ── merchant claims (M6 records; the decision itself is M6's own route, audited here) ──
async function m6Claims(repo, actor, store, method, sub, q, body) {
  const m6 = (await import('../modules/m6.js')).default;
  const ctx = { repo, ms: moduleStore(repo), store, authUser: actor, userId: actor.id, profile: actor.profile, method,
    pathname: '/api/v1/merchant' + sub, searchParams: q, body,
    util: { cleanText, cleanNumber: v => Number(v), cleanList: v => (Array.isArray(v) ? v : []),
      unauthorized: () => ({ status: 401, data: { error: 'Cần đăng nhập' } }), bad: error => ({ status: 400, data: { error } }),
      notFound: (error = 'Không tìm thấy') => ({ status: 404, data: { error } }), forbidden: (error = 'Không có quyền') => ({ status: 403, data: { error } }) } };
  return m6.route(ctx);
}
async function listClaims(repo, actor, store, q) {
  const status = cleanText(q.get('status') || 'pending_review', 20);
  if (!['pending_review', 'approved', 'rejected', 'all'].includes(status)) throw new PolicyError(400, 'Trạng thái lọc không hợp lệ');
  const r = await m6Claims(repo, actor, store, 'GET', '/admin/claims', new URLSearchParams({ status }), {});
  if (r.status !== 200) return r;
  let rows = r.data.items || [];
  const term = cleanText(q.get('q') || '', 80);
  if (term) { const t = fold(term); rows = rows.filter(c => fold(c.place_name).includes(t) || fold(c.claimant?.name).includes(t) || fold(c.place_id).includes(t)); }
  rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const p = pageOf(rows, q, 20);
  return ok({ ...p, claims: p.items, status });
}
async function claimDecision(repo, actor, store, id, decision, body) {
  const reason = reasonOf(body, decision === 'reject' ? 3 : 3);
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  const r = await m6Claims(repo, actor, store, 'POST', `/admin/claims/${encodeURIComponent(id)}/${decision}`, new URLSearchParams(), { reason });
  if (r.status !== 200) return r;
  const c = r.data.claim;
  return { ...changed(r.data, decision === 'approve' ? 'APPROVE_CLAIM' : 'REJECT_CLAIM', id,
    before ? { status: before.status, place_id: before.place_id, owner_id: before.owner_id } : null,
    { status: c.status, place_id: c.place_id, owner_id: c.owner_id, membership_id: c.membership_id || null }, reason) };
}

// ── demo data clean-up (2 steps: counts + signed token, then typed phrase) ───
const DEMO_SECRET = crypto.randomBytes(32);
const DEMO_TTL_MS = 10 * 60 * 1000;
const sign = s => crypto.createHmac('sha256', DEMO_SECRET).update(s).digest('base64url');
export function demoToken(actorId, counts, now = Date.now()) {
  const payload = `${actorId}.${now + DEMO_TTL_MS}.${counts.dishes}.${counts.place_dishes}.${counts.module_records}`;
  return Buffer.from(payload).toString('base64url') + '.' + sign(payload);
}
function checkDemoToken(token, actorId, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 400 || !token.includes('.')) return false;
  const [b64, mac] = token.split('.');
  let payload; try { payload = Buffer.from(b64, 'base64url').toString(); } catch { return false; }
  const expect = sign(payload);
  if (mac.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return false;
  const [who, exp] = payload.split('.');
  return who === actorId && Number(exp) > now;
}
async function demoInfo(repo, actor) {
  const counts = await repo.demoDataCounts();
  const purged = await moduleStore(repo).get(DEMO_PURGED_ID);
  return ok({ counts, total: counts.dishes + counts.place_dishes + counts.module_records, confirm_text: DEMO_CONFIRM_TEXT,
    confirm_token: demoToken(actor.id, counts), expires_in_s: DEMO_TTL_MS / 1000, purged_at: purged?.purged_at || null,
    env_note: 'Sau khi dọn: module demo không tự tạo lại (đã ghi dấu). Catalogue demo chỉ nạp lại khi bảng món trống; nên đặt SEED_DEMO_CATALOG=false và SEED_DEMO_MODULES=false trên Render.' });
}
async function demoPurge(repo, actor, body) {
  const reason = reasonOf(body, 5);
  if (!checkDemoToken(body.confirm_token, actor.id)) throw new PolicyError(409, 'Mã xác nhận bước 1 không hợp lệ hoặc đã hết hạn — mở lại bước 1');
  if (cleanText(body.confirm_text, 40) !== DEMO_CONFIRM_TEXT) throw new PolicyError(400, `Gõ đúng "${DEMO_CONFIRM_TEXT}" để xác nhận`);
  const before = await repo.demoDataCounts();
  const removed = await repo.purgeDemoData();
  const ms = moduleStore(repo);
  const at = new Date().toISOString();
  if (await ms.get(DEMO_PURGED_ID)) await ms.update(DEMO_PURGED_ID, { purged_at: at, purged_by: actor.id });
  else await ms.insert({ module: 'SYS', kind: 'setting', id: DEMO_PURGED_ID, data: { purged_at: at, purged_by: actor.id }, isDemo: false });
  return changed({ removed, after: await repo.demoDataCounts() }, 'PURGE_DEMO_DATA', 'is_demo', before, removed, reason);
}

async function systemHealth(repo) {
  const ms = moduleStore(repo);
  const [users, dishes, places, auditLogs, mediaRows, aiProposals] = await Promise.all([
    repo.listUsersForAdmin(),
    repo.listDishes(),
    repo.listPlaces(),
    repo.listAudit(500),
    ms.list('M9', 'media'),
    ms.list('M9', 'ai_proposal')
  ]);
  let pgVersion = null;
  let migrationsApplied = null;
  if (repo.kind === 'postgres' && repo.pool) {
    try {
      const vRes = await repo.pool.query('SELECT version() AS v');
      pgVersion = String(vRes.rows[0]?.v || '').split(' ').slice(0, 2).join(' ');
      const mRes = await repo.pool.query('SELECT COUNT(*)::int AS n FROM schema_migrations');
      migrationsApplied = mRes.rows[0]?.n ?? null;
    } catch {
      // ignore optional introspection errors
    }
  }
  const llm = llmHealth();
  return ok({
    timestamp: new Date().toISOString(),
    node_version: process.version,
    environment: process.env.NODE_ENV || 'development',
    uptime_seconds: Math.floor(process.uptime()),
    database: {
      storage: repo.kind || 'memory',
      postgres_connected: repo.kind === 'postgres',
      pg_version: pgVersion,
      migrations_applied: migrationsApplied
    },
    counts: {
      users_real: users.filter(u => !u.guest).length,
      users_guest: users.filter(u => u.guest).length,
      dishes: dishes.length,
      places: places.length,
      media_uploads: mediaRows.length,
      ai_proposals: aiProposals.length,
      audit_logs: auditLogs.length
    },
    security: {
      password_scrypt: true,
      login_rate_limit: true,
      otp_sandbox: String(process.env.OTP_SANDBOX || '').trim().toLowerCase() === 'true',
      sms_otp_configured: Boolean(process.env.SMS_API_KEY && process.env.SMS_SECRET_KEY),
      email_reset_configured: emailResetConfigured(),
      payments_sandbox: String(process.env.PAYMENTS_SANDBOX || '').trim().toLowerCase() === 'true',
      llm_configured: llm.configured,
      llm_model: llm.model
    }
  });
}

async function systemBackup(repo) {
  const ms = moduleStore(repo);
  const [dishes, places, campaigns, recipes, aiProposals] = await Promise.all([
    repo.listDishes(),
    repo.listPlaces(),
    repo.listCampaigns(),
    repo.listRecipes(),
    ms.list('M9', 'ai_proposal')
  ]);
  return ok({
    exported_at: new Date().toISOString(),
    format_version: 'tov-backup-v1',
    storage: repo.kind || 'memory',
    counts: {
      dishes: dishes.length,
      places: places.length,
      campaigns: campaigns.length,
      community_recipes: recipes.length,
      ai_proposals: aiProposals.length
    },
    data: { dishes, places, campaigns, community_recipes: recipes, ai_proposals: aiProposals }
  });
}

async function importStarterCatalog(repo, actor, body = {}) {
  const limit = Math.max(1, Math.min(60, Math.round(Number(body.limit) || 30)));
  const existing = await repo.listDishes();
  const existingNames = new Set(existing.map(d => fold(d.name)));
  const pool = demoCatalogDishes().filter(d => d.category !== 'drink' && !existingNames.has(fold(d.name))).slice(0, limit);

  const created = [];
  for (const item of pool) {
    const inferred = effectiveAllergens(item);
    const d = dishInput({
      name: item.name,
      region: item.region || 'Miền Nam',
      ref_price: item.ref_price ?? 45000,
      calories: item.calories ?? 450,
      prep_minutes: item.prep_minutes ?? 25,
      spice_level: item.spice_level ?? 1,
      meal_slots: item.meal_slots?.length ? item.meal_slots : ['lunch', 'dinner'],
      description: item.description || `${item.name} — ẩm thực Việt chuẩn vị.`,
      allergen_tags: inferred,
      diet_flags: item.diet_flags || [],
      tags: item.tags || [],
      weather_fit: item.weather_fit || ['any'],
      ingredients: (item.ingredients || []).map(i => ({
        name: i.name || String(i),
        amount: i.amount === null || i.amount === undefined || i.amount === '' ? 0 : Number(i.amount),
        unit: i.unit || (i.amount == null ? 'vừa đủ' : 'g')
      })),
      steps: (item.steps || []).map((s, idx) => ({
        step: idx + 1,
        title: s.title || s.text || `Bước ${idx + 1}`,
        text: s.text || s.title || `Chế biến bước ${idx + 1}`,
        duration_min: Number(s.duration_min) || 5
      })),
      ...(item.img_key ? {
        img_key: item.img_key,
        image_source: { author: 'Taste of Vietnam Editorial', url: '', license: 'Nội bộ Taste of Vietnam' }
      } : {}),
      source: { author: 'Bộ món Việt chuẩn Taste of Vietnam', url: '', license: 'Nội bộ Taste of Vietnam' }
    });
    // Preserve accurate market cost, servings, soup flag & difficulty for M11 Weekly Meal Plan
    if (Number.isFinite(Number(item.market_cost_base)) && Number(item.market_cost_base) > 0) {
      d.market_cost_base = Math.round(Number(item.market_cost_base));
    } else if (Number.isFinite(Number(item.ref_price)) && Number(item.ref_price) > 0) {
      d.market_cost_base = Math.round(Number(item.ref_price) * 1.15);
    }
    if (Number.isFinite(Number(item.base_servings)) && Number(item.base_servings) > 0) {
      d.base_servings = Math.round(Number(item.base_servings));
    }
    if (typeof item.is_soup === 'boolean') d.is_soup = item.is_soup;
    if (item.difficulty) d.difficulty = item.difficulty;
    if (item.macros) d.macros = item.macros;
    // Explicitly real non-demo curated dish
    d.is_demo = false;
    await repo.createDish(d);
    let saved = await repo.getDish(d.id);
    await repo.saveContentVersion('dish', saved.id, saved.cms.version, saved);
    let verified = verifyDish(structuredClone(saved), actor, {
      allergen_verified: true,
      diet_verified: true,
      evidence: 'Nạp bộ món Việt chuẩn có kiểm tra Lá Guard từ Admin CMS'
    });
    verified = { ...verified, cms: { ...verified.cms, status: 'published', version: verified.cms.version + 1 } };
    await repo.updateDish(saved.id, { cms: verified.cms, safety_status: verified.safety_status });
    saved = await repo.getDish(saved.id);
    await repo.saveContentVersion('dish', saved.id, saved.cms.version, saved);
    created.push({ id: saved.id, name: saved.name, region: saved.region });
  }

  return changed(
    { imported: created.length, skipped_existing: limit - created.length, items: created },
    'IMPORT_STARTER_CATALOG',
    'dishes',
    { dishes_before: existing.length },
    { imported: created.length, dishes_after: existing.length + created.length },
    typeof body.reason === 'string' && body.reason.trim().length >= 3 ? cleanText(body.reason, 500) : `Nạp ${created.length} món Việt chuẩn vào CSDL thật`
  );
}

async function listAdminCollections(repo) {
  const rows = (await moduleStore(repo).list('W', 'collection')).sort((a, b) => (a.sort || 0) - (b.sort || 0));
  return ok({ total: rows.length, items: rows });
}

async function createAdminCollection(repo, actor, body = {}) {
  const title = cleanText(body.title || '', 120);
  if (title.length < 3) throw new PolicyError(400, 'Cần tiêu đề bộ sưu tập (tối thiểu 3 ký tự)');
  const slug = cleanText(body.slug || '', 80) || removeVietnameseTones(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || `col-${Date.now()}`;
  const dishIds = Array.isArray(body.dish_ids) ? [...new Set(body.dish_ids.map(x => cleanText(x, 40)).filter(Boolean))].slice(0, 30) : [];
  if (!dishIds.length) throw new PolicyError(400, 'Bộ sưu tập cần ít nhất 1 món ăn');
  const id = `W-COL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const data = {
    slug,
    title,
    description: cleanText(body.description || '', 400),
    region: ['bac', 'trung', 'nam', 'toan_quoc'].includes(body.region) ? body.region : 'toan_quoc',
    tags: Array.isArray(body.tags) ? body.tags.map(t => cleanText(t, 32)).filter(Boolean).slice(0, 6) : ['Biên tập'],
    img_key: cleanText(body.img_key || '', 512) || '298',
    sort: Number.isFinite(Number(body.sort)) ? Math.round(Number(body.sort)) : 10,
    dish_ids: dishIds,
    published: body.published !== false,
    story_id: null
  };
  const created = await moduleStore(repo).insert({ module: 'W', kind: 'collection', id, ownerId: actor.id, isDemo: false, data });
  return changed(created, 'CREATE_COLLECTION', id, null, created, cleanText(body.reason || `Tạo bộ sưu tập "${title}"`, 300), 201);
}

async function updateAdminCollection(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'W' || before.kind !== 'collection') throw new PolicyError(404, 'Không tìm thấy bộ sưu tập');
  const patch = {};
  if (body.title !== undefined) {
    const t = cleanText(body.title, 120);
    if (t.length < 3) throw new PolicyError(400, 'Tiêu đề tối thiểu 3 ký tự');
    patch.title = t;
  }
  if (body.description !== undefined) patch.description = cleanText(body.description, 400);
  if (body.region !== undefined && ['bac', 'trung', 'nam', 'toan_quoc'].includes(body.region)) patch.region = body.region;
  if (body.img_key !== undefined) patch.img_key = cleanText(body.img_key, 512);
  if (body.sort !== undefined && Number.isFinite(Number(body.sort))) patch.sort = Math.round(Number(body.sort));
  if (Array.isArray(body.dish_ids)) {
    const ids = [...new Set(body.dish_ids.map(x => cleanText(x, 40)).filter(Boolean))].slice(0, 30);
    if (!ids.length) throw new PolicyError(400, 'Bộ sưu tập cần ít nhất 1 món ăn');
    patch.dish_ids = ids;
  }
  if (Array.isArray(body.tags)) patch.tags = body.tags.map(t => cleanText(t, 32)).filter(Boolean).slice(0, 6);
  if (typeof body.published === 'boolean') patch.published = body.published;
  const after = await ms.update(id, patch);
  return changed(after, 'UPDATE_COLLECTION', id, before, after, cleanText(body.reason || `Cập nhật bộ sưu tập "${after.title}"`, 300));
}

async function deleteAdminCollection(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'W' || before.kind !== 'collection') throw new PolicyError(404, 'Không tìm thấy bộ sưu tập');
  await ms.remove(id);
  return changed({ deleted: true, id }, 'DELETE_COLLECTION', id, before, null, cleanText(body.reason || `Xóa bộ sưu tập "${before.title}"`, 300));
}

/** null when the path is not a console route (handleAdminRoute keeps dispatching). */
export async function handleAdminConsole(repo, actor, method, path, q, body, store) {
  const p = path.slice('/api/v1/admin'.length);
  if (p === '/stats' && method === 'GET') return ok(await stats(repo));
  if (p === '/users' && method === 'GET') return ok(await listUsers(repo, q));
  if (p === '/users' && method === 'POST') return createAdminUser(repo, actor, body);
  if (p === '/media' && method === 'GET') return listAdminMedia(repo);
  if (p === '/media/upload' && method === 'POST') return uploadAdminMedia(repo, actor, body);
  let mediaDel = p.match(/^\/media\/([^/]+)$/);
  if (mediaDel && method === 'DELETE') return deleteAdminMedia(repo, actor, decodeURIComponent(mediaDel[1]), body);
  if (p === '/system/health' && method === 'GET') return systemHealth(repo);
  if (p === '/system/backup' && method === 'GET') return systemBackup(repo);
  if (p === '/catalog/import-starter' && method === 'POST') return importStarterCatalog(repo, actor, body);
  if (p === '/collections' && method === 'GET') return listAdminCollections(repo);
  if (p === '/collections' && method === 'POST') return createAdminCollection(repo, actor, body);
  let colMatch = p.match(/^\/collections\/([^/]+)$/);
  if (colMatch && method === 'PATCH') return updateAdminCollection(repo, decodeURIComponent(colMatch[1]), body);
  if (colMatch && method === 'DELETE') return deleteAdminCollection(repo, decodeURIComponent(colMatch[1]), body);
  let m = p.match(/^\/users\/([^/]+)\/(role|lock|unlock|reset-password)$/);
  if (m && method === 'POST') return userAction(repo, actor, decodeURIComponent(m[1]), m[2], body);
  if (p === '/catalog/dishes' && method === 'GET') return ok(await listDishes(repo, q));
  m = p.match(/^\/dishes\/([^/]+)\/(visibility|allergens)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (m[2] === 'allergens' && method === 'GET') {
      const d = await repo.getDish(id);
      if (!d) throw new PolicyError(404, 'Không tìm thấy món');
      return ok({ dish: dishAllergenView(d) });
    }
    if (method === 'POST') return m[2] === 'visibility' ? dishVisibility(repo, id, body) : dishAllergens(repo, id, body);
  }
  if (p === '/catalog/places' && method === 'GET') return ok(await listPlaces(repo, q));
  m = p.match(/^\/places\/([^/]+)\/visibility$/);
  if (m && method === 'POST') return placeVisibility(repo, decodeURIComponent(m[1]), body);
  if (p === '/claims' && method === 'GET') return listClaims(repo, actor, store, q);
  m = p.match(/^\/claims\/([^/]+)\/(approve|reject)$/);
  if (m && method === 'POST') return claimDecision(repo, actor, store, decodeURIComponent(m[1]), m[2], body);
  if (p === '/demo-data' && method === 'GET') return demoInfo(repo, actor);
  if (p === '/demo-data/purge' && method === 'POST') return demoPurge(repo, actor, body);
  // AI Data Copilot & Bulk Dish Import
  if (p === '/dishes/import' && method === 'POST') return importDishesBulk(repo, actor, body);
  if (p === '/ai-proposals' && method === 'GET') return ok(await listAiProposals(repo, q));
  if (p === '/ai-proposals' && method === 'POST') {
    const out = await submitAgentProposal(repo, actor, body);
    return {
      status: 201,
      data: out,
      audit: { action: 'CREATE_AI_PROPOSAL', target: out.proposal?.id || 'ai_proposal', after: { entity_type: out.proposal?.entity_type, source: out.proposal?.source }, reason: 'Đề xuất AI mới từ Agent' }
    };
  }
  if (p === '/ai-proposals/generate' && method === 'POST') {
    const out = await generateAiProposals(repo, actor, body);
    return {
      status: 201,
      data: out,
      audit: { action: 'GENERATE_AI_PROPOSALS', target: 'ai_proposals', after: { count: out.count, entity_type: body.entity_type || 'dish' }, reason: cleanText(body.topic, 120) || 'Tạo đề xuất AI' }
    };
  }
  if (p === '/ai-proposals/enrich-dish' && method === 'POST') {
    const out = await enrichDishWithAi(repo, actor, body);
    return {
      ...out,
      audit: { action: 'ENRICH_DISH_AI', target: out.data?.proposal?.id || body.dish_id || 'dish_update', after: { dish_id: body.dish_id }, reason: 'AI làm giàu công thức món' }
    };
  }
  if (p === '/ai-proposals/batch-approve' && method === 'POST') return batchApproveAiProposals(repo, actor, body);
  m = p.match(/^\/ai-proposals\/([^/]+)$/);
  if (m && method === 'PATCH') return ok(await updateAiProposal(repo, decodeURIComponent(m[1]), body));
  m = p.match(/^\/ai-proposals\/([^/]+)\/(approve|reject)$/);
  if (m && method === 'POST') return decideAiProposal(repo, actor, decodeURIComponent(m[1]), m[2], body);
  return null;
}
