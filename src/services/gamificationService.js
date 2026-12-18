// =============================================================================
// Gamification, Points Ledger, Quests, Rewards, Leaderboard & Mini-game Studio
// Single source of truth shared across M12 (user gamification), /spin (mini-games),
// M13 (real voucher wallet redemption), M8 (in-app notifications), and M9 (Admin).
// All state lives in moduleStore (Postgres `module_records` + in-memory test store).
// =============================================================================
import crypto from 'node:crypto';
import { localDate, addDays, dayDiff } from '../modules/m11m13_shared.js';

const M = 'M12';
export const GAMIF_CONFIG_ID = 'M12-GAMIF-CONFIG';
export const MINIGAME_CONFIG_ID = 'M12-MINIGAME-CONFIG';

export const DEFAULT_POINT_RULES = {
  eaten: 1,
  review_gps: 10,
  dish_rating: 5,
  cooksnap: 15,
  cooksnap_featured: 20,
  recipe: 20,
  approved_suggestion: 30,
  resolved_report: 15,
  helpful_received: 2,
  minigame_commit: 8,
  poll_vote: 3,
  referral_bonus: 30
};

export const DEFAULT_DAILY_CAPS = {
  eaten_per_day: 3,
  minigame_reward_per_day: 2,
  contribution_submit_per_day: 5
};

export const DEFAULT_RANKS = [
  { tier: 1, min: 0, title: 'Thực khách mới', icon: '🌱' },
  { tier: 2, min: 30, title: 'Người sành ăn', icon: '🥢' },
  { tier: 3, min: 90, title: 'Đầu bếp cộng đồng', icon: '👨‍🍳' },
  { tier: 4, min: 200, title: 'Thổ địa khu vực', icon: '📍' },
  { tier: 5, min: 400, title: 'Đại sứ Ẩm thực Việt', icon: '🏆' }
];

export const BUILTIN_EATING_BADGES = [
  { id: 'pho-bac', icon: '🏆', name: 'Vua Phở Bắc', goal: 3, rule: 'Ăn 3 bữa phở miền Bắc', metric: 'pho_bac', active: true },
  { id: 'eat-clean-7d', icon: '🌿', name: 'Eat Clean 7d', goal: 7, rule: '7 ngày liền, mỗi ngày có 1 bữa ≤ 500 kcal', metric: 'eat_clean_run', active: true },
  { id: 'tho-dia-bien-hoa', icon: '🗺️', name: 'Thổ Địa Biên Hòa', goal: 5, rule: 'Ăn tại 5 quán khác nhau ở Biên Hòa', metric: 'bh_places', active: true },
  { id: 'streak-7', icon: '🔥', name: 'Chuỗi 7 ngày', goal: 7, rule: 'Ghi bữa ăn 7 ngày liên tiếp', metric: 'longest_streak', active: true },
  { id: 'ba-mien', icon: '🍲', name: 'Đủ vị 3 miền', goal: 3, rule: 'Ăn món của cả 3 miền Bắc – Trung – Nam', metric: 'regions', active: true }
];

export const BUILTIN_CONTRIB_BADGES = [
  { id: 'cooksnap-chef', icon: '📸', name: 'Đầu bếp Cooksnap', goal: 1, rule: 'Đăng ít nhất 1 ảnh thành phẩm nấu thử (Cooksnap)', metric: 'cooksnaps', active: true },
  { id: 'tho-dia-review', icon: '📍', name: 'Thổ địa GPS', goal: 3, rule: 'Gửi 3 đánh giá quán xác thực GPS thực tế', metric: 'verified_reviews', active: true },
  { id: 'cong-hien-quan', icon: '🏪', name: 'Người khai phá quán ngon', goal: 1, rule: 'Có ít nhất 1 quán hoặc sửa món được Admin duyệt', metric: 'approved_suggestions', active: true },
  { id: 'nguoi-giu-bep', icon: '📖', name: 'Tác giả Bếp Sáng Tạo', goal: 2, rule: 'Chia sẻ 2 công thức cộng đồng an toàn dị ứng', metric: 'recipes', active: true }
];

export const DEFAULT_REWARD_CATALOG = [
  {
    id: 'RWD-TITLE-THODIA',
    type: 'title',
    name: 'Danh hiệu "Thổ Địa Biên Hòa ★"',
    description: 'Hiển thị danh hiệu nổi bật cạnh tên bạn trong Cộng đồng & Bảng xếp hạng.',
    cost_points: 40,
    title_text: 'Thổ Địa Biên Hòa ★',
    icon: '📍',
    voucher_id: null,
    limit_per_user: 1,
    active: true
  },
  {
    id: 'RWD-TITLE-CHEF',
    type: 'title',
    name: 'Danh hiệu "Bếp Trưởng Cộng Đồng"',
    description: 'Dành cho người yêu nấu ăn và chia sẻ Cooksnap tích cực.',
    cost_points: 75,
    title_text: 'Bếp Trưởng Cộng Đồng',
    icon: '👨‍🍳',
    voucher_id: null,
    limit_per_user: 1,
    active: true
  },
  {
    id: 'RWD-VC-OXUAN',
    type: 'voucher',
    name: 'Voucher Tặng 2 ly nước sâm dứa (O Xuân)',
    description: 'Đổi điểm nhận ngay mã voucher thật vào Ví Voucher M13 của bạn.',
    cost_points: 50,
    title_text: null,
    icon: '🎟️',
    voucher_id: 'VC-OXUAN-DRINK',
    limit_per_user: 1,
    active: true
  },
  {
    id: 'RWD-VC-ANLANH',
    type: 'voucher',
    name: 'Voucher Giảm 20.000đ Cơm Chay An Lành',
    description: 'Đổi điểm nhận mã giảm giá trực tiếp trong Ví Voucher M13.',
    cost_points: 60,
    title_text: null,
    icon: '🌿',
    voucher_id: 'VC-ANLANH-20K',
    limit_per_user: 1,
    active: true
  },
  {
    id: 'RWD-VC-PHATTAI',
    type: 'voucher',
    name: 'Voucher Giảm 30.000đ Phở Phát Tài',
    description: 'Áp dụng hóa đơn từ 150k, nhận ngay mã QR trong Ví Voucher M13.',
    cost_points: 90,
    title_text: null,
    icon: '🍜',
    voucher_id: 'VC-PHATTAI-30K',
    limit_per_user: 1,
    active: true
  }
];

