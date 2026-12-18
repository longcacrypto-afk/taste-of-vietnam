// =============================================================================
// Admin routes for Community Contribution Hub, Mini-game Studio & Gamification
// Called from handleAdminConsole inside repo.atomic() so every mutation is
// RBAC-verified and atomically audited into rbac_audit_logs.
// =============================================================================
import crypto from 'node:crypto';
import { PolicyError } from '../services/adminPolicy.js';
import { cleanText } from './router.js';
import { moduleStore } from '../modules/moduleStore.js';
import { decideAiProposal } from '../services/adminAiCopilot.js';
import {
  getGamifConfig,
  saveGamifConfig,
  getMinigameConfig,
  saveMinigameConfig,
  getMinigameAnalytics,
  listQuests,
  ensureQuestsSeeded,
  appendPointsLedger,
  notifyUserCommunity,
  buildLeaderboard
} from '../services/gamificationService.js';

const ok = data => ({ status: 200, data });
const changed = (data, action, target, before, after, reason, status = 200) =>
  ({ status, data, audit: { action, target, before: structuredClone(before ?? null), after: structuredClone(after ?? null), reason } });

function reasonOf(body, min = 3) {
  if (typeof body.reason !== 'string' || body.reason.length > 1000) throw new PolicyError(400, 'Cần lý do bằng chữ, tối đa 1000 ký tự');
  const s = cleanText(body.reason, 1000);
  if (s.length < min) throw new PolicyError(400, `Cần nêu lý do (ít nhất ${min} ký tự)`);
  return s;
}

