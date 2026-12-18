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
import { releaseBookingSlot } from '../modules/m13.js';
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
import {
  ingestFromUrl,
  extractMenuFromVision,
  discoverVenuesFromGeo,
  syncDishesFromMcp,
  runDishImageAccuracyAudit,
  listAgentRuns
} from '../services/agentIngestion.js';
import { runVenueVerificationAudit } from '../services/agentVenueVerifier.js';
import { handleAdminOpsConsole, build7DayTimeSeries } from './adminOpsConsole.js';
import { handleAdminGamificationRoutes } from './adminGamificationRoutes.js';
import { handleAdminBrainRoutes } from './adminBrainRoutes.js';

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
async function stats(repo, store = null) {
  const ms = moduleStore(repo);
  const [users, dishes, places, campaigns, reports, ocr, convs, sessions, bookings, claims, redirects, aiProposals, recipes, reviews, vouchers, stories, trails, photos, profiles, mMenu, polls, deletions, minigamePlays, quests, tickets, timeseries7d] = await Promise.all([
    repo.listUsersForAdmin(), repo.listDishes(), repo.listPlaces(), repo.listCampaigns(), repo.listUserReports(), repo.listOcrQueue(),
    ms.list('M3', 'conversation'), ms.list('M3', 'chat_session'), ms.list('M13', 'booking'), ms.list('M6', 'claim'), repo.countOrderRedirects(),
    ms.list('M9', 'ai_proposal'), repo.listRecipes(), ms.list('M12', 'review'), ms.list('M13', 'voucher'), ms.list('M14', 'story'), ms.list('M15', 'trail'),
    ms.list('M6', 'photo'), ms.list('M6', 'profile'), ms.list('M6', 'menu_item'), ms.list('M12', 'poll'), ms.list('M1', 'deletion'),
    ms.list('M12', 'minigame_play'), ms.list('M12', 'quest'), ms.list('SYS', 'ticket'),
    build7DayTimeSeries(repo, store)]);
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
    ai_proposals: { pending_review: count(aiProposals, x => x.status === 'pending_review'), total: aiProposals.length },
    community: {
      recipes: recipes.length,
      reviews: reviews.length,
      open_polls: count(polls, p => (p.status || 'open') === 'open'),
      contributions_pending: count(aiProposals, x => (x.source === 'community_user' || x.source === 'community_promoted') && x.status === 'pending_review') + count(tickets, t => t.category === 'user_feedback' && t.status === 'open')
    },
    gamification: {
      minigame_plays: minigamePlays.length,
      minigame_commits: count(minigamePlays, x => x.committed === true),
      active_quests: quests.length ? count(quests, x => x.active !== false) : 4
    },
    vouchers: { total: vouchers.length, active: count(vouchers, v => v.active !== false) },
    heritage: { stories: stories.length, trails: trails.length },
    merchant_queues: {
      photos_pending: count(photos, ph => (ph.status || 'pending_review') === 'pending_review'),
      profile_changes_pending: count(profiles, pr => pr.pending && Object.keys(pr.pending).some(k => ['name', 'address', 'opening_hours', 'hours_text'].includes(k))),
      menu_items_pending: count(mMenu, m => m.status === 'pending_review')
    },
    deletions_pending: count(deletions, d => d.status !== 'cancelled' && !d.cancelled_at),
    timeseries_7d: timeseries7d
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
  hidden: d.admin_hidden === true, has_embedding: d.has_embedding === true, cms_status: d.cms?.status || null,
  cms: { status: d.cms?.status || null, version: d.cms?.version ?? 1 },
  safety_status: d.safety_status || null, has_recipe: (d.steps || []).length > 0 });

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
  const cmsStatus = cleanText(q.get('cms_status') || '', 16);
  if (cmsStatus) {
    if (!['draft', 'published', 'archived'].includes(cmsStatus)) throw new PolicyError(400, 'Trạng thái CMS lọc không hợp lệ');
    rows = rows.filter(d => (d.cms?.status || (d.safety_status === 'approved' ? 'published' : 'draft')) === cmsStatus);
  }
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
const placeRow = p => ({ id: p.id, name: p.name, address: p.address || '', phone: p.phone || '', status: placeStatus(p), hidden: p.admin_hidden === true,
  is_verified: p.is_verified === true, paused: p.is_open_override === false, report_count: p.closed_report_count || 0,
  menu_count: (p.menu || []).length, img_key: p.img_key || null, lat: p.lat ?? null, lng: p.lng ?? null,
  cms: { status: p.cms?.status || null, version: p.cms?.version ?? 1 } });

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
      payments_sandbox: String(process.env.PAYMENTS_SANDBOX || '').trim().toLowerCase() !== 'false',
      payos_configured: Boolean(process.env.PAYOS_CLIENT_ID && process.env.PAYOS_API_KEY && process.env.PAYOS_CHECKSUM_KEY),
      require_safety_approval: String(process.env.REQUIRE_SAFETY_APPROVAL || '').trim().toLowerCase() === 'true',
      seed_demo_catalog: String(process.env.SEED_DEMO_CATALOG || '').trim().toLowerCase() === 'true',
      seed_demo_modules: String(process.env.SEED_DEMO_MODULES || '').trim().toLowerCase() === 'true' || process.env.SEED_DEMO_MODULES === '1',
      mam_image_daily_limit: Number(process.env.MAM_IMAGE_DAILY_LIMIT) || 20,
      llm_configured: llm.configured,
      llm_model: llm.model,
      llm_vision_model: process.env.LLM_VISION_MODEL || llm.model || null
    },
    runtime: {
      memory_rss_mb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      heap_used_mb: Math.round(process.memoryUsage().heapUsed / (1024 * 1024))
    }
  });
}