export const DEFAULT_QUESTS = [
  {
    id: 'QUEST-DAILY-MEAL',
    title: 'Ghi nhận bữa ăn hôm nay',
    description: 'Bấm "Đã ăn" ít nhất 1 món hôm nay để giữ chuỗi Streak.',
    period: 'daily',
    metric: 'eaten_today',
    goal: 1,
    reward_points: 10,
    icon: '🍽️',
    active: true
  },
  {
    id: 'QUEST-DAILY-GAME',
    title: 'Chơi Mini-game & Chốt món',
    description: 'Mở Vòng quay / Đấu cặp / Hộp mù / Quẻ bói và bấm chốt ăn 1 món.',
    period: 'daily',
    metric: 'minigame_commits_today',
    goal: 1,
    reward_points: 15,
    icon: '🎲',
    active: true
  },
  {
    id: 'QUEST-WEEKLY-COOKSNAP',
    title: 'Chia sẻ 1 ảnh Cooksnap trong tuần',
    description: 'Chụp thành phẩm món bạn tự nấu hoặc ghé ăn trong mục Đánh giá món.',
    period: 'weekly',
    metric: 'cooksnaps_week',
    goal: 1,
    reward_points: 30,
    icon: '📸',
    active: true
  },
  {
    id: 'QUEST-WEEKLY-EXPLORE',
    title: 'Khám phá 2 miền ẩm thực trong tuần',
    description: 'Thưởng thức món thuộc ít nhất 2 vùng miền khác nhau trong 7 ngày.',
    period: 'weekly',
    metric: 'regions_week',
    goal: 2,
    reward_points: 35,
    icon: '🗺️',
    active: true
  }
];

export const DEFAULT_MINIGAME_CONFIG = {
  modes: {
    wheel: { enabled: true, label: 'Vòng quay', subtitle: 'Xoay ngẫu nhiên 8 món ngon', reward_points: 8 },
    duel: { enabled: true, label: 'Đấu cặp 1v1', subtitle: 'Chọn nhanh món thắng cuộc', reward_points: 8 },
    blindbox: { enabled: true, label: 'Hộp mù', subtitle: 'Chọn 1 trong 4 hộp bí ẩn', reward_points: 10 },
    fortune: { enabled: true, label: 'Quẻ bói', subtitle: 'Rung ống tre rút quẻ ẩm thực', reward_points: 10 }
  },
  daily_reward_limit: 2,
  campaign: {
    active: false,
    title: '',
    subtitle: '',
    region: '',
    budget_max: null
  },
  blind_boxes: [
    { id: 0, name: 'Hộp Đỏ Son', tag: 'Đậm đà', bg: 'from-[#D94326] to-[#9E2A16]', ribbon: '#FDE68A', emoji: '🧧' },
    { id: 1, name: 'Hộp Lá Dứa', tag: 'Thanh mát', bg: 'from-[#1F563C] to-[#123826]', ribbon: '#BBF7D0', emoji: '🌿' },
    { id: 2, name: 'Hộp Hoàng Kim', tag: 'Bất ngờ', bg: 'from-[#D98A3C] to-[#9A5816]', ribbon: '#FEF3C7', emoji: '✨' },
    { id: 3, name: 'Hộp Gốm Sứ', tag: 'Truyền thống', bg: 'from-[#2D2621] to-[#14110F]', ribbon: '#FDBA74', emoji: '🏺' }
  ],
  fortune_sticks: [
    { id: 1, num: '01', rot: '-16deg', rank: 'ĐẠI CÁT', quote: 'Hôm nay lộc ăn dồi dào — món nóng hổi sẽ nạp đầy năng lượng cho cả ngày!' },
    { id: 2, num: '06', rot: '-10deg', rank: 'THƯỢNG CÁT', quote: 'Duyên ẩm thực gõ cửa — thử đổi gió vị mới sẽ thấy tâm trạng nhẹ tênh.' },
    { id: 3, num: '12', rot: '-5deg', rank: 'ĐẠI CÁT', quote: 'Ăn ngon gặp bạn hiền — rủ thêm đồng nghiệp hoặc người thân đi chung càng vui!' },
    { id: 4, num: '18', rot: '0deg', rank: 'AN LÀNH', quote: 'Bữa ăn thanh đạm, cân bằng vị giác sẽ giúp chiều nay làm việc tập trung hơn.' },
    { id: 5, num: '24', rot: '5deg', rank: 'THƯỢNG CÁT', quote: 'Món quen vị chuẩn — chọn quán gần đã xác minh khỏi mất công chờ đợi.' },
    { id: 6, num: '36', rot: '11deg', rank: 'ĐẠI CÁT', quote: 'Bếp nhà hay quán quen đều hợp duyên — quan trọng là ăn đúng giờ đừng bỏ bữa!' },
    { id: 7, num: '68', rot: '16deg', rank: 'PHÚC LỘC', quote: 'Lộc ẩm thực 3 miền tụ hội — đừng quên lưu lại cảm nhận sau bữa ăn nhé!' }
  ],
  voucher_drop: {
    enabled: false,
    voucher_id: null,
    drop_rate_pct: 15,
    daily_cap: 5
  }
};