export async function handleAdminGamificationRoutes(repo, actor, method, path, q, body) {
  const ms = moduleStore(repo);

  // ===========================================================================
  // 1. TRUNG TÂM ĐÓNG GÓP CỘNG ĐỒNG (Contribution Hub)
  // ===========================================================================
  if (path === '/api/v1/admin/contributions' && method === 'GET') {
    const statusFilter = cleanText(q.get('status') || '', 24);
    const [proposals, dishRatings, tickets, dishes, users] = await Promise.all([
      ms.list('M9', 'ai_proposal'),
      ms.list('M12', 'dish_rating'),
      ms.list('SYS', 'ticket'),
      repo.listDishes(),
      repo.listUsersForAdmin()
    ]);
    const dishMap = new Map(dishes.map(d => [d.id, d.name]));
    const userMap = new Map(users.map(u => [u.id, u.name || u.email || u.id]));

    const userProps = proposals.filter(p => p.source === 'community_user' || p.source === 'community_promoted');
    const placeSuggestions = userProps
      .filter(p => p.entity_type === 'place')
      .filter(p => !statusFilter || statusFilter === 'all' || p.status === statusFilter)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .map(p => ({
        id: p.id,
        entity_type: 'place',
        name: p.payload?.name || p.draft?.name || 'Quán đề xuất',
        address: p.payload?.address || p.draft?.address || '',
        phone: p.payload?.phone || null,
        maps_url: p.payload?.maps_url || null,
        missing_coordinates: !!p.payload?.missing_coordinates,
        duplicate_warning: p.duplicate_warning || null,
        matched_menu_count: Array.isArray(p.payload?.menu) ? p.payload.menu.length : 0,
        suggested_dishes: Array.isArray(p.payload?.suggested_dishes) ? p.payload.suggested_dishes : [],
        prompt: p.prompt || '',
        submitted_by: p.submitted_by || p.owner_id || null,
        submitted_by_name: p.submitted_by_name || userMap.get(p.owner_id) || 'Thành viên',
        status: p.status || 'pending_review',
        reject_reason: p.reject_reason || null,
        created_at: p.created_at
      }));

    const dishEdits = userProps
      .filter(p => p.entity_type === 'dish_update')
      .filter(p => !statusFilter || statusFilter === 'all' || p.status === statusFilter)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .map(p => ({
        id: p.id,
        entity_type: 'dish_update',
        target_dish_id: p.target_dish_id || null,
        dish_name: dishMap.get(p.target_dish_id) || p.payload?.name || 'Món ăn',
        feedback_type: p.feedback_type || 'recipe_improve',
        wrong_image_report: !!p.wrong_image_report,
        allergen_warnings: Array.isArray(p.allergen_warnings) ? p.allergen_warnings : [],
        before_snapshot: p.before_snapshot || null,
        prompt: p.prompt || '',
        submitted_by: p.submitted_by || p.owner_id || null,
        submitted_by_name: p.submitted_by_name || userMap.get(p.owner_id) || 'Thành viên',
        status: p.status || 'pending_review',
        reject_reason: p.reject_reason || null,
        created_at: p.created_at
      }));

    const cooksnaps = dishRatings
      .filter(r => !!r.photo_url)
      .filter(r => {
        if (!statusFilter || statusFilter === 'all') return true;
        if (statusFilter === 'featured') return r.featured === true && !r.admin_hidden;
        if (statusFilter === 'hidden') return r.admin_hidden === true;
        return !r.admin_hidden;
      })
      .sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')))
      .slice(0, 60)
      .map(r => ({
        id: r.id,
        dish_id: r.dish_id,
        dish_name: r.dish_name || dishMap.get(r.dish_id) || r.dish_id,
        author_id: r.owner_id || null,
        author_name: r.author_name || userMap.get(r.owner_id) || 'Thực khách',
        rating: r.rating,
        comment: r.comment || '',
        photo_url: r.photo_url,
        featured: !!r.featured,
        admin_hidden: !!r.admin_hidden,
        helpful_count: Array.isArray(r.helpful_by) ? r.helpful_by.length : 0,
        created_at: r.updated_at || r.created_at
      }));

    const feedbacks = tickets
      .filter(t => t.category === 'user_feedback')
      .filter(t => !statusFilter || statusFilter === 'all' || t.status === statusFilter)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .slice(0, 60)
      .map(t => ({
        id: t.id,
        subject: t.subject || 'Góp ý ứng dụng',
        detail: t.detail || '',
        feedback_type: t.feedback_type || 'idea',
        rating: t.rating ?? null,
        page_route: t.page_route || '/',
        status: t.status || 'open',
        admin_note: t.admin_note || null,
        created_by: t.created_by || t.owner_id || null,
        created_by_name: t.created_by_name || userMap.get(t.owner_id) || 'Thành viên',
        created_at: t.created_at
      }));

    const counts = {
      place_pending: userProps.filter(p => p.entity_type === 'place' && p.status === 'pending_review').length,
      dish_pending: userProps.filter(p => p.entity_type === 'dish_update' && p.status === 'pending_review').length,
      cooksnaps_total: dishRatings.filter(r => !!r.photo_url && !r.admin_hidden).length,
      cooksnaps_featured: dishRatings.filter(r => !!r.photo_url && r.featured === true && !r.admin_hidden).length,
      feedbacks_open: tickets.filter(t => t.category === 'user_feedback' && t.status === 'open').length
    };
    counts.total_pending = counts.place_pending + counts.dish_pending + counts.feedbacks_open;

    return ok({ counts, place_suggestions: placeSuggestions, dish_edits: dishEdits, cooksnaps, feedbacks });
  }

  let m = path.match(/^\/api\/v1\/admin\/contributions\/([^/]+)\/decide$/);
  if (m && method === 'POST') {
    const propId = decodeURIComponent(m[1]);
    const decision = cleanText(body.decision || '', 16);
    if (!['approve', 'reject'].includes(decision)) throw new PolicyError(400, 'decision phải là approve hoặc reject');
    const reason = reasonOf(body, 3);
    const prop = await ms.get(propId);
    if (!prop || prop.module !== 'M9' || prop.kind !== 'ai_proposal') throw new PolicyError(404, 'Không tìm thấy đóng góp này');
    const submitterId = prop.submitted_by || prop.owner_id || null;
    const itemName = prop.payload?.name || prop.draft?.name || 'Đóng góp của bạn';

    const res = await decideAiProposal(repo, actor, propId, decision, { reason });
    const cfg = await getGamifConfig(ms);
    let bonusAwarded = 0;

    if (decision === 'approve' && submitterId) {
      const extraBonus = Number(body.bonus_points);
      bonusAwarded = Number.isFinite(extraBonus) && extraBonus > 0 ? Math.min(200, Math.trunc(extraBonus)) : 0;
      if (bonusAwarded > 0) {
        await appendPointsLedger(ms, {
          userId: submitterId,
          delta: bonusAwarded,
          source: 'contribution_bonus',
          refId: propId,
          note: `Thưởng thêm khi Admin duyệt đóng góp "${itemName}"`,
          actorId: actor.id
        });
      }
      const totalPts = (Number(cfg.points.approved_suggestion) || 30) + bonusAwarded;
      await notifyUserCommunity(ms, submitterId, {
        title: `🎉 Đóng góp "${itemName}" đã được Admin duyệt!`,
        body: `Cảm ơn bạn đã chung tay bổ sung dữ liệu thật cho Taste of Vietnam. Bạn nhận được +${totalPts} điểm cộng đồng.`,
        tipTitle: 'Đóng góp được duyệt',
        deeplink: 'profile'
      });
    } else if (decision === 'reject' && submitterId) {
      await notifyUserCommunity(ms, submitterId, {
        title: `ℹ️ Phản hồi về đóng góp "${itemName}"`,
        body: `Admin chưa thể duyệt lần này. Lý do: ${reason}. Cảm ơn bạn đã góp ý!`,
        tipTitle: 'Phản hồi kiểm duyệt',
        deeplink: 'profile'
      });
    }

    return changed(
      { ...res, bonus_awarded: bonusAwarded, notified_user: !!submitterId },
      decision === 'approve' ? 'CONTRIBUTION_APPROVE' : 'CONTRIBUTION_REJECT',
      propId,
      { status: prop.status, name: itemName },
      { status: decision === 'approve' ? 'approved' : 'rejected', bonus_awarded: bonusAwarded },
      reason
    );
  }

  m = path.match(/^\/api\/v1\/admin\/cooksnaps\/([^/]+)\/moderate$/);
  if (m && method === 'POST') {
    const id = decodeURIComponent(m[1]);
    const action = cleanText(body.action || '', 24);
    if (!['feature', 'unfeature', 'hide', 'restore'].includes(action)) {
      throw new PolicyError(400, 'action phải là feature, unfeature, hide hoặc restore');
    }
    const reason = reasonOf(body, 3);
    const rec = await ms.get(id);
    if (!rec || rec.module !== 'M12' || rec.kind !== 'dish_rating' || !rec.photo_url) {
      throw new PolicyError(404, 'Không tìm thấy ảnh Cooksnap này');
    }
    const before = { featured: !!rec.featured, admin_hidden: !!rec.admin_hidden };
    const patch = {
      featured: action === 'feature' ? true : action === 'unfeature' ? false : !!rec.featured,
      admin_hidden: action === 'hide' ? true : action === 'restore' ? false : !!rec.admin_hidden,
      moderated_at: new Date().toISOString(),
      moderated_by: actor.id,
      moderation_reason: reason
    };
    const next = await ms.update(id, cur => ({ ...cur, ...patch }));
    const cfg = await getGamifConfig(ms);
    if (action === 'feature' && !before.featured && rec.owner_id) {
      await notifyUserCommunity(ms, rec.owner_id, {
        title: `🌟 Ảnh Cooksnap món "${rec.dish_name || rec.dish_id}" được chọn Nổi bật!`,
        body: `Ảnh thành phẩm của bạn được Admin gắn nhãn Cooksnap nổi bật (+${cfg.points.cooksnap_featured || 20} điểm thưởng).`,
        tipTitle: 'Cooksnap nổi bật',
        deeplink: 'profile'
      });
    } else if (action === 'hide' && rec.owner_id) {
      await notifyUserCommunity(ms, rec.owner_id, {
        title: `ℹ️ Ảnh Cooksnap đã được tạm ẩn`,
        body: `Ảnh của bạn cho món "${rec.dish_name || rec.dish_id}" tạm ẩn bởi quản trị viên. Lý do: ${reason}.`,
        tipTitle: 'Kiểm duyệt cộng đồng',
        deeplink: 'profile'
      });
    }
    return changed(
      { id: next.id, featured: !!next.featured, admin_hidden: !!next.admin_hidden },
      `COOKSNAP_${action.toUpperCase()}`,
      id,
      before,
      { featured: !!next.featured, admin_hidden: !!next.admin_hidden },
      reason
    );
  }

  m = path.match(/^\/api\/v1\/admin\/feedbacks\/([^/]+)\/status$/);
  if (m && method === 'POST') {
    const id = decodeURIComponent(m[1]);
    const status = cleanText(body.status || '', 24);
    if (!['open', 'reviewed', 'implemented', 'closed'].includes(status)) {
      throw new PolicyError(400, 'status phải là open, reviewed, implemented hoặc closed');
    }
    const reason = reasonOf(body, 3);
    const rec = await ms.get(id);
    if (!rec || rec.module !== 'SYS' || rec.kind !== 'ticket') throw new PolicyError(404, 'Không tìm thấy góp ý này');
    const before = { status: rec.status };
    const bonus = Math.max(0, Math.min(100, Math.trunc(Number(body.reward_points) || 0)));
    const next = await ms.update(id, cur => ({
      ...cur,
      status,
      admin_note: reason,
      updated_at: new Date().toISOString()
    }));
    const userId = rec.created_by || rec.owner_id || null;
    if (userId && (status === 'implemented' || bonus > 0)) {
      if (bonus > 0) {
        await appendPointsLedger(ms, {
          userId,
          delta: bonus,
          source: 'feedback_reward',
          refId: id,
          note: `Cảm ơn góp ý ứng dụng: ${reason}`,
          actorId: actor.id
        });
      }
      await notifyUserCommunity(ms, userId, {
        title: status === 'implemented' ? '✅ Góp ý của bạn đã được cập nhật vào ứng dụng!' : '💬 Phản hồi góp ý từ Taste of Vietnam',
        body: `${reason}${bonus > 0 ? ` (+${bonus} điểm thưởng cộng đồng)` : ''}`,
        tipTitle: 'Phản hồi góp ý',
        deeplink: 'profile'
      });
    }
    return changed(
      { id: next.id, status: next.status, reward_points: bonus },
      'FEEDBACK_STATUS_UPDATE',
      id,
      before,
      { status: next.status, reward_points: bonus },
      reason
    );
  }

  // ===========================================================================
  // 2. MINI-GAME STUDIO (Admin)
  // ===========================================================================
  if (path === '/api/v1/admin/minigames' && method === 'GET') {
    const [analytics, vouchers] = await Promise.all([
      getMinigameAnalytics(ms),
      ms.list('M13', 'voucher')
    ]);
    const activeVouchers = vouchers
      .filter(v => v.active !== false && (!v.expires_at || Date.parse(v.expires_at) > Date.now()))
      .map(v => ({ id: v.id, code: v.code, title: v.title }));
    return ok({ ...analytics, available_vouchers: activeVouchers });
  }

  if (path === '/api/v1/admin/minigames/config' && method === 'PUT') {
    const reason = reasonOf(body, 3);
    const before = await getMinigameConfig(ms);
    const patch = {};
    if (body.modes && typeof body.modes === 'object') {
      patch.modes = {};
      for (const k of ['wheel', 'duel', 'blindbox', 'fortune']) {
        if (!body.modes[k]) continue;
        patch.modes[k] = {
          enabled: body.modes[k].enabled !== false,
          label: cleanText(body.modes[k].label, 40) || before.modes[k].label,
          subtitle: cleanText(body.modes[k].subtitle, 100) || before.modes[k].subtitle,
          reward_points: Math.max(0, Math.min(100, Math.trunc(Number(body.modes[k].reward_points ?? before.modes[k].reward_points) || 0)))
        };
      }
      if (!Object.values({ ...before.modes, ...patch.modes }).some(x => x.enabled)) {
        throw new PolicyError(400, 'Cần bật ít nhất 1 chế độ Mini-game');
      }
    }
    if (body.daily_reward_limit !== undefined) {
      patch.daily_reward_limit = Math.max(0, Math.min(20, Math.trunc(Number(body.daily_reward_limit) || 0)));
    }
    if (body.campaign && typeof body.campaign === 'object') {
      const bMax = body.campaign.budget_max === '' || body.campaign.budget_max === null || body.campaign.budget_max === undefined
        ? null : Math.max(15000, Math.min(500000, Math.trunc(Number(body.campaign.budget_max) || 0)));
      const reg = ['bac', 'trung', 'nam', ''].includes(String(body.campaign.region || '')) ? String(body.campaign.region || '') : '';
      patch.campaign = {
        active: body.campaign.active === true,
        title: cleanText(body.campaign.title, 80),
        subtitle: cleanText(body.campaign.subtitle, 160),
        region: reg,
        budget_max: bMax
      };
    }
    if (Array.isArray(body.blind_boxes) && body.blind_boxes.length === 4) {
      patch.blind_boxes = body.blind_boxes.map((b, i) => ({
        id: i,
        name: cleanText(b.name, 40) || before.blind_boxes[i].name,
        tag: cleanText(b.tag, 30) || before.blind_boxes[i].tag,
        emoji: cleanText(b.emoji, 6) || before.blind_boxes[i].emoji,
        bg: before.blind_boxes[i].bg,
        ribbon: before.blind_boxes[i].ribbon
      }));
    }
    if (Array.isArray(body.fortune_sticks) && body.fortune_sticks.length >= 3) {
      const rots = ['-16deg', '-10deg', '-5deg', '0deg', '5deg', '11deg', '16deg'];
      patch.fortune_sticks = body.fortune_sticks.slice(0, 12).map((s, i) => ({
        id: i + 1,
        num: cleanText(s.num, 6) || String((i + 1) * 6).padStart(2, '0'),
        rot: rots[i % rots.length],
        rank: cleanText(s.rank, 24) || 'ĐẠI CÁT',
        quote: cleanText(s.quote, 220) || 'Chúc bạn một bữa ăn thật ngon miệng!'
      }));
    }
    if (body.voucher_drop && typeof body.voucher_drop === 'object') {
      const vId = cleanText(body.voucher_drop.voucher_id || '', 60) || null;
      if (body.voucher_drop.enabled === true && !vId) {
        throw new PolicyError(400, 'Cần chọn 1 Voucher thật từ kho M13 khi bật thưởng rơi Voucher');
      }
      if (vId) {
        const v = await ms.get(vId);
        if (!v || v.module !== 'M13' || v.kind !== 'voucher') throw new PolicyError(404, 'Voucher M13 không tồn tại');
      }
      patch.voucher_drop = {
        enabled: body.voucher_drop.enabled === true,
        voucher_id: vId,
        drop_rate_pct: Math.max(1, Math.min(100, Math.trunc(Number(body.voucher_drop.drop_rate_pct) || 15))),
        daily_cap: Math.max(1, Math.min(200, Math.trunc(Number(body.voucher_drop.daily_cap) || 5)))
      };
    }
    const after = await saveMinigameConfig(ms, patch);
    return changed({ config: after }, 'MINIGAME_CONFIG_UPDATE', 'M12-MINIGAME-CONFIG', before, after, reason);
  }

  // ===========================================================================
  // 3. GAMIFICATION, QUESTS, LEADERBOARD & REWARDS (Admin)
  // ===========================================================================
  if (path === '/api/v1/admin/gamification/overview' && method === 'GET') {
    const period = ['week', 'month', 'all'].includes(q.get('period')) ? q.get('period') : 'all';
    const [cfg, quests, leaderboard, ledgerAll, redemptions, vouchers, users, referrals, tasteMatches] = await Promise.all([
      getGamifConfig(ms),
      listQuests(ms),
      buildLeaderboard(repo, ms, { period, includeHidden: true, limit: 50 }),
      ms.list('M12', 'points_ledger'),
      ms.list('M12', 'user_reward'),
      ms.list('M13', 'voucher'),
      repo.listUsersForAdmin(),
      ms.list('M12', 'referral'),
      ms.list('M12', 'taste_match')
    ]);
    const userMap = new Map(users.map(u => [u.id, u.name || u.email || u.id]));
    const activeVouchers = vouchers
      .filter(v => v.active !== false && (!v.expires_at || Date.parse(v.expires_at) > Date.now()))
      .map(v => ({ id: v.id, code: v.code, title: v.title }));

    const recentLedger = [...ledgerAll]
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .slice(0, 40)
      .map(l => ({
        id: l.id,
        user_id: l.owner_id,
        user_name: userMap.get(l.owner_id) || l.owner_id,
        delta: l.delta,
        source: l.source,
        note: l.note,
        actor_id: l.actor_id || null,
        created_at: l.created_at
      }));

    const recentRedemptions = [...redemptions]
      .sort((a, b) => String(b.redeemed_at || b.created_at || '').localeCompare(String(a.redeemed_at || a.created_at || '')))
      .slice(0, 30)
      .map(r => ({
        id: r.id,
        user_id: r.owner_id,
        user_name: userMap.get(r.owner_id) || r.owner_id,
        reward_id: r.reward_id,
        reward_name: r.reward_name || r.title_text || r.voucher_id,
        type: r.type,
        cost_points: r.cost_points,
        redeemed_at: r.redeemed_at || r.created_at
      }));

    const refCounts = new Map();
    for (const rf of referrals) {
      refCounts.set(rf.referrer_id, (refCounts.get(rf.referrer_id) || 0) + 1);
    }
    const topReferrers = [...refCounts.entries()]
      .map(([uid, cnt]) => ({ user_id: uid, user_name: userMap.get(uid) || uid, count: cnt }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return ok({
      config: cfg,
      quests,
      leaderboard,
      recent_ledger: recentLedger,
      recent_redemptions: recentRedemptions,
      available_vouchers: activeVouchers,
      referrals: {
        total: referrals.length,
        top_referrers: topReferrers,
        taste_matches_created: tasteMatches.length,
        taste_matches_compared: tasteMatches.reduce((s, t) => s + (Number(t.compares_count) || 0), 0)
      },
      summary: {
        active_quests: quests.filter(x => x.active !== false).length,
        active_rewards: cfg.reward_catalog.filter(x => x.active !== false).length,
        total_redemptions: redemptions.length,
        total_ledger_entries: ledgerAll.length,
        ranked_users: leaderboard.total,
        total_referrals: referrals.length,
        taste_matches: tasteMatches.length
      }
    });
  }

  if (path === '/api/v1/admin/gamification/config' && method === 'PUT') {
    const reason = reasonOf(body, 3);
    const before = await getGamifConfig(ms);
    const patch = {};
    if (body.points && typeof body.points === 'object') {
      patch.points = {};
      for (const [k, v] of Object.entries(body.points)) {
        if (k in before.points) patch.points[k] = Math.max(0, Math.min(500, Math.trunc(Number(v) || 0)));
      }
    }
    if (body.daily_caps && typeof body.daily_caps === 'object') {
      patch.daily_caps = {};
      for (const [k, v] of Object.entries(body.daily_caps)) {
        if (k in before.daily_caps) patch.daily_caps[k] = Math.max(1, Math.min(50, Math.trunc(Number(v) || 1)));
      }
    }
    if (Array.isArray(body.ranks) && body.ranks.length >= 2) {
      patch.ranks = body.ranks.slice(0, 10).map((r, i) => ({
        tier: i + 1,
        min: Math.max(0, Math.min(100000, Math.trunc(Number(r.min) || 0))),
        title: cleanText(r.title, 40) || `Hạng ${i + 1}`,
        icon: cleanText(r.icon, 6) || '🏅'
      })).sort((a, b) => a.min - b.min);
    }
    if (Array.isArray(body.custom_badges)) {
      const allowedMetrics = ['pho_bac', 'eat_clean_run', 'bh_places', 'longest_streak', 'regions', 'cooksnaps', 'verified_reviews', 'approved_suggestions', 'recipes', 'minigame_commits', 'lifetime_points', 'manual'];
      patch.custom_badges = body.custom_badges.slice(0, 30).map((b, i) => ({
        id: cleanText(b.id, 40) || `custom-${Date.now()}-${i}`,
        icon: cleanText(b.icon, 6) || '🏅',
        name: cleanText(b.name, 50) || 'Huy hiệu đặc biệt',
        goal: Math.max(1, Math.min(10000, Math.trunc(Number(b.goal) || 1))),
        rule: cleanText(b.rule, 160) || '',
        metric: allowedMetrics.includes(b.metric) ? b.metric : 'manual',
        active: b.active !== false
      }));
    }
    if (Array.isArray(body.reward_catalog)) {
      patch.reward_catalog = body.reward_catalog.slice(0, 30).map((r, i) => ({
        id: cleanText(r.id, 40) || `RWD-${Date.now()}-${i}`,
        type: r.type === 'voucher' ? 'voucher' : 'title',
        name: cleanText(r.name, 80) || 'Phần thưởng',
        description: cleanText(r.description, 200) || '',
        cost_points: Math.max(1, Math.min(100000, Math.trunc(Number(r.cost_points) || 50))),
        title_text: r.type === 'voucher' ? null : (cleanText(r.title_text || r.name, 40) || 'Danh hiệu'),
        icon: cleanText(r.icon, 6) || (r.type === 'voucher' ? '🎟️' : '🏅'),
        voucher_id: r.type === 'voucher' ? (cleanText(r.voucher_id, 60) || null) : null,
        limit_per_user: Math.max(1, Math.min(20, Math.trunc(Number(r.limit_per_user) || 1))),
        active: r.active !== false
      }));
    }
    const after = await saveGamifConfig(ms, patch);
    return changed({ config: after }, 'GAMIFICATION_CONFIG_UPDATE', 'M12-GAMIF-CONFIG', before, after, reason);
  }

  // Quests CRUD
  if (path === '/api/v1/admin/gamification/quests' && method === 'POST') {
    const reason = reasonOf(body, 3);
    await ensureQuestsSeeded(ms);
    const title = cleanText(body.title, 80);
    if (title.length < 3) throw new PolicyError(400, 'Tên nhiệm vụ tối thiểu 3 ký tự');
    const period = ['daily', 'weekly', 'event'].includes(body.period) ? body.period : 'daily';
    const allowedMetrics = ['eaten_today', 'eaten_week', 'minigame_commits_today', 'minigame_commits_week', 'cooksnaps_week', 'reviews_week', 'regions_week', 'streak_days'];
    const metric = allowedMetrics.includes(body.metric) ? body.metric : 'eaten_today';
    const goal = Math.max(1, Math.min(100, Math.trunc(Number(body.goal) || 1)));
    const reward_points = Math.max(1, Math.min(500, Math.trunc(Number(body.reward_points) || 15)));
    const id = `QUEST-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const data = {
      title,
      description: cleanText(body.description, 200),
      period,
      metric,
      goal,
      reward_points,
      icon: cleanText(body.icon, 6) || '🎯',
      active: body.active !== false
    };
    const rec = await ms.insert({ module: 'M12', kind: 'quest', id, data });
    return changed({ quest: rec }, 'QUEST_CREATE', id, null, rec, reason, 201);
  }

  m = path.match(/^\/api\/v1\/admin\/gamification\/quests\/([^/]+)$/);
  if (m && (method === 'PATCH' || method === 'DELETE')) {
    const qId = decodeURIComponent(m[1]);
    const reason = reasonOf(body, 3);
    await ensureQuestsSeeded(ms);
    const existing = await ms.get(qId);
    if (!existing || existing.module !== 'M12' || existing.kind !== 'quest') throw new PolicyError(404, 'Không tìm thấy nhiệm vụ');
    if (method === 'DELETE') {
      await ms.remove(qId);
      return changed({ deleted: true, id: qId }, 'QUEST_DELETE', qId, existing, null, reason);
    }
    const patch = {};
    if (body.title !== undefined) {
      const t = cleanText(body.title, 80);
      if (t.length < 3) throw new PolicyError(400, 'Tên nhiệm vụ tối thiểu 3 ký tự');
      patch.title = t;
    }
    if (body.description !== undefined) patch.description = cleanText(body.description, 200);
    if (body.period !== undefined && ['daily', 'weekly', 'event'].includes(body.period)) patch.period = body.period;
    if (body.goal !== undefined) patch.goal = Math.max(1, Math.min(100, Math.trunc(Number(body.goal) || 1)));
    if (body.reward_points !== undefined) patch.reward_points = Math.max(1, Math.min(500, Math.trunc(Number(body.reward_points) || 10)));
    if (body.icon !== undefined) patch.icon = cleanText(body.icon, 6) || '🎯';
    if (body.active !== undefined) patch.active = body.active === true;
    const next = await ms.update(qId, cur => ({ ...cur, ...patch }));
    return changed({ quest: next }, 'QUEST_UPDATE', qId, existing, next, reason);
  }

  // Manual Point Adjustment or Badge Grant (audited + M8 notification)
  m = path.match(/^\/api\/v1\/admin\/gamification\/users\/([^/]+)\/adjust-points$/);
  if (m && method === 'POST') {
    const targetUserId = decodeURIComponent(m[1]);
    const reason = reasonOf(body, 3);
    const targetUser = await repo.getUser(targetUserId);
    if (!targetUser) throw new PolicyError(404, 'Không tìm thấy tài khoản người dùng');

    const delta = Math.trunc(Number(body.delta) || 0);
    const grantBadgeId = cleanText(body.grant_badge_id || '', 60) || null;
    if (delta === 0 && !grantBadgeId) throw new PolicyError(400, 'Cần nhập số điểm điều chỉnh (khác 0) hoặc chọn huy hiệu trao tặng');
    if (Math.abs(delta) > 5000) throw new PolicyError(400, 'Mỗi lần điều chỉnh tối đa ±5.000 điểm');

    let ledgerEntry = null;
    if (delta !== 0) {
      ledgerEntry = await appendPointsLedger(ms, {
        userId: targetUserId,
        delta,
        source: delta > 0 ? 'admin_grant' : 'admin_deduct',
        note: reason,
        actorId: actor.id
      });
    }
    let badgeGranted = null;
    if (grantBadgeId) {
      const bid = `BADGE-${grantBadgeId}-${targetUserId}`.slice(0, 120);
      const ex = await ms.get(bid);
      if (!ex) {
        badgeGranted = await ms.insert({
          module: 'M12',
          kind: 'badge',
          ownerId: targetUserId,
          id: bid,
          data: { badge_id: grantBadgeId, earned_at: new Date().toISOString(), granted_by_admin: actor.id, reason }
        });
      } else {
        badgeGranted = ex;
      }
    }

    await notifyUserCommunity(ms, targetUserId, {
      title: delta > 0 ? `🎁 Bạn vừa nhận +${delta} điểm thưởng từ Taste of Vietnam!` : delta < 0 ? `ℹ️ Điều chỉnh điểm tài khoản (${delta} điểm)` : `🏅 Bạn vừa được trao tặng huy hiệu đặc biệt!`,
      body: `Lý do: ${reason}`,
      tipTitle: 'Điểm & Huy hiệu',
      deeplink: 'profile'
    });

    return changed(
      { user_id: targetUserId, delta, ledger_entry: ledgerEntry, badge_granted: badgeGranted ? grantBadgeId : null },
      'GAMIFICATION_USER_ADJUST',
      targetUserId,
      null,
      { delta, grant_badge_id: grantBadgeId },
      reason
    );
  }

  // Leaderboard Anti-Spam Hide/Unhide
  m = path.match(/^\/api\/v1\/admin\/gamification\/leaderboard\/([^/]+)\/visibility$/);
  if (m && method === 'POST') {
    const targetUserId = decodeURIComponent(m[1]);
    const reason = reasonOf(body, 3);
    const hidden = body.hidden === true;
    const id = `M12-LBBAN-${targetUserId}`.slice(0, 120);
    const before = await ms.get(id);
    const data = { user_id: targetUserId, hidden, reason, updated_by: actor.id, updated_at: new Date().toISOString() };
    if (before) await ms.update(id, data);
    else await ms.insert({ module: 'M12', kind: 'leaderboard_ban', id, data });
    return changed(
      { user_id: targetUserId, hidden },
      hidden ? 'LEADERBOARD_HIDE_USER' : 'LEADERBOARD_SHOW_USER',
      targetUserId,
      { hidden: !!before?.hidden },
      { hidden },
      reason
    );
  }

  return null;
}