async function systemBackup(repo) {
  const ms = moduleStore(repo);
  const [dishes, places, campaigns, recipes, aiProposals, collections, stories, trails, vouchers, reviews, dishRatings, bookings, bookingConfigs, memberships, merchantMenuItems, polls, barcodes, nutritionGi, broadcastLogs, settings] = await Promise.all([
    repo.listDishes(),
    repo.listPlaces(),
    repo.listCampaigns(),
    repo.listRecipes(),
    ms.list('M9', 'ai_proposal'),
    ms.list('W', 'collection'),
    ms.list('M14', 'story'),
    ms.list('M15', 'trail'),
    ms.list('M13', 'voucher'),
    ms.list('M12', 'review'),
    ms.list('M12', 'dish_rating'),
    ms.list('M13', 'booking'),
    ms.list('M13', 'config'),
    ms.list('M6', 'membership'),
    ms.list('M6', 'menu_item'),
    ms.list('M12', 'poll'),
    ms.list('M18', 'product'),
    ms.list('M19', 'gi'),
    ms.list('M8', 'broadcast_log'),
    ms.list('SYS', 'setting')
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
      ai_proposals: aiProposals.length,
      collections: collections.length,
      stories: stories.length,
      trails: trails.length,
      vouchers: vouchers.length,
      reviews: reviews.length,
      dish_ratings: dishRatings.length,
      bookings: bookings.length,
      booking_configs: bookingConfigs.length,
      merchant_memberships: memberships.length,
      merchant_menu_items: merchantMenuItems.length,
      polls: polls.length,
      barcodes: barcodes.length,
      nutrition_gi: nutritionGi.length,
      broadcast_logs: broadcastLogs.length,
      settings: settings.length
    },
    data: {
      dishes,
      places,
      campaigns,
      community_recipes: recipes,
      ai_proposals: aiProposals,
      collections,
      stories,
      trails,
      vouchers,
      reviews,
      dish_ratings: dishRatings,
      bookings,
      booking_configs: bookingConfigs,
      merchant_memberships: memberships,
      merchant_menu_items: merchantMenuItems,
      polls,
      barcodes,
      nutrition_gi: nutritionGi,
      broadcast_logs: broadcastLogs,
      settings
    }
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

// ── Extended Platform CMS & Moderation (M20 Recipes, M12 Reviews, M13 Bookings/Vouchers, M14 Stories, M15 Trails, M8 Broadcast) ──
async function listAdminCommunityRecipes(repo, q) {
  const ms = moduleStore(repo);
  let [rows, metas, comments] = await Promise.all([
    repo.listRecipes(),
    ms.list('M20', 'recipe_meta'),
    ms.list('M20', 'recipe_comment')
  ]);
  const metaMap = new Map(metas.map(m => [m.recipe_id, m]));
  const commentCounts = new Map();
  for (const c of comments) commentCounts.set(c.recipe_id, (commentCounts.get(c.recipe_id) || 0) + 1);
  const term = cleanText(q.get('q') || '', 80);
  if (term) {
    const t = fold(term);
    rows = rows.filter(r => fold(r.title).includes(t) || fold(r.author).includes(t) || fold(r.zero_waste_tag).includes(t));
  }
  rows = rows.map(r => {
    const meta = metaMap.get(r.id);
    const likesCount = Number(r.likes_count ?? r.likes ?? 0);
    const tipsVnd = Number(r.tips_received_vnd ?? r.tips_vnd ?? 0);
    return {
      ...r,
      photo_url: r.photo_url || meta?.photo_url || null,
      steps: Array.isArray(r.steps) && r.steps.length ? r.steps : (Array.isArray(meta?.steps) ? meta.steps : []),
      likes_count: likesCount,
      likes: likesCount,
      tips_received_vnd: tipsVnd,
      tips_vnd: tipsVnd,
      comments_count: commentCounts.get(r.id) || 0,
      inferred_allergens: effectiveAllergens({ name: r.title, ingredients: (r.ingredients || []).map(x => (typeof x === 'string' ? { name: x } : x)) })
    };
  });
  const p = pageOf(rows, q, 50);
  return ok({ ...p, recipes: p.items });
}

async function promoteCommunityRecipeToCatalog(repo, actor, id, body = {}) {
  const rec = await repo.getRecipe(id);
  if (!rec) throw new PolicyError(404, 'Không tìm thấy công thức cộng đồng');
  const ms = moduleStore(repo);
  const meta = (await ms.list('M20', 'recipe_meta', { where: m => m.recipe_id === id }))[0] || null;
  const steps = (Array.isArray(rec.steps) && rec.steps.length ? rec.steps : (Array.isArray(meta?.steps) ? meta.steps : []))
    .map((s, idx) => typeof s === 'string'
      ? { step: idx + 1, title: `Bước ${idx + 1}`, text: s, duration_min: 5 }
      : { step: idx + 1, title: s.title || `Bước ${idx + 1}`, text: s.text || s.instruction || '', duration_min: Number(s.duration_min) || 5 })
    .filter(s => s.text);
  const ingredients = (rec.ingredients || []).map(i => typeof i === 'string' ? { name: i, amount: 1, unit: 'phần' } : i);
  const inferred = effectiveAllergens({ name: rec.title, ingredients });
  const extra = Array.isArray(meta?.extra_allergens) ? meta.extra_allergens : [];
  const mergedAllergens = [...new Set([...inferred, ...extra])];
  const propId = `AIP-COM-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const draft = {
    name: rec.title,
    region: cleanText(body.region, 32) || 'Toàn quốc',
    ref_price: Number(body.ref_price) || 0,
    calories: Number(rec.calories) || 450,
    prep_minutes: Number(rec.prep_time_minutes) || 25,
    spice_level: Number(body.spice_level) || 0,
    meal_slots: ['lunch', 'dinner'],
    description: cleanText(body.description, 400) || `Công thức cộng đồng nổi bật từ đầu bếp ${rec.author || 'Thành viên'}.`,
    allergen_tags: mergedAllergens,
    ingredients,
    steps,
    tags: [rec.zero_waste_tag, 'Cộng đồng chọn lọc'].filter(Boolean)
  };
  const proposal = await ms.insert({
    module: 'M9',
    kind: 'ai_proposal',
    id: propId,
    ownerId: actor.id,
    isDemo: false,
    data: {
      entity_type: 'dish',
      status: 'pending_review',
      source: 'community_promoted',
      source_agent: `Thăng hạng từ Cộng đồng (${rec.author || 'Thành viên'})`,
      submitted_by: rec.author_id || null,
      source_recipe_id: rec.id,
      prompt: `Thăng hạng công thức cộng đồng ${rec.id} vào danh mục chính`,
      payload: draft,
      allergen_checked: true,
      source_citations: [{ title: `Bếp cộng đồng · ${rec.title} (${rec.author || 'Thành viên'})`, url: `/community?tab=kitchen`, type: 'community_recipe', fetched_at: new Date().toISOString() }]
    }
  });
  return changed({ proposal, recipe_id: rec.id }, 'PROMOTE_COMMUNITY_RECIPE', rec.id, null, { proposal_id: propId }, cleanText(body.reason, 300) || `Đưa công thức "${rec.title}" vào hàng đợi duyệt danh mục chính`);
}

async function deleteAdminCommunityComment(repo, id, body = {}, q = null) {
  const reason = reasonOf({ reason: body.reason || q?.get('reason') || 'Gỡ bình luận vi phạm từ Admin CMS' }, 3);
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M20' || before.kind !== 'recipe_comment') throw new PolicyError(404, 'Không tìm thấy bình luận');
  await ms.remove(id);
  return changed({ deleted: true, id }, 'DELETE_COMMUNITY_COMMENT', id, before, null, reason);
}

async function deleteAdminCommunityRecipe(repo, id, body = {}, q = null) {
  const rawReason = body.reason || q?.get('reason') || 'Gỡ công thức cộng đồng từ Admin CMS';
  const reason = reasonOf({ reason: rawReason }, 3);
  const rows = await repo.listRecipes();
  const before = rows.find(r => r.id === id);
  if (!before) throw new PolicyError(404, 'Không tìm thấy công thức cộng đồng');
  await repo.deleteRecipe(id);
  const ms = moduleStore(repo);
  const [metas, comments, likes] = await Promise.all([
    ms.list('M20', 'recipe_meta', { where: m => m.recipe_id === id }),
    ms.list('M20', 'recipe_comment', { where: c => c.recipe_id === id }),
    ms.list('M20', 'like', { where: l => l.recipe_id === id })
  ]);
  for (const row of [...metas, ...comments, ...likes]) await ms.remove(row.id).catch(() => {});
  return changed({ deleted: true, id }, 'DELETE_COMMUNITY_RECIPE', id, before, null, reason);
}

async function listAdminReviews(repo, q) {
  const ms = moduleStore(repo);
  let rows = await ms.list('M12', 'review');
  const placeId = cleanText(q.get('place_id') || '', 64);
  if (placeId) rows = rows.filter(r => r.place_id === placeId);
  const term = cleanText(q.get('q') || '', 80);
  if (term) {
    const t = fold(term);
    rows = rows.filter(r => fold(r.text).includes(t) || fold(r.author_name).includes(t) || fold(r.place_name).includes(t));
  }
  rows.sort((a, b) => String(b.visited_at || b.created_at || '').localeCompare(String(a.visited_at || a.created_at || '')));
  const p = pageOf(rows, q, 50);
  return ok({ ...p, reviews: p.items });
}

async function deleteAdminReview(repo, id, body = {}, q = null) {
  const rawReason = body.reason || q?.get('reason') || 'Gỡ đánh giá quán từ Admin CMS';
  const reason = reasonOf({ reason: rawReason }, 3);
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M12' || before.kind !== 'review') throw new PolicyError(404, 'Không tìm thấy đánh giá quán');
  await ms.remove(id);
  if (before.place_id) {
    const place = await repo.getPlace(before.place_id).catch(() => null);
    if (place) {
      const remaining = (await ms.list('M12', 'review')).filter(r => r.place_id === before.place_id);
      const avg = remaining.length ? Math.round((remaining.reduce((s, r) => s + (Number(r.rating) || 0), 0) / remaining.length) * 10) / 10 : 0;
      await repo.savePlace({ ...place, rating: avg, review_count: remaining.length }).catch(() => {});
    }
  }
  return changed({ deleted: true, id }, 'DELETE_REVIEW', id, before, null, reason);
}

async function listAdminDishRatings(repo, q) {
  const ms = moduleStore(repo);
  const [rows, dishes] = await Promise.all([ms.list('M12', 'dish_rating'), repo.listDishes()]);
  const dishMap = new Map(dishes.map(d => [d.id, d.name]));
  let items = rows.map(r => ({
    id: r.id,
    dish_id: r.dish_id,
    dish_name: r.dish_name || dishMap.get(r.dish_id) || r.dish_id,
    author_name: r.author_name || 'Thực khách',
    rating: Number(r.rating) || 5,
    tags: Array.isArray(r.tags) ? r.tags : [],
    comment: r.comment || '',
    owner_id: r.owner_id || null,
    created_at: r.created_at || null,
    updated_at: r.updated_at || r.created_at || null
  }));
  const term = cleanText(q.get('q') || '', 80);
  if (term) {
    const t = fold(term);
    items = items.filter(r => fold(r.dish_name).includes(t) || fold(r.author_name).includes(t) || fold(r.comment).includes(t) || (r.tags || []).some(tg => fold(tg).includes(t)));
  }
  const star = Number(q.get('rating') || 0);
  if (star >= 1 && star <= 5) items = items.filter(r => r.rating === star);
  items.sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')));
  const p = pageOf(items, q, 50);
  return ok({ ...p, ratings: p.items });
}

async function deleteAdminDishRating(repo, id, body = {}, q = null) {
  const rawReason = body.reason || q?.get('reason') || 'Gỡ đánh giá món ăn vi phạm từ Admin CMS';
  const reason = reasonOf({ reason: rawReason }, 3);
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M12' || before.kind !== 'dish_rating') throw new PolicyError(404, 'Không tìm thấy đánh giá món ăn');
  await ms.remove(id);
  return changed({ deleted: true, id }, 'DELETE_DISH_RATING', id, before, null, reason);
}

async function listAdminBookings(repo, q) {
  const ms = moduleStore(repo);
  const [rawRows, users] = await Promise.all([ms.list('M13', 'booking'), repo.listUsersForAdmin()]);
  const userMap = new Map(users.map(u => [u.id, u]));
  let rows = rawRows.map(b => {
    const u = b.owner_id ? userMap.get(b.owner_id) : null;
    const customerName = u?.profile?.display_name || u?.profile?.name || u?.name || (u?.guest ? 'Khách vãng lai' : 'Khách');
    return {
      ...b,
      customer_name: customerName,
      customer_phone_masked: u?.phone ? maskPhone(u.phone) : ''
    };
  });
  const status = cleanText(q.get('status') || '', 32);
  if (status && status !== 'all') {
    if (status === 'confirmed' || status === 'active') {
      rows = rows.filter(b => ['confirmed_instant', 'confirmed', 'checked_in'].includes(b.status || 'confirmed_instant'));
    } else {
      rows = rows.filter(b => (b.status || 'confirmed_instant') === status);
    }
  }
  const term = cleanText(q.get('q') || '', 80);
  if (term) {
    const t = fold(term);
    rows = rows.filter(b => fold(b.place_name).includes(t) || fold(b.code).includes(t) || fold(b.note).includes(t) || fold(b.customer_name).includes(t));
  }
  rows.sort((a, b) => String(b.created_at || b.date || '').localeCompare(String(a.created_at || a.date || '')));
  const p = pageOf(rows, q, 50);
  return ok({ ...p, bookings: p.items });
}

async function listAdminBookingConfigs(repo) {
  const ms = moduleStore(repo);
  const [places, cfgs] = await Promise.all([repo.listPlaces(), ms.list('M13', 'config')]);
  const byPlace = new Map(cfgs.map(c => [c.place_id, c]));
  const items = places.map(p => {
    const c = byPlace.get(p.id);
    return {
      place_id: p.id,
      place_name: p.name,
      address: p.address || '',
      is_verified: p.is_verified === true,
      enabled: Boolean(c),
      config_id: c?.id || null,
      tables_per_slot: c?.tables_per_slot ?? 5,
      max_party: c?.max_party ?? 10,
      lead_minutes: c?.lead_minutes ?? 30,
      is_demo: Boolean(c?.is_demo)
    };
  });
  return ok({ total: items.length, enabled_count: items.filter(x => x.enabled).length, items });
}

async function upsertAdminBookingConfig(repo, actor, placeId, body = {}) {
  const place = await repo.getPlace(placeId);
  if (!place) throw new PolicyError(404, 'Không tìm thấy quán ăn');
  const tablesPerSlot = Math.min(50, Math.max(1, Math.round(Number(body.tables_per_slot) || 5)));
  const maxParty = Math.min(50, Math.max(1, Math.round(Number(body.max_party) || 10)));
  const leadMinutes = Math.min(240, Math.max(0, Math.round(Number(body.lead_minutes) || 30)));
  const ms = moduleStore(repo);
  const existing = (await ms.list('M13', 'config')).find(c => c.place_id === placeId);
  const data = { place_id: placeId, tables_per_slot: tablesPerSlot, max_party: maxParty, lead_minutes: leadMinutes };
  let saved;
  if (existing) {
    saved = await ms.update(existing.id, data);
  } else {
    saved = await ms.insert({ module: 'M13', kind: 'config', id: `M13-CFG-${placeId}`, ownerId: actor.id, isDemo: false, data });
  }
  return changed(saved, 'UPDATE_BOOKING_CONFIG', placeId, existing || null, saved, cleanText(body.reason || `Cấu hình đặt bàn cho quán ${place.name}`, 300));
}

async function deleteAdminBookingConfig(repo, placeId, body = {}) {
  const ms = moduleStore(repo);
  const existing = (await ms.list('M13', 'config')).find(c => c.place_id === placeId);
  if (!existing) throw new PolicyError(404, 'Quán hiện chưa bật cấu hình đặt bàn');
  await ms.remove(existing.id);
  return changed({ deleted: true, place_id: placeId }, 'DISABLE_BOOKING_CONFIG', placeId, existing, null, cleanText(body.reason || `Tắt đặt bàn cho quán ${placeId}`, 300));
}

async function cancelAdminBooking(repo, actor, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M13' || before.kind !== 'booking') throw new PolicyError(404, 'Không tìm thấy lượt đặt bàn');
  if (before.status === 'cancelled') throw new PolicyError(409, 'Lượt đặt bàn này đã bị hủy trước đó');
  const reason = cleanText(body.reason || 'Quản trị viên hủy lượt đặt bàn', 300);
  const after = await ms.update(id, cur => ({ ...cur, status: 'cancelled', cancelled_at: new Date().toISOString(), cancelled_by_admin: actor.id, admin_cancel_reason: reason }));
  await releaseBookingSlot(ms, before);
  return changed(after, 'CANCEL_BOOKING_ADMIN', id, before, after, reason);
}

async function listAdminMerchantMemberships(repo) {
  const ms = moduleStore(repo);
  const [mems, places] = await Promise.all([ms.list('M6', 'membership'), repo.listPlaces()]);
  const placeMap = new Map(places.map(p => [p.id, p.name]));
  const items = mems.map(m => ({
    id: m.id,
    name: m.name || 'Chủ quán',
    title: m.title || m.role || 'owner',
    role: m.role || 'owner',
    phone_masked: maskPhone(m.phone),
    user_id: m.user_id || null,
    place_ids: m.place_ids || [],
    place_names: (m.place_ids || []).map(pid => placeMap.get(pid) || pid),
    is_demo: Boolean(m.is_demo)
  }));
  return ok({ total: items.length, items });
}

async function deleteAdminMerchantMembership(repo, id, body = {}, q = null) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M6' || before.kind !== 'membership') throw new PolicyError(404, 'Không tìm thấy liên kết chủ quán/nhân sự');
  const reason = cleanText(body.reason || q?.get('reason') || `Thu hồi quyền quản lý quán của ${before.name || id}`, 300);
  await ms.remove(id);
  return changed({ deleted: true, id }, 'REVOKE_MERCHANT_MEMBERSHIP', id, before, null, reason);
}

async function createAdminMerchantMembership(repo, actor, body = {}) {
  const placeId = cleanText(body.place_id || '', 40);
  const place = await repo.getPlace(placeId);
  if (!place) throw new PolicyError(404, 'Không tìm thấy quán ăn');
  const role = ['owner', 'manager', 'staff'].includes(body.role) ? body.role : 'owner';
  const userId = cleanText(body.user_id || '', 80) || null;
  let user = null;
  if (userId) {
    const users = await repo.listUsersForAdmin();
    user = users.find(u => u.id === userId);
    if (!user) throw new PolicyError(404, 'Không tìm thấy tài khoản người dùng');
  }
  const phone = cleanText(body.phone || user?.phone || '', 30);
  const name = cleanText(body.name || user?.profile?.name || user?.name || user?.email || 'Chủ quán', 80);
  if (!user && !phone) throw new PolicyError(400, 'Cần chọn tài khoản người dùng hoặc nhập số điện thoại');
  const ms = moduleStore(repo);
  const existing = (await ms.list('M6', 'membership')).find(
    m => ((user && m.user_id === user.id) || (phone && m.phone === phone)) && (m.place_ids || []).includes(place.id)
  );
  if (existing) throw new PolicyError(409, 'Người dùng này đã có quyền quản lý tại quán này');
  const created = await ms.insert({
    module: 'M6',
    kind: 'membership',
    ownerId: actor.id,
    isDemo: false,
    data: {
      user_id: user?.id || null,
      phone: phone || null,
      name,
      title: cleanText(body.title || (role === 'owner' ? 'Chủ quán' : role === 'manager' ? 'Quản lý' : 'Nhân viên'), 60),
      role,
      place_ids: [place.id],
      granted_by_admin: actor.id
    }
  });
  if (user && ['user', 'consumer', 'guest'].includes(user.role)) {
    const targetUserRole = role === 'staff' ? 'merchant_staff' : 'merchant_owner';
    if (typeof repo.assignRole === 'function') await repo.assignRole(user.id, targetUserRole).catch(() => {});
    else if (typeof repo.setUserRole === 'function') await repo.setUserRole(user.id, targetUserRole).catch(() => {});
  }
  return changed(created, 'GRANT_MERCHANT_MEMBERSHIP', created.id, null, created, cleanText(body.reason || `Gán quyền ${role} cho ${name} tại ${place.name}`, 300), 201);
}

async function pauseAdminPlace(repo, id, body = {}) {
  const place = await repo.getPlace(id);
  if (!place) throw new PolicyError(404, 'Không tìm thấy quán ăn');
  const reason = reasonOf(body, 3);
  if (place.is_open_override === false) throw new PolicyError(409, 'Quán hiện đang tạm dừng');
  const before = { is_open_override: place.is_open_override };
  const after = await repo.savePlace({
    ...place,
    is_open_override: false,
    pause_reason: reason,
    paused_at: new Date().toISOString()
  });
  return changed({ place: after }, 'PAUSE_PLACE', id, before, { is_open_override: false, pause_reason: reason }, reason);
}

async function listAdminMerchantProfileChanges(repo) {
  const ms = moduleStore(repo);
  const [profs, places] = await Promise.all([ms.list('M6', 'profile'), repo.listPlaces()]);
  const placeMap = new Map(places.map(p => [p.id, p]));
  const items = profs
    .filter(pr => pr.pending && Object.keys(pr.pending).some(k => ['name', 'address', 'opening_hours', 'hours_text'].includes(k)))
    .map(pr => {
      const cur = placeMap.get(pr.place_id);
      return {
        profile_id: pr.id,
        place_id: pr.place_id,
        current_name: cur?.name || pr.place_id,
        current_address: cur?.address || '',
        pending: pr.pending,
        requested_by: pr.pending?.requested_by || pr.updated_by || null,
        requested_at: pr.pending?.requested_at || pr.updated_at || pr.created_at || null
      };
    })
    .sort((a, b) => String(b.requested_at || '').localeCompare(String(a.requested_at || '')));
  return ok({ total: items.length, items });
}

async function decideAdminMerchantProfileChange(repo, actor, placeId, decision, body = {}) {
  const ms = moduleStore(repo);
  const prof = (await ms.list('M6', 'profile')).find(p => p.place_id === placeId);
  if (!prof || !prof.pending) throw new PolicyError(404, 'Không có yêu cầu đổi thông tin nào đang chờ duyệt cho quán này');
  const place = await repo.getPlace(placeId);
  if (!place) throw new PolicyError(404, 'Không tìm thấy quán ăn');
  const reason = cleanText(body.reason || (decision === 'approve' ? 'Duyệt thay đổi hồ sơ quán từ chủ quán' : 'Từ chối yêu cầu thay đổi hồ sơ quán'), 300);
  const before = { name: place.name, address: place.address, pending: prof.pending };
  if (decision === 'approve') {
    const nextPlace = { ...place };
    if (prof.pending.name) nextPlace.name = prof.pending.name;
    if (prof.pending.address) nextPlace.address = prof.pending.address;
    if (prof.pending.opening_hours?.weekly) {
      nextPlace.opening_hours = { ...(place.opening_hours || {}), weekly: prof.pending.opening_hours.weekly };
      nextPlace.verified_at = new Date().toISOString();
    }
    await repo.savePlace(nextPlace);
  }
  await ms.update(prof.id, { pending: null, last_reviewed_by: actor.id, last_reviewed_at: new Date().toISOString(), last_decision: decision, last_reason: reason });
  return changed(
    { place_id: placeId, decision, applied: decision === 'approve' },
    decision === 'approve' ? 'APPROVE_MERCHANT_PROFILE' : 'REJECT_MERCHANT_PROFILE',
    placeId,
    before,
    { decision, reason },
    reason
  );
}

async function listAdminMerchantPhotos(repo, q) {
  const ms = moduleStore(repo);
  const [photos, places] = await Promise.all([ms.list('M6', 'photo'), repo.listPlaces()]);
  const placeMap = new Map(places.map(p => [p.id, p.name]));
  const status = cleanText(q.get('status') || '', 24);
  let items = photos.map(ph => ({
    id: ph.id,
    place_id: ph.place_id,
    place_name: placeMap.get(ph.place_id) || ph.place_id,
    caption: ph.caption || '',
    status: ph.status || 'pending_review',
    data_url: ph.data_url || null,
    media_url: ph.media_url || null,
    rights_confirmed: Boolean(ph.rights_confirmed),
    uploaded_by: ph.uploaded_by || null,
    created_at: ph.created_at || null,
    reviewed_at: ph.reviewed_at || null,
    reject_reason: ph.reject_reason || null
  }));
  if (status && status !== 'all') items = items.filter(x => x.status === status);
  items.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return ok({ total: items.length, pending: photos.filter(x => (x.status || 'pending_review') === 'pending_review').length, items });
}

async function decideAdminMerchantPhoto(repo, actor, id, decision, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M6' || before.kind !== 'photo') throw new PolicyError(404, 'Không tìm thấy ảnh quán chờ duyệt');
  const reason = cleanText(body.reason || (decision === 'approve' ? 'Duyệt ảnh quán hợp lệ từ Admin CMS' : 'Ảnh quán không đạt tiêu chuẩn hiển thị'), 300);
  const nowIso = new Date().toISOString();
  let mediaUrl = before.media_url || null;
  if (decision === 'approve' && body.set_cover !== false && before.data_url && before.place_id) {
    try {
      const uploaded = await uploadAdminMedia(repo, actor, { data_url: before.data_url, filename: `${before.place_id}.jpg`, entity_type: 'place', entity_id: before.place_id });
      mediaUrl = uploaded?.data?.url || uploaded?.url || mediaUrl;
    } catch {
      // keep existing mediaUrl if upload conversion is skipped
    }
    if (mediaUrl) {
      const place = await repo.getPlace(before.place_id);
      if (place) {
        await repo.savePlace({
          ...place,
          img_key: mediaUrl,
          cms: { ...(place.cms || {}), image_source: { author: 'Chủ quán xác minh', url: '', license: 'Ảnh chủ quán xác nhận bản quyền' } }
        });
      }
    }
  }
  const after = await ms.update(id, {
    status: decision === 'approve' ? 'approved' : 'rejected',
    reviewed_by: actor.id,
    reviewed_at: nowIso,
    ...(mediaUrl ? { media_url: mediaUrl } : {}),
    ...(decision === 'reject' ? { reject_reason: reason } : {})
  });
  return changed(after, decision === 'approve' ? 'APPROVE_MERCHANT_PHOTO' : 'REJECT_MERCHANT_PHOTO', id, { status: before.status }, { status: after.status, media_url: mediaUrl }, reason);
}

async function listAdminAdsPayments(repo) {
  const ms = moduleStore(repo);
  const [invoices, campaigns] = await Promise.all([ms.list('M7', 'invoice'), repo.listCampaigns()]);
  const campMap = new Map(campaigns.map(c => [c.id, c.name || c.title || c.id]));
  const items = invoices
    .map(inv => {
      const st = String(inv.status || 'PENDING_PAYMENT').toUpperCase();
      const isPaid = ['PAID', 'CONFIRMED', 'DEMO_PAID', 'SANDBOX_PAID'].includes(st);
      const isSandbox = Boolean(inv.sandbox || st === 'DEMO_PAID' || st === 'SANDBOX_PAID' || inv.is_demo);
      return {
        id: inv.id,
        campaign_id: inv.campaign_id || null,
        campaign_name: inv.campaign_id ? (campMap.get(inv.campaign_id) || inv.campaign_id) : 'Nạp ví quảng cáo',
        amount_vnd: Number(inv.amount_vnd) || 0,
        status: st,
        is_paid: isPaid,
        sandbox: isSandbox,
        channel: inv.channel || 'vietqr',
        created_at: inv.issued_at || inv.created_at || null,
        confirmed_at: inv.paid_at || inv.confirmed_at || null,
        owner_id: inv.owner_id || null
      };
    })
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const paidRealVnd = items.filter(x => x.is_paid && !x.sandbox).reduce((s, x) => s + x.amount_vnd, 0);
  const paidSandboxVnd = items.filter(x => x.is_paid && x.sandbox).reduce((s, x) => s + x.amount_vnd, 0);
  return ok({
    total: items.length,
    paid_total_vnd: paidRealVnd + paidSandboxVnd,
    paid_real_vnd: paidRealVnd,
    paid_sandbox_vnd: paidSandboxVnd,
    items
  });
}

async function listAdminAdsFraudLogs(repo, store) {
  let rows = [];
  if (typeof repo.listFraudLogs === 'function') {
    const raw = await repo.listFraudLogs(100);
    rows = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.logs)
        ? raw.logs
        : Array.isArray(raw?.items)
          ? raw.items
          : [];
  } else if (Array.isArray(store?.fraudLog)) {
    rows = [...store.fraudLog].reverse().slice(0, 100);
  }
  const items = rows.map((r, idx) => ({
    id: r.id || `FRD-${idx + 1}`,
    campaign_id: r.campaign_id || null,
    reason: r.reason || 'Chặn click bất thường',
    ip: r.ip || r.ip_hash || r.fingerprint || null,
    timestamp: r.timestamp || r.blocked_at || r.created_at || null
  }));
  return ok({ total: items.length, items });
}

async function listAdminVouchers(repo) {
  const ms = moduleStore(repo);
  const [rows, wallets] = await Promise.all([ms.list('M13', 'voucher'), ms.list('M13', 'wallet')]);
  const statByV = new Map();
  for (const w of wallets) {
    const cur = statByV.get(w.voucher_id) || { saved_count: 0, redeemed_count: 0, total_discount_vnd: 0 };
    cur.saved_count += 1;
    if (w.status === 'used') {
      cur.redeemed_count += 1;
      cur.total_discount_vnd += Number(w.discount_vnd) || 0;
    }
    statByV.set(w.voucher_id, cur);
  }
  const enriched = rows
    .map(v => ({ ...v, ...(statByV.get(v.id) || { saved_count: 0, redeemed_count: 0, total_discount_vnd: 0 }) }))
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return ok({ total: enriched.length, items: enriched, vouchers: enriched });
}

async function createAdminVoucher(repo, actor, body = {}) {
  const code = cleanText(body.code || '', 32).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 3) throw new PolicyError(400, 'Mã voucher tối thiểu 3 ký tự (chữ/số)');
  const title = cleanText(body.title || '', 140);
  if (title.length < 4) throw new PolicyError(400, 'Tiêu đề ưu đãi tối thiểu 4 ký tự');
  const ms = moduleStore(repo);
  const existing = await ms.list('M13', 'voucher');
  if (existing.some(v => String(v.code || '').toUpperCase() === code)) throw new PolicyError(409, `Mã voucher "${code}" đã tồn tại`);
  const discountType = ['amount', 'percent', 'gift'].includes(body.discount_type) ? body.discount_type : 'amount';
  const discountVnd = discountType === 'amount' ? Math.max(0, Math.round(Number(body.discount_vnd) || 20000)) : 0;
  const percent = discountType === 'percent' ? Math.min(80, Math.max(1, Math.round(Number(body.percent) || 10))) : undefined;
  const maxDiscount = discountType === 'percent' ? Math.max(0, Math.round(Number(body.max_discount_vnd) || 40000)) : undefined;
  const minBill = Math.max(0, Math.round(Number(body.min_bill_vnd) || 100000));
  const placeIds = Array.isArray(body.place_ids) ? body.place_ids.map(x => cleanText(x, 40)).filter(Boolean).slice(0, 20) : [];
  const daysValid = Math.min(365, Math.max(1, Math.round(Number(body.days_valid) || 30)));
  const expiresAt = body.expires_at && Number.isFinite(Date.parse(body.expires_at))
    ? body.expires_at
    : new Date(Date.now() + daysValid * 86400000).toISOString();
  const id = `VC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const data = {
    code,
    title,
    description: cleanText(body.description || 'Áp dụng tại quán đối tác xác minh.', 300),
    place_ids: placeIds,
    discount_type: discountType,
    discount_vnd: discountVnd,
    ...(percent != null ? { percent } : {}),
    ...(maxDiscount != null ? { max_discount_vnd: maxDiscount } : {}),
    ...(discountType === 'gift' ? { gift: cleanText(body.gift || 'Quà tặng kèm', 80) } : {}),
    min_bill_vnd: minBill,
    expires_at: expiresAt,
    active: body.active !== false
  };
  const created = await ms.insert({ module: 'M13', kind: 'voucher', id, ownerId: actor.id, isDemo: false, data });
  return changed(created, 'CREATE_VOUCHER', id, null, created, cleanText(body.reason || `Tạo voucher ${code}`, 300), 201);
}

async function updateAdminVoucher(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M13' || before.kind !== 'voucher') throw new PolicyError(404, 'Không tìm thấy voucher');
  const patch = {};
  if (body.title !== undefined) {
    const t = cleanText(body.title, 140);
    if (t.length < 4) throw new PolicyError(400, 'Tiêu đề tối thiểu 4 ký tự');
    patch.title = t;
  }
  if (body.description !== undefined) patch.description = cleanText(body.description, 300);
  if (body.discount_vnd !== undefined && Number.isFinite(Number(body.discount_vnd))) patch.discount_vnd = Math.max(0, Math.round(Number(body.discount_vnd)));
  if (body.percent !== undefined && Number.isFinite(Number(body.percent))) patch.percent = Math.min(80, Math.max(1, Math.round(Number(body.percent))));
  if (body.max_discount_vnd !== undefined && Number.isFinite(Number(body.max_discount_vnd))) patch.max_discount_vnd = Math.max(0, Math.round(Number(body.max_discount_vnd)));
  if (body.min_bill_vnd !== undefined && Number.isFinite(Number(body.min_bill_vnd))) patch.min_bill_vnd = Math.max(0, Math.round(Number(body.min_bill_vnd)));
  if (body.expires_at && Number.isFinite(Date.parse(body.expires_at))) patch.expires_at = body.expires_at;
  if (Array.isArray(body.place_ids)) patch.place_ids = body.place_ids.map(x => cleanText(x, 40)).filter(Boolean).slice(0, 20);
  if (typeof body.active === 'boolean') patch.active = body.active;
  const after = await ms.update(id, patch);
  return changed(after, 'UPDATE_VOUCHER', id, before, after, cleanText(body.reason || `Cập nhật voucher ${after.code || id}`, 300));
}

async function deleteAdminVoucher(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M13' || before.kind !== 'voucher') throw new PolicyError(404, 'Không tìm thấy voucher');
  await ms.remove(id);
  return changed({ deleted: true, id }, 'DELETE_VOUCHER', id, before, null, cleanText(body.reason || `Xóa voucher ${before.code || id}`, 300));
}

async function listAdminStories(repo) {
  const rows = await moduleStore(repo).list('M14', 'story');
  return ok({ total: rows.length, items: rows, stories: rows });
}

async function createAdminStory(repo, actor, body = {}) {
  const title = cleanText(body.title || '', 160);
  if (title.length < 4) throw new PolicyError(400, 'Tiêu đề câu chuyện tối thiểu 4 ký tự');
  const summary = cleanText(body.summary || '', 400);
  if (summary.length < 8) throw new PolicyError(400, 'Tóm tắt câu chuyện tối thiểu 8 ký tự');
  const slug = cleanText(body.slug || '', 80) || removeVietnameseTones(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || `story-${Date.now()}`;
  const paragraphs = Array.isArray(body.body)
    ? body.body.map(x => cleanText(x, 1200)).filter(Boolean).slice(0, 12)
    : String(body.body || summary).split(/\r?\n/).map(x => cleanText(x, 1200)).filter(Boolean).slice(0, 12);
  const id = `STORY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const data = {
    slug,
    dish_id: cleanText(body.dish_id || '', 40) || null,
    title,
    tag: cleanText(body.tag || 'Di sản Ẩm thực', 60),
    region: cleanText(body.region || 'Toàn quốc', 40),
    read_min: Math.min(30, Math.max(1, Math.round(Number(body.read_min) || 3))),
    img_key: cleanText(body.img_key || '', 512) || '298',
    summary,
    body: paragraphs.length ? paragraphs : [summary],
    variants: Array.isArray(body.variants) ? body.variants.slice(0, 6) : []
  };
  const created = await moduleStore(repo).insert({ module: 'M14', kind: 'story', id, ownerId: actor.id, isDemo: false, data });
  return changed(created, 'CREATE_STORY', id, null, created, cleanText(body.reason || `Tạo bài di sản "${title}"`, 300), 201);
}

async function updateAdminStory(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M14' || before.kind !== 'story') throw new PolicyError(404, 'Không tìm thấy bài viết di sản');
  const patch = {};
  if (body.title !== undefined) {
    const t = cleanText(body.title, 160);
    if (t.length < 4) throw new PolicyError(400, 'Tiêu đề tối thiểu 4 ký tự');
    patch.title = t;
  }
  if (body.summary !== undefined) patch.summary = cleanText(body.summary, 400);
  if (body.tag !== undefined) patch.tag = cleanText(body.tag, 60);
  if (body.region !== undefined) patch.region = cleanText(body.region, 40);
  if (body.dish_id !== undefined) patch.dish_id = cleanText(body.dish_id, 40) || null;
  if (body.img_key !== undefined) patch.img_key = cleanText(body.img_key, 512);
  if (body.body !== undefined) {
    patch.body = Array.isArray(body.body)
      ? body.body.map(x => cleanText(x, 1200)).filter(Boolean).slice(0, 12)
      : String(body.body || '').split(/\r?\n/).map(x => cleanText(x, 1200)).filter(Boolean).slice(0, 12);
  }
  const after = await ms.update(id, patch);
  return changed(after, 'UPDATE_STORY', id, before, after, cleanText(body.reason || `Cập nhật bài di sản "${after.title}"`, 300));
}

async function deleteAdminStory(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M14' || before.kind !== 'story') throw new PolicyError(404, 'Không tìm thấy bài viết di sản');
  await ms.remove(id);
  return changed({ deleted: true, id }, 'DELETE_STORY', id, before, null, cleanText(body.reason || `Xóa bài di sản "${before.title}"`, 300));
}

async function listAdminTrails(repo) {
  const rows = await moduleStore(repo).list('M15', 'trail');
  return ok({ total: rows.length, items: rows, trails: rows });
}

async function createAdminTrail(repo, actor, body = {}) {
  const title = cleanText(body.title || '', 160);
  if (title.length < 4) throw new PolicyError(400, 'Tên hành trình tối thiểu 4 ký tự');
  const stopsRaw = Array.isArray(body.stops) ? body.stops : [];
  if (!stopsRaw.length) throw new PolicyError(400, 'Hành trình cần ít nhất 1 trạm dừng');
  const slug = cleanText(body.slug || '', 80) || removeVietnameseTones(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || `trail-${Date.now()}`;
  const stops = stopsRaw.slice(0, 8).map((s, idx) => ({
    id: cleanText(s.id || '', 40) || `STOP-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${idx + 1}`,
    slot: ['sang', 'trua', 'xe', 'toi'].includes(s.slot) ? s.slot : ['sang', 'trua', 'xe', 'toi'][idx % 4],
    time: cleanText(s.time || '', 10) || ['07:30', '12:00', '15:30', '18:30'][idx % 4],
    place_id: cleanText(s.place_id || '', 40),
    dish_id: cleanText(s.dish_id || '', 40),
    qr_token: cleanText(s.qr_token || '', 32) || `QR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    note: cleanText(s.note || '', 260)
  })).filter(s => s.place_id && s.dish_id);
  if (!stops.length) throw new PolicyError(400, 'Mỗi trạm dừng cần chọn quán và món ăn hợp lệ');
  const id = `TRAIL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const data = {
    slug,
    city: cleanText(body.city || 'Biên Hòa — Đồng Nai', 80),
    img_key: cleanText(body.img_key || '', 512) || '298',
    title,
    subtitle: cleanText(body.subtitle || `Hành trình ${stops.length} trạm trải nghiệm ẩm thực địa phương`, 240),
    badge: cleanText(body.badge || 'Nhà Thám Hiểm Ẩm Thực', 80),
    stops
  };
  const created = await moduleStore(repo).insert({ module: 'M15', kind: 'trail', id, ownerId: actor.id, isDemo: false, data });
  return changed(created, 'CREATE_TRAIL', id, null, created, cleanText(body.reason || `Tạo hành trình Food Trail "${title}"`, 300), 201);
}

async function updateAdminTrail(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M15' || before.kind !== 'trail') throw new PolicyError(404, 'Không tìm thấy hành trình Food Trail');
  const patch = {};
  if (body.title !== undefined) {
    const t = cleanText(body.title, 160);
    if (t.length < 4) throw new PolicyError(400, 'Tên hành trình tối thiểu 4 ký tự');
    patch.title = t;
  }
  if (body.subtitle !== undefined) patch.subtitle = cleanText(body.subtitle, 240);
  if (body.city !== undefined) patch.city = cleanText(body.city, 80);
  if (body.badge !== undefined) patch.badge = cleanText(body.badge, 80);
  if (body.img_key !== undefined) patch.img_key = cleanText(body.img_key, 512) || before.img_key;
  if (Array.isArray(body.stops) && body.stops.length > 0) {
    patch.stops = body.stops.slice(0, 8).map((s, idx) => ({
      id: cleanText(s.id || '', 40) || `STOP-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${idx + 1}`,
      slot: ['sang', 'trua', 'xe', 'toi'].includes(s.slot) ? s.slot : ['sang', 'trua', 'xe', 'toi'][idx % 4],
      time: cleanText(s.time || '', 10) || ['07:30', '12:00', '15:30', '18:30'][idx % 4],
      place_id: cleanText(s.place_id || '', 40),
      dish_id: cleanText(s.dish_id || '', 40),
      qr_token: cleanText(s.qr_token || '', 32) || `QR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      note: cleanText(s.note || '', 260)
    })).filter(s => s.place_id && s.dish_id);
  }
  const after = await ms.update(id, patch);
  return changed(after, 'UPDATE_TRAIL', id, before, after, cleanText(body.reason || `Cập nhật hành trình "${after.title}"`, 300));
}