export function isoWeekKey(dateStr = localDate()) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export async function getGamifConfig(ms) {
  const saved = await ms.get(GAMIF_CONFIG_ID);
  const points = { ...DEFAULT_POINT_RULES, ...(saved?.points || {}) };
  const daily_caps = { ...DEFAULT_DAILY_CAPS, ...(saved?.daily_caps || {}) };
  const ranks = Array.isArray(saved?.ranks) && saved.ranks.length >= 2
    ? [...saved.ranks].sort((a, b) => Number(a.min) - Number(b.min))
    : DEFAULT_RANKS;
  const eating_badges = Array.isArray(saved?.eating_badges) && saved.eating_badges.length
    ? saved.eating_badges
    : BUILTIN_EATING_BADGES;
  const contrib_badges = Array.isArray(saved?.contrib_badges) && saved.contrib_badges.length
    ? saved.contrib_badges
    : BUILTIN_CONTRIB_BADGES;
  const custom_badges = Array.isArray(saved?.custom_badges) ? saved.custom_badges : [];
  const reward_catalog = Array.isArray(saved?.reward_catalog) && saved.reward_catalog.length
    ? saved.reward_catalog
    : DEFAULT_REWARD_CATALOG;
  return { points, daily_caps, ranks, eating_badges, contrib_badges, custom_badges, reward_catalog, updated_at: saved?.updated_at || null };
}

export async function saveGamifConfig(ms, patch) {
  const cur = await getGamifConfig(ms);
  const next = {
    points: patch.points ? { ...cur.points, ...patch.points } : cur.points,
    daily_caps: patch.daily_caps ? { ...cur.daily_caps, ...patch.daily_caps } : cur.daily_caps,
    ranks: Array.isArray(patch.ranks) && patch.ranks.length >= 2 ? patch.ranks : cur.ranks,
    eating_badges: Array.isArray(patch.eating_badges) ? patch.eating_badges : cur.eating_badges,
    contrib_badges: Array.isArray(patch.contrib_badges) ? patch.contrib_badges : cur.contrib_badges,
    custom_badges: Array.isArray(patch.custom_badges) ? patch.custom_badges : cur.custom_badges,
    reward_catalog: Array.isArray(patch.reward_catalog) ? patch.reward_catalog : cur.reward_catalog,
    updated_at: new Date().toISOString()
  };
  if (await ms.get(GAMIF_CONFIG_ID)) await ms.update(GAMIF_CONFIG_ID, next);
  else {
    try { await ms.insert({ module: M, kind: 'gamif_config', id: GAMIF_CONFIG_ID, data: next }); }
    catch (e) { if (e.status === 409) await ms.update(GAMIF_CONFIG_ID, next); else throw e; }
  }
  return getGamifConfig(ms);
}

export async function getMinigameConfig(ms) {
  const saved = await ms.get(MINIGAME_CONFIG_ID);
  const modes = {};
  for (const k of ['wheel', 'duel', 'blindbox', 'fortune']) {
    modes[k] = { ...DEFAULT_MINIGAME_CONFIG.modes[k], ...(saved?.modes?.[k] || {}) };
  }
  return {
    modes,
    daily_reward_limit: Number.isInteger(saved?.daily_reward_limit) ? saved.daily_reward_limit : DEFAULT_MINIGAME_CONFIG.daily_reward_limit,
    campaign: { ...DEFAULT_MINIGAME_CONFIG.campaign, ...(saved?.campaign || {}) },
    blind_boxes: Array.isArray(saved?.blind_boxes) && saved.blind_boxes.length === 4 ? saved.blind_boxes : DEFAULT_MINIGAME_CONFIG.blind_boxes,
    fortune_sticks: Array.isArray(saved?.fortune_sticks) && saved.fortune_sticks.length >= 3 ? saved.fortune_sticks : DEFAULT_MINIGAME_CONFIG.fortune_sticks,
    voucher_drop: { ...DEFAULT_MINIGAME_CONFIG.voucher_drop, ...(saved?.voucher_drop || {}) },
    updated_at: saved?.updated_at || null
  };
}

export async function saveMinigameConfig(ms, patch) {
  const cur = await getMinigameConfig(ms);
  const next = {
    modes: patch.modes ? {
      wheel: { ...cur.modes.wheel, ...(patch.modes.wheel || {}) },
      duel: { ...cur.modes.duel, ...(patch.modes.duel || {}) },
      blindbox: { ...cur.modes.blindbox, ...(patch.modes.blindbox || {}) },
      fortune: { ...cur.modes.fortune, ...(patch.modes.fortune || {}) }
    } : cur.modes,
    daily_reward_limit: Number.isInteger(Number(patch.daily_reward_limit))
      ? Math.max(0, Math.min(20, Math.trunc(Number(patch.daily_reward_limit))))
      : cur.daily_reward_limit,
    campaign: patch.campaign ? { ...cur.campaign, ...patch.campaign } : cur.campaign,
    blind_boxes: Array.isArray(patch.blind_boxes) && patch.blind_boxes.length === 4 ? patch.blind_boxes : cur.blind_boxes,
    fortune_sticks: Array.isArray(patch.fortune_sticks) && patch.fortune_sticks.length >= 3 ? patch.fortune_sticks : cur.fortune_sticks,
    voucher_drop: patch.voucher_drop ? { ...cur.voucher_drop, ...patch.voucher_drop } : cur.voucher_drop,
    updated_at: new Date().toISOString()
  };
  if (await ms.get(MINIGAME_CONFIG_ID)) await ms.update(MINIGAME_CONFIG_ID, next);
  else {
    try { await ms.insert({ module: M, kind: 'minigame_config', id: MINIGAME_CONFIG_ID, data: next }); }
    catch (e) { if (e.status === 409) await ms.update(MINIGAME_CONFIG_ID, next); else throw e; }
  }
  return getMinigameConfig(ms);
}

export async function listQuests(ms) {
  const saved = await ms.list(M, 'quest');
  if (saved.length > 0) return saved.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return DEFAULT_QUESTS.map(q => ({ ...q, is_builtin_default: true }));
}

export async function ensureQuestsSeeded(ms) {
  const saved = await ms.list(M, 'quest');
  if (saved.length > 0) return saved;
  for (const q of DEFAULT_QUESTS) {
    try { await ms.insert({ module: M, kind: 'quest', id: q.id, data: { ...q } }); }
    catch (e) { if (e.status !== 409) throw e; }
  }
  return ms.list(M, 'quest');
}

export async function appendPointsLedger(ms, { userId, delta, source, refId = null, note = '', actorId = null }) {
  const n = Math.trunc(Number(delta));
  if (!userId || !Number.isFinite(n) || n === 0) return null;
  const id = `PTS-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  return ms.insert({
    module: M,
    kind: 'points_ledger',
    id,
    ownerId: userId,
    data: {
      delta: n,
      source: String(source || 'system'),
      ref_id: refId ? String(refId) : null,
      note: String(note || '').slice(0, 300),
      actor_id: actorId ? String(actorId) : null,
      local_date: localDate(),
      created_at: new Date().toISOString()
    }
  });
}

// Transactional M8 in-app notification (never counts against 2/day meal reminder cap)
export async function notifyUserCommunity(ms, userId, { title, body, tipTitle = 'Cộng đồng & Phần thưởng', deeplink = 'profile' }) {
  if (!userId || !title) return null;
  const id = `M8-COMM-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  try {
    return await ms.insert({
      module: 'M8',
      kind: 'notification',
      id,
      ownerId: userId,
      data: {
        slot: 'community',
        slot_time: null,
        local_date: localDate(),
        test: false,
        title: String(title).slice(0, 140),
        body: String(body || '').slice(0, 400),
        tip_title: tipTitle,
        dishes: [],
        weather: null,
        deeplink,
        channel: 'in_app',
        push: { sandbox: true, delivered: false, channel: 'web_push', note: 'Thông báo hiển thị trực tiếp trong ứng dụng.' },
        delivered_at: new Date().toISOString(),
        read_at: null
      }
    });
  } catch {
    return null;
  }
}