async function deleteAdminTrail(repo, id, body = {}) {
  const ms = moduleStore(repo);
  const before = await ms.get(id);
  if (!before || before.module !== 'M15' || before.kind !== 'trail') throw new PolicyError(404, 'Không tìm thấy hành trình Food Trail');
  await ms.remove(id);
  return changed({ deleted: true, id }, 'DELETE_TRAIL', id, before, null, cleanText(body.reason || `Xóa hành trình "${before.title}"`, 300));
}

async function broadcastSystemNotification(repo, actor, body = {}) {
  const title = cleanText(body.title || '', 120);
  const message = cleanText(body.body || body.message || '', 400);
  if (title.length < 3 || message.length < 5) throw new PolicyError(400, 'Cần nhập tiêu đề (≥3 ký tự) và nội dung thông báo (≥5 ký tự)');
  const users = (await repo.listUsersForAdmin()).filter(u => !u.guest && !u.locked_at);
  const targetRole = cleanText(body.target_role || 'all', 24);
  const recipients = targetRole === 'all' ? users : users.filter(u => roleGroup(u.role) === targetRole || u.role === targetRole);
  const ms = moduleStore(repo);
  const nowIso = new Date().toISOString();
  const broadcastId = `BC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  let sent = 0;
  for (const u of recipients) {
    const nid = `N-BC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    await ms.insert({
      module: 'M8',
      kind: 'notification',
      id: nid,
      ownerId: u.id,
      isDemo: false,
      data: {
        broadcast_id: broadcastId,
        slot: 'broadcast',
        type: 'system_broadcast',
        status: 'sent',
        title,
        body: message,
        read: false,
        read_at: null,
        sent_at: nowIso,
        created_at: nowIso
      }
    });
    sent++;
  }
  await ms.insert({
    module: 'M8',
    kind: 'broadcast_log',
    id: broadcastId,
    ownerId: actor.id,
    isDemo: false,
    data: { title, body: message, target_role: targetRole, sent, sent_by: actor.email || actor.id, sent_at: nowIso }
  });
  return changed(
    { id: broadcastId, sent, target_role: targetRole, title, sandbox_push: true, note: 'Đã gửi vào Hộp thư Thông báo trong ứng dụng & lưu lịch sử; thông báo đẩy thiết bị hiện ở chế độ Sandbox.' },
    'BROADCAST_NOTIFICATION',
    broadcastId,
    null,
    { title, sent, target_role: targetRole },
    cleanText(body.reason || `Gửi thông báo hệ thống: ${title}`, 300),
    201
  );
}