// Grant an actual M13 voucher into a user's Voucher Wallet (used by Reward Shop & Mini-game drops)
export async function grantM13VoucherToWallet(ms, userId, voucherId, sourceNote = 'Đổi điểm Gamification') {
  if (!userId || !voucherId) return { ok: false, error: 'Thiếu mã voucher' };
  const v = await ms.get(voucherId);
  if (!v || v.module !== 'M13' || v.kind !== 'voucher' || v.active === false) {
    return { ok: false, error: 'Voucher này hiện không còn hoạt động trong kho M13' };
  }
  if (v.expires_at && Date.parse(v.expires_at) <= Date.now()) {
    return { ok: false, error: 'Voucher này đã hết hạn' };
  }
  const existing = (await ms.list('M13', 'wallet', { ownerId: userId })).find(w => w.voucher_id === v.id);
  if (existing) {
    return { ok: false, error: 'Voucher này đã có sẵn trong Ví Voucher của bạn', already_owned: true, wallet_id: existing.id };
  }
  const code = `G-${v.code || v.id}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const rec = await ms.insert({
    module: 'M13',
    kind: 'wallet',
    ownerId: userId,
    data: {
      voucher_id: v.id,
      code,
      status: 'active',
      claimed_at: new Date().toISOString(),
      source: sourceNote,
      redeemed_at: null
    }
  });
  return { ok: true, wallet: rec, voucher: v };
}

function longestRun(dates) {
  const s = [...new Set(dates)].sort();
  let best = 0, run = 0, prev = null;
  for (const d of s) { run = prev && dayDiff(prev, d) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return best;
}

export async function computeUserGamification(repo, ms, userId, preloaded = null) {
  const cfg = preloaded?.cfg || await getGamifConfig(ms);
  const [history, dishes, places, myReviews, myDishRatings, myRecipes, myProposals, allReports, ledger, storedBadges, plays, userRewards, questClaims, quests] = await Promise.all([
    repo.listHistory(userId),
    preloaded?.dishes ? Promise.resolve(preloaded.dishes) : repo.listDishes(),
    preloaded?.places ? Promise.resolve(preloaded.places) : repo.listPlaces(),
    ms.list(M, 'review', { ownerId: userId }),
    ms.list(M, 'dish_rating', { ownerId: userId }),
    preloaded?.allRecipes
      ? Promise.resolve(preloaded.allRecipes.filter(r => r.author_id === userId))
      : (typeof repo.listRecipes === 'function' ? repo.listRecipes().then(rs => rs.filter(r => r.author_id === userId)).catch(() => []) : Promise.resolve([])),
    ms.list('M9', 'ai_proposal', { ownerId: userId }).then(ps => ps.filter(p => p.source === 'community_user' || p.source === 'community_promoted')),
    preloaded?.allReports
      ? Promise.resolve(preloaded.allReports.filter(r => r.user_id === userId))
      : (typeof repo.listPlaceReports === 'function' ? repo.listPlaceReports({}).then(rs => (rs || []).filter(r => r.user_id === userId)).catch(() => []) : Promise.resolve([])),
    ms.list(M, 'points_ledger', { ownerId: userId }),
    ms.list(M, 'badge', { ownerId: userId }),
    ms.list(M, 'minigame_play', { ownerId: userId }),
    ms.list(M, 'user_reward', { ownerId: userId }),
    ms.list(M, 'quest_claim', { ownerId: userId }),
    preloaded?.quests ? Promise.resolve(preloaded.quests) : listQuests(ms)
  ]);

  const dishMap = preloaded?.dishMap || new Map(dishes.map(d => [d.id, d]));
  const placeMap = preloaded?.placeMap || new Map(places.map(p => [p.id, p]));
  const eaten = (history || []).filter(h => h.action === 'eaten' && Number.isFinite(Date.parse(h.created_at)))
    .map(h => ({ ...h, date: localDate(Date.parse(h.created_at)), dish: dishMap.get(h.dish_id) || null }));
  const today = localDate();
  const weekKey = isoWeekKey(today);
  const days = new Set(eaten.map(e => e.date));
  let start = days.has(today) ? today : days.has(addDays(today, -1)) ? addDays(today, -1) : null;
  let current = 0;
  while (start && days.has(start)) { current++; start = addDays(start, -1); }
  const longest = longestRun([...days]);

  const pho = eaten.filter(e => e.dish?.region === 'bac' && /phở/i.test(e.dish?.name || e.dish_name || '')).length;
  const clean = longestRun(eaten.filter(e => e.dish && Number(e.dish.calories) > 0 && Number(e.dish.calories) <= 500).map(e => e.date));
  const bhPlaces = new Set(eaten.filter(e => e.place_id && /Biên Hòa/i.test(placeMap.get(e.place_id)?.address || '')).map(e => e.place_id)).size;
  const regions = new Set(eaten.map(e => e.dish?.region).filter(r => ['bac', 'trung', 'nam'].includes(r))).size;

  const verifiedReviews = myReviews.filter(r => r.verified && !r.sandbox_checkin).length;
  const cooksnapsCount = myDishRatings.filter(r => !!r.photo_url && !r.admin_hidden).length;
  const featuredCooksnaps = myDishRatings.filter(r => !!r.photo_url && r.featured === true && !r.admin_hidden).length;
  const approvedSuggestions = myProposals.filter(p => p.status === 'approved').length;
  const resolvedReports = allReports.filter(r => r.status === 'resolved' || r.status === 'auto_paused').length;
  const helpfulReceived = [...myReviews, ...myDishRatings].reduce((s, x) => s + (Array.isArray(x.helpful_by) ? x.helpful_by.length : 0), 0);

  // Respect daily cap for eaten points (anti-farm)
  const eatenPerDay = new Map();
  for (const e of eaten) eatenPerDay.set(e.date, (eatenPerDay.get(e.date) || 0) + 1);
  const capEatenDay = Math.max(1, Number(cfg.daily_caps.eaten_per_day) || 3);
  let cappedEatenTotal = 0;
  for (const c of eatenPerDay.values()) cappedEatenTotal += Math.min(c, capEatenDay);

  const pr = cfg.points;
  const activityPoints =
    cappedEatenTotal * (Number(pr.eaten) || 0) +
    verifiedReviews * (Number(pr.review_gps) || 0) +
    myDishRatings.length * (Number(pr.dish_rating) || 0) +
    cooksnapsCount * (Number(pr.cooksnap) || 0) +
    featuredCooksnaps * (Number(pr.cooksnap_featured) || 0) +
    myRecipes.length * (Number(pr.recipe) || 0) +
    approvedSuggestions * (Number(pr.approved_suggestion) || 0) +
    resolvedReports * (Number(pr.resolved_report) || 0) +
    helpfulReceived * (Number(pr.helpful_received) || 0);

  const ledgerPositive = ledger.filter(l => Number(l.delta) > 0).reduce((s, l) => s + Number(l.delta), 0);
  const ledgerNegative = ledger.filter(l => Number(l.delta) < 0).reduce((s, l) => s + Number(l.delta), 0); // negative number
  const lifetimePoints = Math.max(0, activityPoints + ledgerPositive);
  const spendablePoints = Math.max(0, activityPoints + ledgerPositive + ledgerNegative);

  const metricValues = {
    pho_bac: pho,
    eat_clean_run: clean,
    bh_places: bhPlaces,
    longest_streak: longest,
    regions,
    cooksnaps: cooksnapsCount,
    verified_reviews: verifiedReviews,
    approved_suggestions: approvedSuggestions,
    recipes: myRecipes.length,
    minigame_commits: plays.filter(p => p.committed).length,
    lifetime_points: lifetimePoints
  };

  const earnedAt = Object.fromEntries(storedBadges.map(b => [b.badge_id, b.earned_at]));
  const manuallyGranted = new Set(storedBadges.filter(b => b.granted_by_admin).map(b => b.badge_id));

  const buildBadge = async (b) => {
    const val = b.metric ? (metricValues[b.metric] || 0) : 0;
    const goal = Math.max(1, Number(b.goal) || 1);
    const earned = manuallyGranted.has(b.id) || (b.metric && val >= goal) || !!earnedAt[b.id];
    if (earned && !earnedAt[b.id]) {
      earnedAt[b.id] = new Date().toISOString();
      try {
        await ms.insert({ module: M, kind: 'badge', ownerId: userId, id: `BADGE-${b.id}-${userId}`.slice(0, 120), data: { badge_id: b.id, earned_at: earnedAt[b.id] } });
      } catch (e) { if (e.status !== 409) throw e; }
    }
    return {
      id: b.id,
      icon: b.icon || '🏅',
      name: b.name,
      goal,
      rule: b.rule || '',
      progress: earned ? goal : Math.min(val, goal),
      earned,
      earned_at: earnedAt[b.id] || null,
      granted_by_admin: manuallyGranted.has(b.id)
    };
  };

  const badges = [];
  for (const b of cfg.eating_badges.filter(x => x.active !== false)) badges.push(await buildBadge(b));
  const contributorBadges = [];
  for (const b of [...cfg.contrib_badges, ...cfg.custom_badges].filter(x => x.active !== false)) contributorBadges.push(await buildBadge(b));

  const rank = [...cfg.ranks].reverse().find(r => lifetimePoints >= Number(r.min)) || cfg.ranks[0];
  const nextRank = cfg.ranks.find(r => Number(r.min) > lifetimePoints) || null;
  const LEVELS = ['Thực khách mới', 'Thực khách sành ăn', 'Tín đồ ẩm thực', 'Thổ địa ẩm thực'];
  const level = 1 + Math.floor(eaten.length / 5);
  const weekEaten = eaten.filter(e => dayDiff(e.date, today) < 7);

  // Quest real-time progress
  const eatenToday = eaten.filter(e => e.date === today).length;
  const commitsToday = plays.filter(p => p.committed && p.local_date === today).length;
  const commitsWeek = plays.filter(p => p.committed && dayDiff(p.local_date || today, today) < 7).length;
  const cooksnapsWeek = myDishRatings.filter(r => !!r.photo_url && !r.admin_hidden && dayDiff(localDate(Date.parse(r.created_at || Date.now())), today) < 7).length;
  const reviewsWeek = myReviews.filter(r => r.verified && !r.sandbox_checkin && dayDiff(localDate(Date.parse(r.created_at || Date.now())), today) < 7).length;
  const regionsWeek = new Set(weekEaten.map(e => e.dish?.region).filter(r => ['bac', 'trung', 'nam'].includes(r))).size;

  const questMetrics = {
    eaten_today: eatenToday,
    eaten_week: weekEaten.length,
    minigame_commits_today: commitsToday,
    minigame_commits_week: commitsWeek,
    cooksnaps_week: cooksnapsWeek,
    reviews_week: reviewsWeek,
    regions_week: regionsWeek,
    streak_days: current
  };

  const claimedKeys = new Set(questClaims.map(c => `${c.quest_id}::${c.period_key}`));
  const activeQuests = quests.filter(q => q.active !== false).map(q => {
    const periodKey = q.period === 'daily' ? today : q.period === 'weekly' ? weekKey : 'event';
    const progress = Math.min(Number(q.goal) || 1, questMetrics[q.metric] || 0);
    const completed = progress >= (Number(q.goal) || 1);
    const claimed = claimedKeys.has(`${q.id}::${periodKey}`);
    return {
      id: q.id,
      title: q.title,
      description: q.description || '',
      period: q.period || 'daily',
      period_key: periodKey,
      metric: q.metric,
      goal: Number(q.goal) || 1,
      progress,
      reward_points: Number(q.reward_points) || 10,
      icon: q.icon || '🎯',
      completed,
      claimed,
      can_claim: completed && !claimed
    };
  });

  const unlockedTitles = userRewards.filter(r => r.type === 'title').map(r => ({
    id: r.reward_id,
    title: r.title_text,
    icon: r.icon || '🏅',
    equipped: !!r.equipped,
    redeemed_at: r.redeemed_at
  }));
  const equippedTitle = unlockedTitles.find(t => t.equipped) || null;
  const redeemCounts = {};
  for (const r of userRewards) redeemCounts[r.reward_id] = (redeemCounts[r.reward_id] || 0) + 1;

  const rewards = cfg.reward_catalog.filter(r => r.active !== false).map(r => ({
    ...r,
    redeemed_count: redeemCounts[r.id] || 0,
    can_redeem: spendablePoints >= Number(r.cost_points) && (redeemCounts[r.id] || 0) < (Number(r.limit_per_user) || 1)
  }));

  return {
    current_streak_days: current,
    longest_streak_days: longest,
    streak_alive_today: days.has(today),
    total_meals: eaten.length,
    distinct_dishes: new Set(eaten.map(e => e.dish_id)).size,
    level,
    level_title: `${LEVELS[Math.min(level - 1, LEVELS.length - 1)]} cấp ${level}`,
    next_level_in: 5 - (eaten.length % 5),
    week: { meals: weekEaten.length, spent_vnd: weekEaten.reduce((s, e) => s + (Number(e.price_vnd) || 0), 0) },
    badges,
    earned_count: badges.filter(b => b.earned).length,
    // Keep contributor_points = lifetimePoints for backward compatibility with existing tests/UI
    contributor_points: lifetimePoints,
    lifetime_points: lifetimePoints,
    spendable_points: spendablePoints,
    spent_points: Math.abs(ledgerNegative),
    contributor_rank: rank,
    next_rank: nextRank ? { ...nextRank, points_needed: Math.max(0, Number(nextRank.min) - lifetimePoints) } : null,
    equipped_title: equippedTitle,
    unlocked_titles: unlockedTitles,
    contributor_stats: {
      recipes_count: myRecipes.length,
      verified_reviews_count: verifiedReviews,
      dish_ratings_count: myDishRatings.length,
      cooksnaps_count: cooksnapsCount,
      featured_cooksnaps_count: featuredCooksnaps,
      approved_suggestions_count: approvedSuggestions,
      resolved_reports_count: resolvedReports,
      helpful_received: helpfulReceived,
      minigame_commits_count: plays.filter(p => p.committed).length
    },
    contributor_badges: contributorBadges,
    quests: activeQuests,
    rewards,
    recent_ledger: [...ledger]
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .slice(0, 25)
      .map(l => ({ id: l.id, delta: l.delta, source: l.source, note: l.note, created_at: l.created_at })),
    source: 'Lịch sử bữa đã ăn, Mini-game & Đóng góp cộng đồng'
  };
}

export async function buildLeaderboard(repo, ms, { period = 'all', includeHidden = false, limit = 30 } = {}) {
  const [users, dishes, places, allRecipes, allReports, cfg, bans, allLedger, allReviews, allRatings, allProposals, allPlays, allRewards] = await Promise.all([
    repo.listUsersForAdmin(),
    repo.listDishes(),
    repo.listPlaces(),
    typeof repo.listRecipes === 'function' ? repo.listRecipes().catch(() => []) : Promise.resolve([]),
    typeof repo.listPlaceReports === 'function' ? repo.listPlaceReports({}).catch(() => []) : Promise.resolve([]),
    getGamifConfig(ms),
    ms.list(M, 'leaderboard_ban'),
    ms.list(M, 'points_ledger'),
    ms.list(M, 'review'),
    ms.list(M, 'dish_rating'),
    ms.list('M9', 'ai_proposal'),
    ms.list(M, 'minigame_play'),
    ms.list(M, 'user_reward')
  ]);
  const banMap = new Map(bans.map(b => [b.user_id, b]));
  const cutoffMs = period === 'week' ? Date.now() - 7 * 86400000 : period === 'month' ? Date.now() - 30 * 86400000 : 0;
  const inPeriod = (ts) => !cutoffMs || (Number.isFinite(Date.parse(ts)) && Date.parse(ts) >= cutoffMs);
  const pr = cfg.points;

  const realUsers = users.filter(u => !u.guest && !u.locked_at);
  const rows = [];
  for (const u of realUsers) {
    const banned = banMap.get(u.id);
    if (banned && banned.hidden && !includeHidden) continue;
    const hist = await repo.listHistory(u.id);
    const eaten = (hist || []).filter(h => h.action === 'eaten' && inPeriod(h.created_at));
    const rev = allReviews.filter(r => r.owner_id === u.id && r.verified && !r.sandbox_checkin && inPeriod(r.created_at));
    const rat = allRatings.filter(r => r.owner_id === u.id && !r.admin_hidden && inPeriod(r.created_at));
    const snaps = rat.filter(r => !!r.photo_url);
    const featSnaps = snaps.filter(r => r.featured === true);
    const recs = allRecipes.filter(r => r.author_id === u.id && inPeriod(r.created_at));
    const props = allProposals.filter(p => p.owner_id === u.id && (p.source === 'community_user' || p.source === 'community_promoted') && p.status === 'approved' && inPeriod(p.created_at));
    const reps = allReports.filter(r => r.user_id === u.id && ['resolved', 'auto_paused'].includes(r.status) && inPeriod(r.created_at));
    const ledPos = allLedger.filter(l => l.owner_id === u.id && Number(l.delta) > 0 && inPeriod(l.created_at)).reduce((s, l) => s + Number(l.delta), 0);
    const commits = allPlays.filter(p => p.owner_id === u.id && p.committed && inPeriod(p.created_at)).length;

    const pts =
      eaten.length * (Number(pr.eaten) || 0) +
      rev.length * (Number(pr.review_gps) || 0) +
      rat.length * (Number(pr.dish_rating) || 0) +
      snaps.length * (Number(pr.cooksnap) || 0) +
      featSnaps.length * (Number(pr.cooksnap_featured) || 0) +
      recs.length * (Number(pr.recipe) || 0) +
      props.length * (Number(pr.approved_suggestion) || 0) +
      reps.length * (Number(pr.resolved_report) || 0) +
      ledPos;

    if (pts <= 0 && !includeHidden) continue;
    const rankObj = [...cfg.ranks].reverse().find(r => pts >= Number(r.min)) || cfg.ranks[0];
    const eq = allRewards.find(r => r.owner_id === u.id && r.type === 'title' && r.equipped);
    rows.push({
      user_id: u.id,
      display_name: u.name || u.profile?.name || 'Thành viên Taste of VN',
      points: pts,
      rank: rankObj,
      equipped_title: eq ? { title: eq.title_text, icon: eq.icon || '🏅' } : null,
      cooksnaps_count: snaps.length,
      verified_reviews_count: rev.length,
      approved_suggestions_count: props.length,
      minigame_commits_count: commits,
      hidden_from_leaderboard: !!(banned && banned.hidden),
      hidden_reason: banned?.reason || null
    });
  }
  rows.sort((a, b) => b.points - a.points || b.approved_suggestions_count - a.approved_suggestions_count || a.display_name.localeCompare(b.display_name, 'vi'));
  return {
    period,
    total: rows.length,
    items: rows.slice(0, limit).map((r, i) => ({ position: i + 1, ...r }))
  };
}

// ---------------------------------------------------------------------------
// 2-Way Referral Code Helper (deterministic per user, short & easy to type)
// ---------------------------------------------------------------------------
export function referralCodeForUser(userId) {
  const hash = crypto.createHash('sha256').update(`tov-ref-v1:${String(userId)}`).digest('hex');
  return `TOV-${hash.slice(0, 6).toUpperCase()}`;
}

// ---------------------------------------------------------------------------
// Taste Match (Beli-style 5-Round Culinary Compatibility & Persona Engine)
// ---------------------------------------------------------------------------
export const TASTE_MATCH_QUESTIONS = [
  {
    id: 'q1',
    prompt: 'Trưa nay đói bụng, bạn chọn phe nào?',
    a: { key: 'A', label: 'Món nước nóng hổi', sub: 'Phở bò, bún bò Huế, hủ tiếu, canh nóng', icon: '🍜', trait: 'soup' },
    b: { key: 'B', label: 'Món khô chắc bụng', sub: 'Cơm tấm sườn bì, bánh mì, bún thịt nướng', icon: '🍚', trait: 'dry' }
  },
  {
    id: 'q2',
    prompt: 'Mức độ chịu cay khi đi ăn cùng hội bạn?',
    a: { key: 'A', label: 'Đậm đà & Cay nhẹ/nồng', sub: 'Thêm sa tế, ớt tươi, tiêu xanh mới đã', icon: '🌶️', trait: 'spicy' },
    b: { key: 'B', label: 'Thanh đạm, không cay', sub: 'Ngọt tự nhiên từ xương, rau củ, dễ ăn', icon: '🌿', trait: 'mild' }
  },
  {
    id: 'q3',
    prompt: 'Phong cách đi ăn bạn khoái nhất?',
    a: { key: 'A', label: 'Quán vỉa hè / Quán quen lâu năm', sub: 'Ngon chuẩn vị, giá bình dân dưới 50k', icon: '🏮', trait: 'street' },
    b: { key: 'B', label: 'Quán máy lạnh / Ngồi rộng rãi', sub: 'Thoải mái trò chuyện, hợp đi nhóm & gia đình', icon: '❄️', trait: 'comfort' }
  },
  {
    id: 'q4',
    prompt: 'Tối cuối tuần rảnh rỗi, bạn nghiêng về?',
    a: { key: 'A', label: 'Tự vào bếp nấu nhanh', sub: 'Bếp ấm 20–30 phút, tiết kiệm & đúng gu', icon: '👩‍🍳', trait: 'cook' },
    b: { key: 'B', label: 'Ra quán đổi gió ngay', sub: 'Khỏi rửa bát, khám phá quán mới quanh khu vực', icon: '🛵', trait: 'eatout' }
  },
  {
    id: 'q5',
    prompt: 'Miền vị giác nào làm bạn "dính" nhất?',
    a: { key: 'A', label: 'Bắc – Trung đậm nét truyền thống', sub: 'Phở Hà Nội, bún chả, bún bò Huế, mì Quảng', icon: '🏯', trait: 'north_central' },
    b: { key: 'B', label: 'Miền Nam phóng khoáng hài hòa', sub: 'Cơm tấm, canh chua cá kho, bánh xèo, gỏi cuốn', icon: '🌴', trait: 'south' }
  }
];

export function computeTastePersona(answers) {
  const clean = Array.isArray(answers) ? answers.slice(0, 5).map(a => (String(a).toUpperCase() === 'B' ? 'B' : 'A')) : ['A', 'A', 'A', 'A', 'A'];
  while (clean.length < 5) clean.push('A');
  const [q1, q2, q3, q4, q5] = clean;
  if (q1 === 'A' && q2 === 'A') {
    return { id: 'soup-lover', icon: '🍜', title: 'Hệ Nước Dùng Đậm Đà', badge: 'Nước dùng là chân ái', tagline: 'Đi đâu cũng phải có tô nóng hổi, thêm chút sa tế mới tròn vị!', prefs: { soup: true, spicy: true } };
  }
  if (q1 === 'B' && q5 === 'B') {
    return { id: 'com-tam-king', icon: '🔥', title: 'Chiến Thần Cơm Tấm & Đồ Nướng', badge: 'Team chắc bụng Miền Nam', tagline: 'Sườn nướng thơm lừng, nước mắm kẹo và bánh xèo giòn rụm là chân lý!', prefs: { soup: false, region: 'nam' } };
  }
  if (q2 === 'B' && q4 === 'A') {
    return { id: 'home-chef', icon: '🌿', title: 'Đầu Bếp Thanh Đạm Bếp Nhà', badge: 'Chuẩn cơm nhà 20 phút', tagline: 'Ưa vị thanh ngọt tự nhiên, thích tự tay vào bếp gọn gàng cho người thương.', prefs: { mild: true, cook: true } };
  }
  if (q3 === 'A' && q4 === 'B') {
    return { id: 'street-hunter', icon: '🏮', title: 'Thổ Địa Quán Quen Vỉa Hè', badge: 'Chuyên gia săn quán ngon', tagline: 'Hẻm sâu mấy cũng mò ra, miễn là ngon chuẩn vị và giá cực mềm!', prefs: { budget: true } };
  }
  if (q5 === 'A') {
    return { id: 'heritage-foodie', icon: '🏯', title: 'Tín Đồ Hương Vị Bắc – Trung', badge: 'Đậm đà hồn Việt', tagline: 'Mê mẩn vị thanh của Phở Bắc lẫn cái đậm đà khó quên của Bún Bò, Mì Quảng.', prefs: { region: 'trung' } };
  }
  return { id: 'social-foodie', icon: '🥢', title: 'Đại Sứ Ăn Ngon Mọi Kèo', badge: 'Kèo nào cũng chiến', tagline: 'Dễ tính nhưng sành ăn — chỉ cần đúng quán ngon và có hội bạn vui là chốt!', prefs: {} };
}

export function compareTasteAnswers(a1, a2) {
  const x1 = Array.isArray(a1) ? a1.slice(0, 5) : [];
  const x2 = Array.isArray(a2) ? a2.slice(0, 5) : [];
  let matches = 0;
  const sharedTraits = [];
  for (let i = 0; i < 5; i++) {
    const q = TASTE_MATCH_QUESTIONS[i];
    if (x1[i] && x1[i] === x2[i]) {
      matches += 1;
      sharedTraits.push(x1[i] === 'A' ? q.a.label : q.b.label);
    }
  }
  // Smooth percentage (42% baseline so even opposites feel fun & inviting, up to 98% for 5/5!)
  const scoreMap = [42, 56, 70, 82, 91, 98];
  const scorePct = scoreMap[matches] ?? 70;
  const verdict = scorePct >= 90
    ? 'Cặp Bài Trùng Ẩm Thực — rủ ăn phát chốt luôn khỏi cãi!'
    : scorePct >= 75
      ? 'Hợp gu cực mạnh — đi ăn chung 10 bữa ưng cả 9!'
      : scorePct >= 60
        ? 'Khá ăn ý — biết nhường nhau 1 món là vui cả bàn!'
        : 'Trái dấu hút nhau — mỗi người rủ nhau thử 1 món mới cực thú vị!';
  return { matches, total: 5, score_pct: scorePct, verdict, shared_traits: sharedTraits };
}

export async function getMinigameAnalytics(ms) {
  const [cfg, plays] = await Promise.all([getMinigameConfig(ms), ms.list(M, 'minigame_play')]);
  const today = localDate();
  const byMode = { wheel: { plays: 0, commits: 0 }, duel: { plays: 0, commits: 0 }, blindbox: { plays: 0, commits: 0 }, fortune: { plays: 0, commits: 0 } };
  const dishCounts = new Map();
  let totalCommits = 0, totalPoints = 0, totalVoucherDrops = 0, playsToday = 0;

  for (const p of plays) {
    const mode = byMode[p.mode] ? p.mode : 'wheel';
    byMode[mode].plays += 1;
    if (p.committed) { byMode[mode].commits += 1; totalCommits += 1; }
    if (p.local_date === today) playsToday += 1;
    totalPoints += Number(p.reward_points) || 0;
    if (p.voucher_dropped) totalVoucherDrops += 1;
    if (p.dish_id && p.dish_name) {
      const prev = dishCounts.get(p.dish_id) || { dish_id: p.dish_id, dish_name: p.dish_name, plays: 0, commits: 0 };
      prev.plays += 1;
      if (p.committed) prev.commits += 1;
      dishCounts.set(p.dish_id, prev);
    }
  }
  const topDishes = [...dishCounts.values()].sort((a, b) => b.commits - a.commits || b.plays - a.plays).slice(0, 8);
  return {
    config: cfg,
    stats: {
      total_plays: plays.length,
      plays_today: playsToday,
      total_commits: totalCommits,
      conversion_rate_pct: plays.length ? Math.round((totalCommits / plays.length) * 100) : 0,
      total_points_awarded: totalPoints,
      total_voucher_drops: totalVoucherDrops,
      by_mode: byMode,
      top_dishes: topDishes
    }
  };
}