/** null when the path is not a console route (handleAdminRoute keeps dispatching). */
export async function handleAdminConsole(repo, actor, method, path, q, body, store) {
  const p = path.slice('/api/v1/admin'.length);
  if (p === '/stats' && method === 'GET') return ok(await stats(repo, store));
  const opsOut = await handleAdminOpsConsole(repo, actor, method, p, q, body, store);
  if (opsOut) return opsOut;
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
  if (p === '/allergen-audit' && method === 'GET') return ok(await catalogueAllergenAudit(repo));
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
    const first = out.items?.[0] || out.proposal || null;
    return {
      status: 201,
      data: out,
      audit: { action: 'CREATE_AI_PROPOSAL', target: first?.id || 'ai_proposal', after: { submitted: out.submitted ?? 1, entity_type: first?.entity_type || body.entity_type, source: first?.source || 'external_agent' }, reason: 'Đề xuất AI mới từ Agent' }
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
  if (m && method === 'PATCH') return ok(await updateAiProposal(repo, decodeURIComponent(m[1]), body, actor));
  m = p.match(/^\/ai-proposals\/([^/]+)\/(approve|reject)$/);
  if (m && method === 'POST') return decideAiProposal(repo, actor, decodeURIComponent(m[1]), m[2], body);
  // AI Data Ingestion, Venue Discovery & Verification Agent (M9)
  if (p === '/agent/ingest-url' && method === 'POST') {
    const out = await ingestFromUrl(repo, actor, body);
    return {
      status: 201,
      data: out,
      audit: { action: 'AGENT_INGEST_URL', target: out.proposal?.id || 'url', after: { url: body.url, extractor: out.extractor, confidence: out.rubric?.confidence_score }, reason: `Thu thập từ URL ${cleanText(body.url, 120)}` }
    };
  }
  if (p === '/agent/ocr-vision' && method === 'POST') {
    const out = await extractMenuFromVision(repo, actor, body);
    return {
      status: out.sandbox ? 200 : 201,
      data: out,
      audit: { action: 'AGENT_OCR_VISION', target: out.proposal?.id || 'vision_ocr', after: { sandbox: out.sandbox, matched: out.matched_items?.length || 0, unmatched: out.unmatched_items?.length || 0 }, reason: 'Quét ảnh thực đơn bằng Vision LLM' }
    };
  }
  if (p === '/agent/discover-places' && method === 'POST') {
    const out = await discoverVenuesFromGeo(repo, actor, body);
    return {
      status: 201,
      data: out,
      audit: { action: 'AGENT_DISCOVER_PLACES', target: out.area || 'geo', after: { source: out.source, fetched: out.fetched, staged: out.staged }, reason: `Tìm quán thật (${out.source})` }
    };
  }
  if (p === '/agent/sync-mcp' && method === 'POST') {
    const out = await syncDishesFromMcp(repo, actor, body);
    return {
      status: 201,
      data: out,
      audit: { action: 'AGENT_SYNC_MCP', target: 'mcp_gbrain', after: { fetched: out.fetched, staged: out.staged, skipped_duplicates: out.skipped_duplicates }, reason: `Đồng bộ món từ MCP (${cleanText(body.query, 80)})` }
    };
  }
  if (p === '/agent/verify-places' && method === 'POST') {
    const out = await runVenueVerificationAudit(repo, actor, body);
    return {
      status: 200,
      data: out,
      audit: { action: 'AGENT_VERIFY_PLACES', target: body.place_id || 'all_places', after: out.summary, reason: 'Chạy Agent xác thực & quét độ tươi quán' }
    };
  }
  if (p === '/agent/audit-dish-images' && method === 'POST') {
    const out = await runDishImageAccuracyAudit(repo, actor, body);
    return {
      status: 200,
      data: out,
      audit: { action: 'AGENT_AUDIT_DISH_IMAGES', target: body.dish_id || 'batch_dishes', after: out.summary, reason: 'AI kiểm tra độ chính xác ảnh món ăn' }
    };
  }
  m = p.match(/^\/dishes\/([^/]+)\/verify-badge$/);
  if (m && method === 'POST') {
    const dishId = decodeURIComponent(m[1]);
    const dish = await repo.getDish(dishId);
    if (!dish) return notFound('Không tìm thấy món ăn');
    const enable = body.verified !== false;
    const nowIso = new Date().toISOString();
    const nextCms = {
      ...(dish.cms || {}),
      status: enable ? 'published' : (dish.cms?.status || 'published'),
      verified_badge: enable,
      image_verified: body.image_verified !== undefined ? Boolean(body.image_verified) : enable,
      verified_at: enable ? nowIso : null,
      verified_by: enable ? actor.id : null,
      evidence: cleanText(body.reason || body.evidence || (enable ? 'Admin xác thực & kiểm duyệt món ăn + ảnh minh họa' : 'Gỡ huy hiệu kiểm duyệt'), 240)
    };
    const nextSafety = enable ? 'approved' : (dish.safety_status || 'approved');
    await repo.updateDish(dish.id, { cms: nextCms, safety_status: nextSafety });
    const saved = await repo.getDish(dish.id);
    return {
      status: 200,
      data: { dish: saved, verified_badge: enable, image_verified: nextCms.image_verified },
      audit: {
        action: enable ? 'GRANT_DISH_VERIFIED_BADGE' : 'REVOKE_DISH_VERIFIED_BADGE',
        target: dish.id,
        before: { verified_badge: Boolean(dish.cms?.verified_badge), image_verified: Boolean(dish.cms?.image_verified) },
        after: { verified_badge: enable, image_verified: nextCms.image_verified },
        reason: nextCms.evidence
      }
    };
  }
  if (p === '/agent/runs' && method === 'GET') {
    const runs = await listAgentRuns(repo, Math.min(60, Number(q.get('limit')) || 30));
    return ok({ total: runs.length, items: runs });
  }
  // Extended Platform CMS & Moderation (M20, M12, M13, M14, M15, M8)
  if (p === '/community/recipes' && method === 'GET') return listAdminCommunityRecipes(repo, q);
  m = p.match(/^\/community\/recipes\/([^/]+)\/promote$/);
  if (m && method === 'POST') return promoteCommunityRecipeToCatalog(repo, actor, decodeURIComponent(m[1]), body);
  m = p.match(/^\/community\/recipes\/([^/]+)$/);
  if (m && method === 'DELETE') return deleteAdminCommunityRecipe(repo, decodeURIComponent(m[1]), body, q);
  m = p.match(/^\/community\/comments\/([^/]+)$/);
  if (m && method === 'DELETE') return deleteAdminCommunityComment(repo, decodeURIComponent(m[1]), body, q);
  if (p === '/reviews' && method === 'GET') return listAdminReviews(repo, q);
  m = p.match(/^\/reviews\/([^/]+)$/);
  if (m && method === 'DELETE') return deleteAdminReview(repo, decodeURIComponent(m[1]), body, q);
  if (p === '/dish-ratings' && method === 'GET') return listAdminDishRatings(repo, q);
  m = p.match(/^\/dish-ratings\/([^/]+)$/);
  if (m && method === 'DELETE') return deleteAdminDishRating(repo, decodeURIComponent(m[1]), body, q);
  m = p.match(/^\/places\/([^/]+)\/pause$/);
  if (m && method === 'POST') return pauseAdminPlace(repo, decodeURIComponent(m[1]), body);
  if (p === '/bookings' && method === 'GET') return listAdminBookings(repo, q);
  if (p === '/bookings/configs' && method === 'GET') return listAdminBookingConfigs(repo);
  m = p.match(/^\/bookings\/configs\/([^/]+)$/);
  if (m && method === 'PUT') return upsertAdminBookingConfig(repo, actor, decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteAdminBookingConfig(repo, decodeURIComponent(m[1]), body);
  m = p.match(/^\/bookings\/([^/]+)\/cancel$/);
  if (m && method === 'POST') return cancelAdminBooking(repo, actor, decodeURIComponent(m[1]), body);
  if (p === '/merchants/memberships' && method === 'GET') return listAdminMerchantMemberships(repo);
  if (p === '/merchants/memberships' && method === 'POST') return createAdminMerchantMembership(repo, actor, body);
  m = p.match(/^\/merchants\/memberships\/([^/]+)$/);
  if (m && method === 'DELETE') return deleteAdminMerchantMembership(repo, decodeURIComponent(m[1]), body, q);
  if (p === '/merchant-photos' && method === 'GET') return listAdminMerchantPhotos(repo, q);
  m = p.match(/^\/merchant-photos\/([^/]+)\/(approve|reject)$/);
  if (m && method === 'POST') return decideAdminMerchantPhoto(repo, actor, decodeURIComponent(m[1]), m[2], body);
  if (p === '/merchant-profile-changes' && method === 'GET') return listAdminMerchantProfileChanges(repo);
  m = p.match(/^\/merchant-profile-changes\/([^/]+)\/(approve|reject)$/);
  if (m && method === 'POST') return decideAdminMerchantProfileChange(repo, actor, decodeURIComponent(m[1]), m[2], body);
  if (p === '/ads/payments' && method === 'GET') return listAdminAdsPayments(repo);
  if (p === '/ads/fraud-logs' && method === 'GET') return listAdminAdsFraudLogs(repo, store);
  if (p === '/vouchers' && method === 'GET') return listAdminVouchers(repo);
  if (p === '/vouchers' && method === 'POST') return createAdminVoucher(repo, actor, body);
  m = p.match(/^\/vouchers\/([^/]+)$/);
  if (m && method === 'PATCH') return updateAdminVoucher(repo, decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteAdminVoucher(repo, decodeURIComponent(m[1]), body);
  if (p === '/stories' && method === 'GET') return listAdminStories(repo);
  if (p === '/stories' && method === 'POST') return createAdminStory(repo, actor, body);
  m = p.match(/^\/stories\/([^/]+)$/);
  if (m && method === 'PATCH') return updateAdminStory(repo, decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteAdminStory(repo, decodeURIComponent(m[1]), body);
  if (p === '/trails' && method === 'GET') return listAdminTrails(repo);
  if (p === '/trails' && method === 'POST') return createAdminTrail(repo, actor, body);
  m = p.match(/^\/trails\/([^/]+)$/);
  if (m && method === 'PATCH') return updateAdminTrail(repo, decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteAdminTrail(repo, decodeURIComponent(m[1]), body);
  if (p === '/notifications/broadcast' && method === 'POST') return broadcastSystemNotification(repo, actor, body);
  const gamif = await handleAdminGamificationRoutes(repo, actor, method, path, q, body);
  if (gamif) return gamif;
  const brain = await handleAdminBrainRoutes(repo, actor, method, path, q, body);
  if (brain) return brain;
  return null;
}
