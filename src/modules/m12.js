// M12 — Bình chọn nhóm, streak & đánh giá GPS
//   M12-S01 group poll: room with a share code, members join, vote, results. The options are
//           hard-filtered against the COMBINED allergies of every member (a dish stays votable
//           only when it is safe for all of them); a member joining with a new allergy blocks
//           the options that conflict, and their votes stop counting.
//   M12-S02 streak & badges computed from the user's real meal history (repo.listHistory,
//           action 'eaten'); earned badges are kept with their first earned date.
//   M12-S03 GPS-verified review: accepted only within 500 m of the place (haversine), stored
//           and listed per place.
import crypto from 'node:crypto';
import { effectiveAllergens, inferredDishAllergens } from '../services/allergenLexicon.js';
import { uploadCommunityMedia } from '../services/mediaStore.js';
import { buildCandidates } from '../services/candidatePipeline.js';
import { publicPlace } from '../services/dataEntry.js';
import { haversineDistanceMeters, computeStringSimilarity, removeVietnameseTones } from '../services/textUtils.js';
import { localDate, addDays, dayDiff, ALLERGY_VI } from './m11m13_shared.js';
import {
  getGamifConfig,
  getMinigameConfig,
  listQuests,
  appendPointsLedger,
  grantM13VoucherToWallet,
  computeUserGamification,
  buildLeaderboard,
  isoWeekKey,
  referralCodeForUser,
  notifyUserCommunity,
  TASTE_MATCH_QUESTIONS,
  computeTastePersona,
  compareTasteAnswers
} from '../services/gamificationService.js';

const M = 'M12';
const MAX_REVIEW_DISTANCE_M = 500;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.randomBytes(6), b => CODE_CHARS[b % CODE_CHARS.length]).join('');
const allergyLabels = tags => tags.map(t => ({ tag: t, label: ALLERGY_VI[t] || t }));
const inDays = n => new Date(Date.now() + n * 86400000).toISOString();

const seed = () => [
  { kind: 'poll', id: 'POLL-DEMO-BH01', data: {
    code: 'BH2611', title: 'Trưa thứ 6 team mình ăn gì?', meal_slot: 'lunch', status: 'open',
    created_by: 'demo-member-1', deadline_at: inDays(3),
    members: [
      { user_id: 'demo-member-1', name: 'Chị Hạnh', allergies: ['peanut'], joined_at: inDays(-1) },
      { user_id: 'demo-member-2', name: 'Anh Tuấn', allergies: [], joined_at: inDays(-1) },
      { user_id: 'demo-member-3', name: 'Minh Thư', allergies: ['shrimp'], joined_at: inDays(-1) },
      { user_id: 'demo-member-4', name: 'Quốc Bảo', allergies: [], joined_at: inDays(-1) }
    ],
    options: [
      { id: 'OPT-1', dish_id: 'DISH-101', name: 'Phở Bò Tái Nạm Hà Nội', img_key: '298', allergen_tags: [], place_id: 'PLACE-401', place_name: 'Phở Gia Truyền Phát Tài' },
      { id: 'OPT-2', dish_id: 'DISH-103', name: 'Bún Bò Huế O Xuân', img_key: '310', allergen_tags: ['shrimp_paste', 'shrimp', 'shellfish'], place_id: 'PLACE-403', place_name: 'Bún Bò Huế O Xuân' },
      { id: 'OPT-3', dish_id: 'DISH-112', name: 'Chả Giò Nấm Hạt Sen Chay', img_key: '034', allergen_tags: ['gluten'], place_id: 'PLACE-407', place_name: 'Quán Cơm Chay An Lành' }
    ],
    votes: { 'demo-member-1': 'OPT-1', 'demo-member-2': 'OPT-1', 'demo-member-3': 'OPT-2' } } },
  { kind: 'review', id: 'REV-DEMO-401A', data: { place_id: 'PLACE-401', place_name: 'Phở Gia Truyền Phát Tài', author_name: 'Thu Trang',
    rating: 5, text: 'Nước dùng trong và ngọt thanh, thịt bò tái mềm, quán sạch sẽ có máy lạnh mát.', distance_m: 18, verified: true, img_key: '298', visited_at: inDays(-2) } },
  { kind: 'review', id: 'REV-DEMO-401B', data: { place_id: 'PLACE-401', place_name: 'Phở Gia Truyền Phát Tài', author_name: 'Hoàng Nam',
    rating: 4, text: 'Phở ngon, bánh mềm. Giờ trưa hơi đông, nên đến trước 11h30.', distance_m: 42, verified: true, img_key: '298', visited_at: inDays(-5) } },
  { kind: 'review', id: 'REV-DEMO-403A', data: { place_id: 'PLACE-403', place_name: 'Bún Bò Huế O Xuân', author_name: 'Lan Phương',
    rating: 5, text: 'Bún bò đậm vị mắm ruốc, chả cua thơm, cay vừa phải. Có ghế cho em bé.', distance_m: 25, verified: true, img_key: '310', visited_at: inDays(-3) } },
  { kind: 'review', id: 'REV-DEMO-407A', data: { place_id: 'PLACE-407', place_name: 'Quán Cơm Chay An Lành', author_name: 'Đức Huy',
    rating: 4, text: 'Chả giò chay giòn, nhiều món chay ngày rằm, giá dễ chịu.', distance_m: 60, verified: true, img_key: '034', visited_at: inDays(-6) } }
];

// ---------------------------------------------------------------------------
// Polls
// ---------------------------------------------------------------------------
const memberName = (user, n) => String(user?.profile?.name || '').trim().slice(0, 40) || `Thành viên ${n}`;
const unionAllergies = members => [...new Set(members.flatMap(m => m.allergies || []))].sort();
// Option snapshots keep the tags they were created with; the dish name adds what it implies (allergen-fix).
const optTags = opt => (Array.isArray(opt.allergen_tags) ? effectiveAllergens({ name: opt.name, allergen_tags: opt.allergen_tags }) : null);
const conflicts = (opt, allergies) => allergies.length > 0 && (!optTags(opt) || optTags(opt).some(t => allergies.includes(t)));

function presentPoll(p, userId) {
  const combined = unionAllergies(p.members || []);
  const options = (p.options || []).map(o => {
    const bad = conflicts(o, combined);
    const hit = bad && optTags(o) ? optTags(o).filter(t => combined.includes(t)) : [];
    return { ...o, blocked: bad, blocked_reason: bad ? (hit.length ? 'Chứa ' + hit.map(t => ALLERGY_VI[t] || t).join(', ') + ' (dị ứng của thành viên)' : 'Thiếu nhãn dị ứng') : null };
  });
  const valid = new Set(options.filter(o => !o.blocked).map(o => o.id));
  const counts = {};
  for (const [, opt] of Object.entries(p.votes || {})) if (valid.has(opt)) counts[opt] = (counts[opt] || 0) + 1;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const myVote = userId ? (p.votes || {})[userId] || null : null;
  const out = options.map(o => ({ ...o, votes: counts[o.id] || 0, pct: total ? Math.round((counts[o.id] || 0) / total * 100) : 0, is_my_vote: myVote === o.id }))
    .sort((a, b) => Number(a.blocked) - Number(b.blocked));
  const ranked = out.filter(o => !o.blocked).sort((a, b) => b.votes - a.votes);
  const leader = ranked[0] && ranked[0].votes > 0 && (!ranked[1] || ranked[1].votes < ranked[0].votes) ? ranked[0] : null;
  const isOpen = p.status === 'open' && !(p.deadline_at && Date.parse(p.deadline_at) <= Date.now());
  const { members = [] } = p;
  return { id: p.id, code: p.code, title: p.title, meal_slot: p.meal_slot, status: isOpen ? 'open' : 'closed', is_open: isOpen,
    deadline_at: p.deadline_at || null, created_by_me: !!userId && p.created_by === userId,
    is_member: !!userId && members.some(m => m.user_id === userId),
    members_count: members.length, voted_count: Object.keys(p.votes || {}).filter(u => valid.has(p.votes[u])).length,
    members: members.map(m => ({ name: m.name, voted: valid.has((p.votes || {})[m.user_id]), is_me: m.user_id === userId })),
    combined_allergies: allergyLabels(combined), options: out, total_votes: total, leader, tie: !leader && total > 0,
    my_vote: myVote && valid.has(myVote) ? myVote : null,
    share_text: `Vào "Hôm nay ăn gì" → Vote nhóm, nhập mã ${p.code} để chọn "${p.title}"`,
    is_demo: !!p.is_demo, created_at: p.created_at };
}

async function pollCandidates(ctx, allergies, mealSlot) {
  const view = await ctx.view();
  const profile = { ...(view.userProfile || {}), hard_allergies: allergies };
  const r = buildCandidates({ ...view, userProfile: profile, suggestionHistory: [] },
    { mode: 'both', meal_slot: mealSlot, budget_min: 0, budget_max: 100000000 });
  return { ...r, items: r.candidates.map(c => ({ dish_id: c.dish_id, name: c.dish.name, img_key: c.dish.img_key || null,
    allergen_tags: effectiveAllergens(c.dish), place_id: c.nearest_place?.place_id || null, place_name: c.nearest_place?.place_name || null,
    distance_m: c.nearest_place?.distance_m ?? null, price_vnd: c.price_vnd, option_type: c.option_type })) };
}

const myAllergies = ctx => (Array.isArray(ctx.profile?.hard_allergies) ? ctx.profile.hard_allergies.filter(t => typeof t === 'string') : []);

async function pollRoutes(ctx) {
  const { method, pathname, body, util, userId, ms, searchParams } = ctx;
  if (!pathname.startsWith('/api/v1/polls')) return null;
  if (!userId) return util.unauthorized();
  const all = () => ms.list(M, 'poll');

  if (pathname === '/api/v1/polls' && method === 'GET') {
    const items = (await all()).filter(p => p.is_demo || (p.members || []).some(m => m.user_id === userId))
      .map(p => presentPoll(p, userId)).sort((a, b) => Number(b.is_member) - Number(a.is_member) || String(b.created_at).localeCompare(String(a.created_at)));
    return { status: 200, data: { total: items.length, items } };
  }

  if (pathname === '/api/v1/polls/candidates' && method === 'GET') {
    const slot = searchParams.get('meal_slot') || 'lunch';
    const r = await pollCandidates(ctx, myAllergies(ctx), slot);
    if (!r.context.valid) return util.bad('meal_slot không hợp lệ');
    return { status: 200, data: { total: r.items.length, items: r.items, applied_allergies: allergyLabels(myAllergies(ctx)) } };
  }

  if (pathname === '/api/v1/polls' && method === 'POST') {
    const title = util.cleanText(body.title, 80);
    if (!title) return util.bad('Tên phòng vote (title) là bắt buộc');
    const slot = body.meal_slot === undefined ? 'lunch' : String(body.meal_slot);
    if (!['breakfast', 'lunch', 'dinner', 'snack'].includes(slot)) return util.bad('meal_slot không hợp lệ');
    const minutes = body.deadline_minutes === undefined ? 180 : Number(body.deadline_minutes);
    if (!Number.isInteger(minutes) || minutes < 10 || minutes > 7 * 1440) return util.bad('deadline_minutes 10–10080');
    const mine = myAllergies(ctx);
    const pool = await pollCandidates(ctx, mine, slot);
    let chosen;
    if (body.dish_ids !== undefined) {
      if (!Array.isArray(body.dish_ids) || body.dish_ids.length < 2 || body.dish_ids.length > 6) return util.bad('dish_ids: 2–6 món');
      const ids = [...new Set(body.dish_ids.map(x => util.cleanText(x, 32)))];
      chosen = [];
      for (const id of ids) {
        const c = pool.items.find(x => x.dish_id === id);
        if (!c) return { status: 422, data: { error: 'Món không an toàn hoặc không phù hợp bữa đã chọn', dish_id: id } };
        chosen.push(c);
      }
      if (chosen.length < 2) return util.bad('dish_ids: ít nhất 2 món khác nhau');
    } else {
      chosen = pool.items.slice(0, 3);
      if (chosen.length < 2) return { status: 422, data: { error: 'Không đủ món an toàn để tạo phòng vote', reasons: pool.reasons } };
    }
    const all0 = await all();
    let code;
    do code = newCode(); while (all0.some(p => p.code === code));
    const p = await ms.insert({ module: M, kind: 'poll', ownerId: userId, data: {
      code, title, meal_slot: slot, status: 'open', created_by: userId, deadline_at: new Date(Date.now() + minutes * 60000).toISOString(),
      members: [{ user_id: userId, name: memberName(ctx.authUser, 1), allergies: mine, joined_at: new Date().toISOString() }],
      options: chosen.map((c, i) => ({ id: `OPT-${i + 1}`, dish_id: c.dish_id, name: c.name, img_key: c.img_key, allergen_tags: c.allergen_tags,
        place_id: c.place_id, place_name: c.place_name, distance_m: c.distance_m })),
      votes: {} } });
    return { status: 201, data: presentPoll(p, userId) };
  }

  if (pathname === '/api/v1/polls/join' && method === 'POST') {
    const code = util.cleanText(body.code, 12).toUpperCase().replace(/\s/g, '');
    if (!/^[A-Z0-9]{4,12}$/.test(code)) return util.bad('Mã phòng không hợp lệ');
    const p = (await all()).find(x => x.code === code);
    if (!p) return util.notFound('Không tìm thấy phòng vote với mã này');
    if (presentPoll(p, userId).status !== 'open') return { status: 409, data: { error: 'Phòng vote đã đóng' } };
    const mine = myAllergies(ctx);
    const next = await ms.update(p.id, cur => {
      const members = cur.members || [];
      const i = members.findIndex(m => m.user_id === userId);
      if (i >= 0) { members[i] = { ...members[i], allergies: mine }; return { ...cur, members }; }
      if (members.length >= 50) return null;
      return { ...cur, members: [...members, { user_id: userId, name: memberName(ctx.authUser, members.length + 1), allergies: mine, joined_at: new Date().toISOString() }] };
    });
    if (!(next.members || []).some(m => m.user_id === userId)) return { status: 409, data: { error: 'Phòng đã đủ 50 người' } };
    return { status: 200, data: presentPoll(next, userId) };
  }

  const one = pathname.match(/^\/api\/v1\/polls\/([^/]+)(?:\/(vote|close))?$/);
  if (!one) return null;
  const p = await ms.get(one[1]);
  if (!p || p.module !== M || p.kind !== 'poll') return util.notFound('Không tìm thấy phòng vote');
  const member = (p.members || []).some(m => m.user_id === userId);
  if (!one[2] && method === 'GET') {
    if (!member && !p.is_demo) return util.forbidden('Hãy nhập mã phòng để tham gia');
    return { status: 200, data: presentPoll(p, userId) };
  }
  if (one[2] === 'vote' && method === 'POST') {
    if (!member) return util.forbidden('Hãy nhập mã phòng để tham gia trước khi vote');
    const view = presentPoll(p, userId);
    if (!view.is_open) return { status: 409, data: { error: 'Phòng vote đã đóng' } };
    const optId = util.cleanText(body.option_id, 16) || view.options.find(o => o.dish_id === body.dish_id)?.id;
    const opt = view.options.find(o => o.id === optId);
    if (!opt) return util.bad('option_id không thuộc phòng vote này');
    if (opt.blocked) return { status: 409, data: { error: 'Món này đã bị loại vì trùng dị ứng của thành viên', option_id: opt.id } };
    const next = await ms.update(p.id, cur => ({ ...cur, votes: { ...(cur.votes || {}), [userId]: opt.id } }));
    return { status: 200, data: presentPoll(next, userId) };
  }
  if (one[2] === 'close' && method === 'POST') {
    if (p.created_by !== userId) return util.forbidden('Chỉ người tạo phòng được chốt');
    const next = await ms.update(p.id, cur => ({ ...cur, status: 'closed', closed_at: new Date().toISOString() }));
    return { status: 200, data: presentPoll(next, userId) };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Streak & badges (from the real eaten history)
// ---------------------------------------------------------------------------
async function gamification(ctx) {
  return computeUserGamification(ctx.repo, ctx.ms, ctx.userId);
}

// ---------------------------------------------------------------------------
// GPS-verified reviews (+ honest sandbox checkin flag & place rating sync)
// ---------------------------------------------------------------------------
const pubReview = (r, userId) => ({ id: r.id, place_id: r.place_id, place_name: r.place_name, author_name: r.author_name,
  rating: r.rating, text: r.text, dish_id: r.dish_id || null, distance_m: r.distance_m,
  verified: r.sandbox_checkin ? false : !!r.verified,
  sandbox_checkin: !!r.sandbox_checkin,
  badge: r.sandbox_checkin ? '🧪 Check-in thử nghiệm (Sandbox)' : (r.verified ? '✔ Đã ghé quán (GPS)' : 'Đánh giá cộng đồng'),
  img_key: r.img_key || null, photo_url: r.photo_url || null,
  helpful_count: Array.isArray(r.helpful_by) ? r.helpful_by.length : (Number(r.helpful_count) || 0),
  helpful_by_me: !!userId && Array.isArray(r.helpful_by) && r.helpful_by.includes(userId),
  visited_at: r.visited_at || r.created_at,
  is_mine: !!userId && r.owner_id === userId, is_demo: !!r.is_demo,
  // Reply written by the place's owner/manager in the merchant portal (M6-S02 overview).
  reply: r.reply && r.reply.text ? { text: r.reply.text, at: r.reply.at, label: 'Phản hồi của quán' } : null });

async function syncPlaceRating(repo, ms, placeId) {
  if (!placeId) return;
  const place = await repo.getPlace(placeId).catch(() => null);
  if (!place) return;
  const rows = (await ms.list(M, 'review')).filter(r => r.place_id === placeId);
  const count = rows.length;
  const avg = count ? Math.round((rows.reduce((s, r) => s + (Number(r.rating) || 0), 0) / count) * 10) / 10 : 0;
  await repo.savePlace({ ...place, rating: avg, review_count: count }).catch(() => {});
}

function parseGoogleMapsCoords(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const s = raw.trim();
  const atMatch = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]), lng = Number(atMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  const dMatch = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (dMatch) {
    const lat = Number(dMatch[1]), lng = Number(dMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  const qMatch = s.match(/[?&](?:q|ll|query)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (qMatch) {
    const lat = Number(qMatch[1]), lng = Number(qMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

async function reviewStats(ms, placeId, userId) {
  const items = (await ms.list(M, 'review')).filter(r => r.place_id === placeId)
    .sort((a, b) => String(b.visited_at || b.created_at).localeCompare(String(a.visited_at || a.created_at))).map(r => pubReview(r, userId));
  return { items, total: items.length, avg_rating: items.length ? Math.round(items.reduce((s, r) => s + r.rating, 0) / items.length * 10) / 10 : null };
}

async function submitReview(ctx, placeId) {
  const { body, util, userId, ms, repo } = ctx;
  if (!userId) return util.unauthorized();
  const place = placeId ? await repo.getPlace(placeId) : null;
  if (!place || !publicPlace(place)) return util.notFound('Không tìm thấy quán');
  const isSandboxCheckin = body.sandbox_checkin === true;
  const lat = Number(body.lat), lng = Number(body.lng);
  const given = v => v !== undefined && v !== null && v !== '';
  if (!given(body.lat) || !given(body.lng) || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
    return { status: 400, data: { verified: false, status: 'location_required', error: 'Cần vị trí GPS hiện tại (lat, lng) để xác minh đã ghé quán' } };
  const distance = haversineDistanceMeters(lat, lng, Number(place.lat), Number(place.lng));
  if (!isSandboxCheckin && !(distance <= MAX_REVIEW_DISTANCE_M))
    return { status: 400, data: { verified: false, status: 'rejected_distance', distance_m: distance, max_distance_m: MAX_REVIEW_DISTANCE_M,
      error: `Cần ở trong bán kính ${MAX_REVIEW_DISTANCE_M}m quanh quán để đánh giá (hiện cách ${distance}m).`,
      message: `Cần ở trong bán kính ${MAX_REVIEW_DISTANCE_M}m quanh quán để đánh giá xác thực GPS (Hiện cách ${distance}m).` } };
  if (!isSandboxCheckin && given(body.accuracy_m) && !(Number(body.accuracy_m) >= 0 && Number(body.accuracy_m) <= MAX_REVIEW_DISTANCE_M))
    return { status: 400, data: { verified: false, status: 'low_accuracy', error: 'Tín hiệu GPS chưa đủ chính xác, hãy thử lại ngoài trời' } };
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { status: 400, data: { verified: false, error: 'rating phải là số nguyên 1–5' } };
  const text = util.cleanText(body.text ?? body.comment, 500);
  if (text.length < 3) return { status: 400, data: { verified: false, error: 'Nội dung đánh giá (text) ít nhất 3 ký tự' } };
  const dishId = util.cleanText(body.dish_id, 32) || null;
  if (dishId && !(place.menu || []).some(m => m.dish_id === dishId)) return util.bad('Món không có trong thực đơn của quán');
  const today = localDate();
  const dup = (await ms.list(M, 'review', { ownerId: userId })).find(r => r.place_id === place.id && localDate(Date.parse(r.created_at)) === today);
  if (dup) return { status: 409, data: { verified: true, error: 'Bạn đã đánh giá quán này hôm nay', review_id: dup.id } };
  const photoUrl = typeof body.photo_url === 'string' && /^\/api\/v1\/media\/[A-Za-z0-9_-]+$/.test(body.photo_url.trim())
    ? body.photo_url.trim()
    : null;
  const rec = await ms.insert({ module: M, kind: 'review', ownerId: userId, data: {
    place_id: place.id, place_name: place.name, author_name: memberName(ctx.authUser, 1), rating, text, dish_id: dishId,
    distance_m: isSandboxCheckin ? null : distance, verified: !isSandboxCheckin, sandbox_checkin: isSandboxCheckin,
    img_key: place.img_key || null, photo_url: photoUrl, helpful_by: [], visited_at: new Date().toISOString() } });
  await syncPlaceRating(repo, ms, place.id);
  const stats = await reviewStats(ms, place.id, userId);
  return { status: 200, data: { ...pubReview(rec, userId), status: 'published', comment: text,
    place_avg_rating: stats.avg_rating, place_review_count: stats.total } };
}

// ---------------------------------------------------------------------------
// Dish Ratings & Aggregated Summary (GET/POST/DELETE /api/v1/dishes/:id/ratings)
// ---------------------------------------------------------------------------
const pubDishRating = (r, userId) => ({
  id: r.id,
  dish_id: r.dish_id,
  author_name: r.author_name || 'Thực khách',
  rating: Number(r.rating) || 5,
  tags: Array.isArray(r.tags) ? r.tags : [],
  comment: r.comment || '',
  photo_url: r.photo_url || null,
  helpful_count: Array.isArray(r.helpful_by) ? r.helpful_by.length : (Number(r.helpful_count) || 0),
  helpful_by_me: !!userId && Array.isArray(r.helpful_by) && r.helpful_by.includes(userId),
  is_mine: !!userId && r.owner_id === userId,
  source: 'dish_rating',
  place_name: null,
  verified_gps: false,
  is_demo: !!r.is_demo,
  created_at: r.created_at,
  updated_at: r.updated_at || r.created_at
});

async function dishRatingStats(ms, dishId, userId) {
  const [rawDishRatings, rawPlaceReviews] = await Promise.all([
    ms.list(M, 'dish_rating'),
    ms.list(M, 'review')
  ]);
  const direct = rawDishRatings
    .filter(r => r.dish_id === dishId && !r.admin_hidden)
    .map(r => ({ ...pubDishRating(r, userId), featured: !!r.featured }));
  const fromPlaceReviews = rawPlaceReviews
    .filter(r => r.dish_id === dishId)
    .map(r => ({
      id: r.id,
      dish_id: dishId,
      author_name: r.author_name || 'Thực khách',
      rating: Number(r.rating) || 5,
      tags: [],
      comment: r.text || '',
      is_mine: !!userId && r.owner_id === userId,
      source: 'place_review',
      place_name: r.place_name || null,
      verified_gps: !!r.verified,
      is_demo: !!r.is_demo,
      created_at: r.visited_at || r.created_at,
      updated_at: r.updated_at || r.created_at
    }));

  const combined = [...direct, ...fromPlaceReviews].sort((a, b) =>
    String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''))
  );
  const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  const tagMap = new Map();
  let sum = 0;
  for (const item of combined) {
    const s = Math.max(1, Math.min(5, Math.round(Number(item.rating) || 5)));
    breakdown[s] = (breakdown[s] || 0) + 1;
    sum += s;
    for (const t of item.tags || []) {
      tagMap.set(t, (tagMap.get(t) || 0) + 1);
    }
  }
  const total = combined.length;
  const avg = total ? Number((sum / total).toFixed(1)) : null;
  const topTags = Array.from(tagMap.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'vi'))
    .slice(0, 8);
  const myRating = userId ? direct.find(r => r.is_mine) || null : null;
  const cooksnaps = direct
    .filter(r => !!r.photo_url)
    .slice(0, 16)
    .map(r => ({
      id: r.id,
      photo_url: r.photo_url,
      author_name: r.author_name,
      rating: r.rating,
      comment: r.comment,
      helpful_count: r.helpful_count,
      created_at: r.updated_at || r.created_at
    }));
  return {
    total_ratings: total,
    avg_rating: avg,
    breakdown,
    top_tags: topTags,
    cooksnaps_count: cooksnaps.length,
    cooksnaps,
    my_rating: myRating,
    items: combined.slice(0, 30)
  };
}

export default {
  id: M,
  personalKinds: ['poll', 'review', 'badge', 'dish_rating', 'points_ledger', 'minigame_play', 'user_reward', 'quest_claim', 'referral'],
  seed,
  async route(ctx) {
    const { method, pathname, util, userId, ms, body } = ctx;
    const polls = await pollRoutes(ctx);
    if (polls) return polls;

    // Dish Ratings & Aggregated Summary
    const drMatch = pathname.match(/^\/api\/v1\/dishes\/([^/]+)\/ratings(\/mine)?$/);
    if (drMatch) {
      const targetDishId = decodeURIComponent(drMatch[1]);
      const isMinePath = Boolean(drMatch[2]);
      const dish = await ctx.repo.getDish(targetDishId);
      if (!dish) return util.notFound('Không tìm thấy món ăn');

      if (!isMinePath && method === 'GET') {
        const stats = await dishRatingStats(ms, dish.id, userId);
        return { status: 200, data: { dish_id: dish.id, dish_name: dish.name, ...stats } };
      }
      if (!isMinePath && method === 'POST') {
        if (!userId) return util.unauthorized();
        const rating = Number(body.rating);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
          return util.bad('rating phải là số nguyên từ 1 đến 5');
        }
        const rawTags = Array.isArray(body.tags) ? body.tags : [];
        const tags = [...new Set(rawTags.map(t => util.cleanText(t, 40)).filter(Boolean))].slice(0, 6);
        const comment = util.cleanText(body.comment ?? body.text ?? '', 400);
        let photoUrl = undefined;
        if (body.photo_url === null || body.photo_url === '') {
          photoUrl = null;
        } else if (typeof body.photo_url === 'string' && body.photo_url.trim()) {
          const raw = body.photo_url.trim();
          if (/^\/api\/v1\/media\/[A-Za-z0-9_-]+$/.test(raw)) {
            photoUrl = raw;
          } else if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(raw)) {
            const uploaded = await uploadCommunityMedia(ctx.repo, userId, { data_url: raw, filename: `cooksnap-${dish.id}.jpg` });
            photoUrl = uploaded.url;
          }
        }
        const authorName = memberName(ctx.authUser, 1);
        const existing = (await ms.list(M, 'dish_rating', { ownerId: userId })).find(r => r.dish_id === dish.id);
        let rec;
        if (existing) {
          rec = await ms.update(existing.id, cur => ({
            ...cur,
            rating,
            tags,
            comment,
            ...(photoUrl !== undefined ? { photo_url: photoUrl } : {}),
            author_name: authorName,
            updated_at: new Date().toISOString()
          }));
        } else {
          rec = await ms.insert({
            module: M,
            kind: 'dish_rating',
            ownerId: userId,
            data: {
              dish_id: dish.id,
              dish_name: dish.name,
              author_name: authorName,
              rating,
              tags,
              comment,
              photo_url: photoUrl || null,
              helpful_by: []
            }
          });
        }
        const stats = await dishRatingStats(ms, dish.id, userId);
        return { status: 200, data: { dish_id: dish.id, dish_name: dish.name, rating: pubDishRating(rec, userId), ...stats } };
      }
      if (isMinePath && method === 'DELETE') {
        if (!userId) return util.unauthorized();
        const existing = (await ms.list(M, 'dish_rating', { ownerId: userId })).find(r => r.dish_id === dish.id);
        if (!existing) return util.notFound('Bạn chưa có đánh giá nào cho món này');
        await ms.remove(existing.id);
        const stats = await dishRatingStats(ms, dish.id, userId);
        return { status: 200, data: { deleted: true, dish_id: dish.id, ...stats } };
      }
    }

    // Toggle helpful upvote on a dish rating
    const drHelp = pathname.match(/^\/api\/v1\/dishes\/([^/]+)\/ratings\/([^/]+)\/helpful$/);
    if (drHelp && method === 'POST') {
      if (!userId) return util.unauthorized();
      const ratingId = decodeURIComponent(drHelp[2]);
      const rec = await ms.get(ratingId);
      if (!rec || rec.module !== M || rec.kind !== 'dish_rating') return util.notFound('Không tìm thấy đánh giá món');
      const curList = Array.isArray(rec.helpful_by) ? rec.helpful_by : [];
      const had = curList.includes(userId);
      const nextList = had ? curList.filter(u => u !== userId) : [...curList, userId];
      await ms.update(rec.id, cur => ({ ...cur, helpful_by: nextList }));
      return { status: 200, data: { id: rec.id, helpful_count: nextList.length, helpful_by_me: !had } };
    }

    // Consumer Dish Edit / Allergen Correction Suggestion -> enters M9 ai_proposal queue (dish_update)
    const sugEditM = pathname.match(/^\/api\/v1\/dishes\/([^/]+)\/suggest-edit$/);
    if (sugEditM && method === 'POST') {
      if (!userId) return util.unauthorized();
      const targetDishId = decodeURIComponent(sugEditM[1]);
      const dish = await ctx.repo.getDish(targetDishId);
      if (!dish) return util.notFound('Không tìm thấy món ăn');
      // Anti-spam daily cap for user contributions
      const gCfg = await getGamifConfig(ms);
      const today = localDate();
      const myTodayProps = (await ms.list('M9', 'ai_proposal', { ownerId: userId }))
        .filter(p => p.source === 'community_user' && localDate(Date.parse(p.created_at || Date.now())) === today).length;
      if (myTodayProps >= Number(gCfg.daily_caps.contribution_submit_per_day || 5)) {
        return { status: 429, data: { error: `Bạn đã gửi đủ ${gCfg.daily_caps.contribution_submit_per_day} đóng góp trong hôm nay. Vui lòng quay lại vào ngày mai nhé!` } };
      }
      const note = util.cleanText(body.note, 500);
      const feedbackType = ['recipe_improve', 'wrong_image', 'price_update', 'allergy_note', 'other'].includes(body.feedback_type) ? body.feedback_type : 'recipe_improve';
      const wrongImage = body.wrong_image === true || feedbackType === 'wrong_image';
      const extraAllergens = (Array.isArray(body.extra_allergens) ? body.extra_allergens : [])
        .filter(t => ['shrimp', 'shellfish', 'shrimp_paste', 'fish', 'egg', 'soy', 'peanut', 'gluten', 'dairy'].includes(t));
      const suggestedTip = util.cleanText(body.tip, 300) || null;
      const suggestedDesc = util.cleanText(body.description, 500) || null;
      const prepMinutes = Number(body.prep_minutes);
      if (note.length < 4 && !extraAllergens.length && !suggestedTip && !suggestedDesc && !wrongImage) {
        return util.bad('Vui lòng nhập nội dung góp ý hoặc chọn cảnh báo dị ứng/ảnh sai cần bổ sung');
      }
      const contributor = memberName(ctx.authUser, 1);
      // Rule 4: ADD-only allergen union
      const mergedAllergens = [...new Set([...effectiveAllergens(dish), ...extraAllergens, ...inferredDishAllergens({ name: dish.name, ingredients: dish.ingredients })])];
      const propId = `PROP-DSH-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const payload = {
        name: dish.name,
        region: dish.region,
        ref_price: dish.ref_price,
        calories: dish.calories,
        prep_minutes: Number.isFinite(prepMinutes) && prepMinutes >= 5 && prepMinutes <= 600 ? Math.round(prepMinutes) : dish.prep_minutes,
        spice_level: dish.spice_level,
        meal_slots: dish.meal_slots,
        description: suggestedDesc || (suggestedTip ? `${dish.description || ''}\nMẹo cộng đồng: ${suggestedTip}`.trim() : dish.description || ''),
        allergen_tags: mergedAllergens,
        ingredients: dish.ingredients || [],
        steps: dish.steps || [],
        tags: dish.tags || []
      };
      const rec = await ms.insert({
        module: 'M9',
        kind: 'ai_proposal',
        id: propId,
        ownerId: userId,
        data: {
          entity_type: 'dish_update',
          target_dish_id: dish.id,
          feedback_type: feedbackType,
          wrong_image_report: wrongImage,
          status: 'pending_review',
          source: 'community_user',
          source_agent: `Góp ý cộng đồng (${contributor})`,
          submitted_by: userId,
          submitted_by_name: contributor,
          prompt: [wrongImage ? '🖼 Báo ảnh món chưa đúng' : '', note, extraAllergens.length ? `Bổ sung dị ứng: ${extraAllergens.join(', ')}` : '', suggestedTip ? `Mẹo nấu: ${suggestedTip}` : ''].filter(Boolean).join(' · '),
          before_snapshot: {
            name: dish.name,
            description: dish.description || '',
            allergen_tags: effectiveAllergens(dish),
            ingredients_count: (dish.ingredients || []).length,
            steps_count: (dish.steps || []).length
          },
          allergen_warnings: extraAllergens,
          allergen_checked: true,
          payload
        }
      });
      return {
        status: 201,
        data: {
          id: rec.id,
          dish_id: dish.id,
          status: 'pending_review',
          added_allergens: extraAllergens,
          message: 'Đã gửi góp ý chỉnh sửa món ăn tới Admin kiểm duyệt. Cảm ơn bạn đã chung tay chuẩn hóa công thức!'
        }
      };
    }

    // Toggle helpful upvote on a place review
    const rvHelp = pathname.match(/^\/api\/v1\/reviews\/([^/]+)\/helpful$/);
    if (rvHelp && method === 'POST') {
      if (!userId) return util.unauthorized();
      const reviewId = decodeURIComponent(rvHelp[1]);
      const rec = await ms.get(reviewId);
      if (!rec || rec.module !== M || rec.kind !== 'review') return util.notFound('Không tìm thấy đánh giá quán');
      const curList = Array.isArray(rec.helpful_by) ? rec.helpful_by : [];
      const had = curList.includes(userId);
      const nextList = had ? curList.filter(u => u !== userId) : [...curList, userId];
      await ms.update(rec.id, cur => ({ ...cur, helpful_by: nextList }));
      return { status: 200, data: { id: rec.id, helpful_count: nextList.length, helpful_by_me: !had } };
    }

    // Quick App / UX Feedback from Desktop Măm AI Widget -> SYS/ticket (category: user_feedback)
    if (pathname === '/api/v1/community/feedback' && method === 'POST') {
      if (!userId) return util.unauthorized();
      const cat = util.cleanText(body.category, 32) || 'idea';
      const allowedCats = ['idea', 'bug', 'dish_place', 'praise', 'other'];
      const category = allowedCats.includes(cat) ? cat : 'other';
      const message = util.cleanText(body.message ?? body.text, 1000);
      if (message.length < 3) return util.bad('Vui lòng nhập nội dung góp ý (tối thiểu 3 ký tự)');
      const pageRoute = util.cleanText(body.page_route, 100) || '/';
      const rating = body.rating !== undefined && body.rating !== null && body.rating !== '' ? Number(body.rating) : null;
      const safeRating = rating !== null && Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null;
      const sender = memberName(ctx.authUser, 1);
      const CAT_LABEL = { idea: 'Đề xuất tính năng', bug: 'Báo lỗi ứng dụng', dish_place: 'Thiếu món / quán', praise: 'Khen ngợi', other: 'Góp ý khác' };
      const tId = `TKT-FB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      await ms.insert({
        module: 'SYS',
        kind: 'ticket',
        id: tId,
        ownerId: userId,
        isDemo: false,
        data: {
          subject: `[Góp ý · ${CAT_LABEL[category]}] từ ${sender}`,
          detail: `${message}${safeRating ? ` (Đánh giá: ${safeRating}★)` : ''} · Trang: ${pageRoute}`,
          category: 'user_feedback',
          feedback_type: category,
          rating: safeRating,
          page_route: pageRoute,
          priority: category === 'bug' ? 'high' : 'low',
          status: 'open',
          created_by: userId,
          created_by_name: sender,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }
      });
      return {
        status: 201,
        data: {
          id: tId,
          saved: true,
          category,
          message: 'Cảm ơn bạn đã góp ý! Đội ngũ Taste of Vietnam đã ghi nhận vào hệ thống.'
        }
      };
    }

    // User Flagging / Report Abuse on Community UGC -> SYS/ticket for Admin moderation
    if (pathname === '/api/v1/community/flag' && method === 'POST') {
      if (!userId) return util.unauthorized();
      const targetType = util.cleanText(body.target_type, 32);
      const targetId = util.cleanText(body.target_id, 80);
      const reason = util.cleanText(body.reason, 300);
      if (!['recipe', 'comment', 'review', 'dish_rating'].includes(targetType)) return util.bad('Loại nội dung báo cáo không hợp lệ');
      if (!targetId) return util.bad('Thiếu mã nội dung cần báo cáo');
      if (reason.length < 3) return util.bad('Vui lòng ghi rõ lý do báo cáo (tối thiểu 3 ký tự)');
      const existingFlag = (await ms.list('SYS', 'ticket', { ownerId: userId })).find(t => t.category === 'ugc_flag' && t.target_ref === `${targetType}:${targetId}` && t.status === 'open');
      if (existingFlag) return { status: 200, data: { flagged: true, already_flagged: true, ticket_id: existingFlag.id, message: 'Bạn đã báo cáo nội dung này trước đó, Admin đang xem xét.' } };
      const tId = `TKT-FLG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const reporter = memberName(ctx.authUser, 1);
      await ms.insert({
        module: 'SYS',
        kind: 'ticket',
        id: tId,
        ownerId: userId,
        isDemo: false,
        data: {
          subject: `Báo cáo vi phạm cộng đồng (${targetType} · ${targetId})`,
          detail: `Thành viên ${reporter} báo cáo ${targetType} (${targetId}). Lý do: ${reason}`,
          category: 'ugc_flag',
          priority: 'medium',
          status: 'open',
          target_type: targetType,
          target_id: targetId,
          target_ref: `${targetType}:${targetId}`,
          created_by: userId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }
      });
      return { status: 201, data: { flagged: true, ticket_id: tId, message: 'Đã ghi nhận báo cáo vi phạm cho đội ngũ kiểm duyệt Admin.' } };
    }

    // My Place Reports history
    if (pathname === '/api/v1/me/reports' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const [reports, places] = await Promise.all([
        typeof ctx.repo.listPlaceReports === 'function' ? ctx.repo.listPlaceReports({}).catch(() => []) : Promise.resolve([]),
        ctx.repo.listPlaces()
      ]);
      const pMap = new Map(places.map(p => [p.id, p.name]));
      const mine = (reports || [])
        .filter(r => r.user_id === userId)
        .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
        .slice(0, 40)
        .map(r => ({
          id: r.id,
          place_id: r.place_id,
          place_name: pMap.get(r.place_id) || r.place_id,
          reason: r.reason,
          evidence: r.evidence || '',
          status: r.status || 'pending_review',
          resolution_reason: r.resolution_reason || null,
          created_at: r.created_at,
          resolved_at: r.resolved_at || null
        }));
      return { status: 200, data: { total: mine.length, items: mine } };
    }

    // Unified Personal Contributions Hub (for ProfilePage)
    if (pathname === '/api/v1/me/contributions' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const [proposals, reviews, ratings, recipes, reports, places, dishes] = await Promise.all([
        ms.list('M9', 'ai_proposal', { ownerId: userId }),
        ms.list(M, 'review', { ownerId: userId }),
        ms.list(M, 'dish_rating', { ownerId: userId }),
        typeof ctx.repo.listRecipes === 'function' ? ctx.repo.listRecipes().then(rs => rs.filter(r => r.author_id === userId)).catch(() => []) : Promise.resolve([]),
        typeof ctx.repo.listPlaceReports === 'function' ? ctx.repo.listPlaceReports({}).then(rs => (rs || []).filter(r => r.user_id === userId)).catch(() => []) : Promise.resolve([]),
        ctx.repo.listPlaces(),
        ctx.repo.listDishes()
      ]);
      const pMap = new Map(places.map(p => [p.id, p.name]));
      const dMap = new Map(dishes.map(d => [d.id, d.name]));
      const placeSuggestions = proposals
        .filter(p => p.source === 'community_user' && p.entity_type === 'place')
        .reverse()
        .slice(0, 20)
        .map(p => ({ id: p.id, name: p.payload?.name || p.draft?.name || 'Quán đề xuất', address: p.payload?.address || '', status: p.status, review_reason: p.reject_reason || null, created_at: p.created_at }));
      const dishSuggestions = proposals
        .filter(p => p.source === 'community_user' && p.entity_type === 'dish_update')
        .reverse()
        .slice(0, 20)
        .map(p => ({ id: p.id, dish_id: p.target_dish_id, dish_name: dMap.get(p.target_dish_id) || p.payload?.name || 'Món ăn', note: p.prompt || '', status: p.status, review_reason: p.reject_reason || null, created_at: p.created_at }));
      const myReports = reports.slice(0, 20).map(r => ({
        id: r.id, place_id: r.place_id, place_name: pMap.get(r.place_id) || r.place_id,
        reason: r.reason, evidence: r.evidence || '', status: r.status || 'pending_review',
        resolution_reason: r.resolution_reason || null, created_at: r.created_at
      }));
      return {
        status: 200,
        data: {
          counts: {
            place_suggestions: placeSuggestions.length,
            dish_suggestions: dishSuggestions.length,
            reviews: reviews.length,
            cooksnaps: ratings.filter(r => !!r.photo_url).length,
            dish_ratings: ratings.length,
            recipes: recipes.length,
            reports: myReports.length
          },
          place_suggestions: placeSuggestions,
          dish_suggestions: dishSuggestions,
          reviews: reviews.reverse().slice(0, 20).map(r => pubReview(r, userId)),
          cooksnaps: ratings.filter(r => !!r.photo_url).reverse().slice(0, 20).map(r => ({ ...pubDishRating(r, userId), dish_name: r.dish_name || dMap.get(r.dish_id) || r.dish_id })),
          recipes: recipes.slice(0, 20).map(r => ({ id: r.id, title: r.title, likes_count: r.likes_count || 0, tips_received_vnd: r.tips_received_vnd || 0, prep_time_minutes: r.prep_time_minutes })),
          reports: myReports
        }
      };
    }

    if (pathname === '/api/v1/me/gamification' && method === 'GET') {
      if (!userId) return util.unauthorized();
      return { status: 200, data: await gamification(ctx) };
    }

    // Gamification Hub, Quests Claim, Rewards Redeem, Titles & Leaderboard
    if (pathname === '/api/v1/gamification/hub' && method === 'GET') {
      if (!userId) return util.unauthorized();
      return { status: 200, data: await gamification(ctx) };
    }

    if (pathname === '/api/v1/gamification/leaderboard' && method === 'GET') {
      const period = ['week', 'month', 'all'].includes(ctx.searchParams.get('period')) ? ctx.searchParams.get('period') : 'all';
      const limit = Math.min(50, Math.max(5, Number(ctx.searchParams.get('limit')) || 20));
      const lb = await buildLeaderboard(ctx.repo, ms, { period, includeHidden: false, limit });
      const myPos = userId ? lb.items.find(x => x.user_id === userId) || null : null;
      return { status: 200, data: { ...lb, me: myPos } };
    }

    const qClaim = pathname.match(/^\/api\/v1\/gamification\/quests\/([^/]+)\/claim$/);
    if (qClaim && method === 'POST') {
      if (!userId) return util.unauthorized();
      const questId = decodeURIComponent(qClaim[1]);
      const hub = await computeUserGamification(ctx.repo, ms, userId);
      const q = (hub.quests || []).find(x => x.id === questId);
      if (!q) return util.notFound('Không tìm thấy nhiệm vụ đang mở');
      if (q.claimed) return { status: 409, data: { error: 'Bạn đã nhận thưởng nhiệm vụ này rồi' } };
      if (!q.completed) return { status: 400, data: { error: `Chưa hoàn thành nhiệm vụ (${q.progress}/${q.goal})`, progress: q.progress, goal: q.goal } };
      const claimId = `QCLM-${q.id}-${q.period_key}-${userId}`.slice(0, 120);
      try {
        await ms.insert({
          module: M,
          kind: 'quest_claim',
          id: claimId,
          ownerId: userId,
          data: { quest_id: q.id, period_key: q.period_key, reward_points: q.reward_points, claimed_at: new Date().toISOString() }
        });
      } catch (e) {
        if (e.status === 409) return { status: 409, data: { error: 'Bạn đã nhận thưởng nhiệm vụ này rồi' } };
        throw e;
      }
      await appendPointsLedger(ms, {
        userId,
        delta: q.reward_points,
        source: 'quest_claim',
        refId: q.id,
        note: `Hoàn thành nhiệm vụ: ${q.title}`
      });
      const updated = await computeUserGamification(ctx.repo, ms, userId);
      return {
        status: 200,
        data: {
          claimed: true,
          quest_id: q.id,
          reward_points: q.reward_points,
          spendable_points: updated.spendable_points,
          lifetime_points: updated.lifetime_points,
          message: `🎉 Nhận thành công +${q.reward_points} điểm từ nhiệm vụ "${q.title}"!`
        }
      };
    }

    const rRedeem = pathname.match(/^\/api\/v1\/gamification\/rewards\/([^/]+)\/redeem$/);
    if (rRedeem && method === 'POST') {
      if (!userId) return util.unauthorized();
      const rewardId = decodeURIComponent(rRedeem[1]);
      const hub = await computeUserGamification(ctx.repo, ms, userId);
      const reward = (hub.rewards || []).find(r => r.id === rewardId);
      if (!reward) return util.notFound('Không tìm thấy phần thưởng này');
      if (reward.redeemed_count >= (Number(reward.limit_per_user) || 1)) {
        return { status: 409, data: { error: 'Bạn đã đạt giới hạn đổi phần thưởng này' } };
      }
      if (hub.spendable_points < Number(reward.cost_points)) {
        return { status: 400, data: { error: `Cần ${reward.cost_points} điểm khả dụng (hiện có ${hub.spendable_points} điểm)` } };
      }
      let grantedWallet = null;
      if (reward.type === 'voucher') {
        const g = await grantM13VoucherToWallet(ms, userId, reward.voucher_id, `Đổi ${reward.cost_points} điểm Gamification`);
        if (!g.ok) return { status: g.already_owned ? 409 : 400, data: { error: g.error } };
        grantedWallet = g.wallet;
      }
      await appendPointsLedger(ms, {
        userId,
        delta: -Math.abs(Number(reward.cost_points)),
        source: 'reward_redeem',
        refId: reward.id,
        note: `Đổi phần thưởng: ${reward.name}`
      });
      // Auto-unequip previous title if redeeming a new title
      if (reward.type === 'title') {
        const existingTitles = (await ms.list(M, 'user_reward', { ownerId: userId })).filter(x => x.type === 'title' && x.equipped);
        for (const t of existingTitles) await ms.update(t.id, cur => ({ ...cur, equipped: false }));
      }
      const ur = await ms.insert({
        module: M,
        kind: 'user_reward',
        ownerId: userId,
        data: {
          reward_id: reward.id,
          reward_name: reward.name,
          type: reward.type,
          title_text: reward.title_text || null,
          icon: reward.icon || '🏅',
          voucher_id: reward.voucher_id || null,
          wallet_id: grantedWallet?.id || null,
          cost_points: Number(reward.cost_points),
          equipped: reward.type === 'title',
          redeemed_at: new Date().toISOString()
        }
      });
      const updated = await computeUserGamification(ctx.repo, ms, userId);
      return {
        status: 200,
        data: {
          redeemed: true,
          reward: ur,
          wallet: grantedWallet,
          spendable_points: updated.spendable_points,
          lifetime_points: updated.lifetime_points,
          message: reward.type === 'voucher'
            ? `🎟️ Đổi thành công! Voucher đã được lưu thẳng vào Ví Voucher M13 của bạn.`
            : `🏅 Đã mở khóa và gắn danh hiệu "${reward.title_text}"!`
        }
      };
    }

    if (pathname === '/api/v1/gamification/title/equip' && method === 'POST') {
      if (!userId) return util.unauthorized();
      const rewardId = util.cleanText(body.reward_id || '', 60);
      const mine = (await ms.list(M, 'user_reward', { ownerId: userId })).filter(x => x.type === 'title');
      if (rewardId && !mine.some(x => x.reward_id === rewardId)) return util.notFound('Bạn chưa mở khóa danh hiệu này');
      for (const t of mine) {
        await ms.update(t.id, cur => ({ ...cur, equipped: rewardId ? cur.reward_id === rewardId : false }));
      }
      return { status: 200, data: { equipped_reward_id: rewardId || null } };
    }

    // 2-Way Referral Program (GET /api/v1/gamification/referral, POST /api/v1/gamification/referral/claim)
    if (pathname === '/api/v1/gamification/referral' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const [cfg, allRefs] = await Promise.all([getGamifConfig(ms), ms.list(M, 'referral')]);
      const myCode = referralCodeForUser(userId);
      const invited = allRefs.filter(r => r.referrer_id === userId);
      const myClaim = allRefs.find(r => r.referee_id === userId) || null;
      return {
        status: 200,
        data: {
          code: myCode,
          referral_bonus: Number(cfg.points.referral_bonus ?? 30),
          referrals_count: invited.length,
          total_bonus_earned: invited.reduce((s, r) => s + (Number(r.bonus_points) || 0), 0),
          already_claimed_referrer: !!myClaim,
          referred_by_code: myClaim?.referrer_code || null,
          share_path: `/gioi-thieu?ref=${myCode}`
        }
      };
    }

    if (pathname === '/api/v1/gamification/referral/claim' && method === 'POST') {
      if (!userId) return util.unauthorized();
      if (ctx.authUser?.guest) return { status: 403, data: { error: 'Vui lòng đăng ký/đăng nhập tài khoản thật để nhận thưởng giới thiệu 2 chiều!' } };
      const rawCode = util.cleanText(body.code || '', 24).toUpperCase().replace(/\s+/g, '');
      if (!/^TOV-[A-F0-9]{6}$/.test(rawCode)) return util.bad('Mã giới thiệu không đúng định dạng (vd: TOV-1A2B3C)');
      const myCode = referralCodeForUser(userId);
      if (rawCode === myCode) return util.bad('Bạn không thể tự nhập mã giới thiệu của chính mình');

      const [cfg, allRefs, allUsers] = await Promise.all([
        getGamifConfig(ms),
        ms.list(M, 'referral'),
        ctx.repo.listUsersForAdmin()
      ]);
      if (allRefs.some(r => r.referee_id === userId)) {
        return { status: 409, data: { error: 'Tài khoản của bạn đã nhận thưởng mã giới thiệu trước đó rồi' } };
      }
      const referrer = allUsers.find(u => !u.guest && referralCodeForUser(u.id) === rawCode);
      if (!referrer) return util.notFound('Không tìm thấy người giới thiệu với mã này');
      if (referrer.id === userId) return util.bad('Bạn không thể tự nhập mã giới thiệu của chính mình');

      const bonus = Math.max(5, Number(cfg.points.referral_bonus ?? 30));
      const refId = `REF-${userId}`.slice(0, 120);
      try {
        await ms.insert({
          module: M,
          kind: 'referral',
          id: refId,
          ownerId: userId,
          data: {
            referrer_id: referrer.id,
            referrer_code: rawCode,
            referee_id: userId,
            referee_name: memberName(ctx.authUser, 1),
            bonus_points: bonus,
            claimed_at: new Date().toISOString()
          }
        });
      } catch (e) {
        if (e.status === 409) return { status: 409, data: { error: 'Tài khoản của bạn đã nhận thưởng mã giới thiệu trước đó rồi' } };
        throw e;
      }

      await Promise.all([
        appendPointsLedger(ms, {
          userId,
          delta: bonus,
          source: 'referral_welcome',
          refId,
          note: `Nhận quà chào mừng từ mã giới thiệu ${rawCode}`
        }),
        appendPointsLedger(ms, {
          userId: referrer.id,
          delta: bonus,
          source: 'referral_invite',
          refId,
          note: `Giới thiệu thành công thành viên ${memberName(ctx.authUser, 1)}`
        }),
        notifyUserCommunity(ms, referrer.id, {
          title: `🎉 Bạn vừa nhận +${bonus} điểm giới thiệu bạn bè!`,
          body: `${memberName(ctx.authUser, 1)} vừa tham gia Taste of Vietnam qua mã ${rawCode} của bạn.`,
          tipTitle: 'Thưởng giới thiệu 2 chiều',
          deeplink: 'profile'
        })
      ]);

      return {
        status: 200,
        data: {
          claimed: true,
          referrer_code: rawCode,
          bonus_points: bonus,
          message: `🎉 Nhận thành công +${bonus} điểm chào mừng (và bạn của bạn cũng nhận +${bonus} điểm)!`
        }
      };
    }

    // Viral Taste Match (Bói Gu Ăn & Đo % Hợp Khẩu Vị — zero-friction public challenge!)
    if (pathname === '/api/v1/viral/taste-match/questions' && method === 'GET') {
      return { status: 200, data: { questions: TASTE_MATCH_QUESTIONS } };
    }

    const pickMatchedDishes = async (prefs, allergies) => {
      const allDishes = await ctx.repo.listDishes();
      const safe = allDishes.filter(d => {
        if (!d || d.category === 'drink' || d.admin_hidden || String(d.id || '').startsWith('MCP-B')) return false;
        if (allergies.length > 0) {
          const eff = effectiveAllergens(d);
          if (!Array.isArray(d.allergen_tags) || eff.some(t => allergies.includes(t))) return false;
        }
        return true;
      });
      const scored = safe.map(d => {
        let s = 0;
        const name = String(d.name || '').toLowerCase();
        const isSoup = d.is_soup === true || /phở|bún|canh|hủ tiếu|mì|cháo|lẩu/i.test(name);
        if (prefs.soup === true && isSoup) s += 3;
        if (prefs.soup === false && !isSoup) s += 3;
        if (prefs.region && d.region === prefs.region) s += 2;
        if (prefs.mild && Number(d.spice_level || 0) <= 1) s += 2;
        if (prefs.spicy && Number(d.spice_level || 0) >= 2) s += 2;
        if (prefs.cook && Number(d.prep_minutes || 40) <= 30) s += 2;
        if (prefs.budget && Number(d.ref_price || 50000) <= 45000) s += 2;
        return { d, s };
      }).sort((a, b) => b.s - a.s);
      return scored.slice(0, 3).map(({ d }) => ({
        id: d.id,
        name: d.name,
        region: d.region,
        ref_price: d.ref_price,
        prep_minutes: d.prep_minutes,
        img_key: d.img_key || null
      }));
    };

    if (pathname === '/api/v1/viral/taste-match' && method === 'POST') {
      const rawAns = Array.isArray(body.answers) ? body.answers : [];
      if (rawAns.length < 5) return util.bad('Cần hoàn thành đủ 5 câu chọn nhanh để xem cá tính ẩm thực');
      const answers = rawAns.slice(0, 5).map(a => (String(a).toUpperCase() === 'B' ? 'B' : 'A'));
      const displayName = util.cleanText(body.display_name || '', 40) || (ctx.authUser ? memberName(ctx.authUser, 1) : 'Thực khách ẩn danh');
      const persona = computeTastePersona(answers);
      const code = `TM-${newCode()}`;
      const dishes = await pickMatchedDishes(persona.prefs || {}, myAllergies(ctx));
      await ms.insert({
        module: M,
        kind: 'taste_match',
        id: code,
        ownerId: userId || null,
        data: {
          code,
          display_name: displayName,
          answers,
          persona,
          allergies: myAllergies(ctx),
          compares_count: 0,
          created_at: new Date().toISOString()
        }
      });
      return {
        status: 201,
        data: {
          code,
          display_name: displayName,
          persona,
          recommended_dishes: dishes,
          share_path: `/spin?match=${code}`
        }
      };
    }

    const tmGet = pathname.match(/^\/api\/v1\/viral\/taste-match\/([^/]+)$/);
    if (tmGet && method === 'GET') {
      const code = decodeURIComponent(tmGet[1]).toUpperCase();
      const rec = await ms.get(code);
      if (!rec || rec.module !== M || rec.kind !== 'taste_match') return util.notFound('Không tìm thấy thẻ hợp gu này');
      return {
        status: 200,
        data: {
          code: rec.code,
          display_name: rec.display_name,
          persona: rec.persona,
          compares_count: rec.compares_count || 0,
          created_at: rec.created_at
        }
      };
    }

    const tmCmp = pathname.match(/^\/api\/v1\/viral\/taste-match\/([^/]+)\/compare$/);
    if (tmCmp && method === 'POST') {
      const code = decodeURIComponent(tmCmp[1]).toUpperCase();
      const rec = await ms.get(code);
      if (!rec || rec.module !== M || rec.kind !== 'taste_match') return util.notFound('Không tìm thấy thẻ hợp gu này');
      const rawAns = Array.isArray(body.answers) ? body.answers : [];
      if (rawAns.length < 5) return util.bad('Cần chọn đủ 5 câu để đo độ hợp khẩu vị');
      const answers = rawAns.slice(0, 5).map(a => (String(a).toUpperCase() === 'B' ? 'B' : 'A'));
      const friendName = util.cleanText(body.display_name || '', 40) || (ctx.authUser ? memberName(ctx.authUser, 2) : 'Bạn của ' + rec.display_name);
      const friendPersona = computeTastePersona(answers);
      const comparison = compareTasteAnswers(rec.answers, answers);
      const combinedAllergies = [...new Set([...(rec.allergies || []), ...myAllergies(ctx)])];
      const mergedPrefs = {
        ...(answers[0] === rec.answers?.[0] ? { soup: answers[0] === 'A' } : {}),
        ...(answers[1] === 'B' || rec.answers?.[1] === 'B' ? { mild: true } : { spicy: true }),
        ...(answers[4] === rec.answers?.[4] ? { region: answers[4] === 'B' ? 'nam' : 'trung' } : {})
      };
      const sharedDishes = await pickMatchedDishes(mergedPrefs, combinedAllergies);
      await ms.update(code, cur => ({ ...cur, compares_count: (Number(cur.compares_count) || 0) + 1 }));
      return {
        status: 200,
        data: {
          code,
          challenger: { display_name: rec.display_name, persona: rec.persona },
          friend: { display_name: friendName, persona: friendPersona },
          comparison,
          shared_dishes: sharedDishes,
          combined_allergies: allergyLabels(combinedAllergies)
        }
      };
    }

    // Mini-game Studio Public Config, Play Logging & Commit Rewards
    if (pathname === '/api/v1/minigames/config' && method === 'GET') {
      const cfg = await getMinigameConfig(ms);
      let todayCommits = 0;
      if (userId) {
        const today = localDate();
        const myPlays = await ms.list(M, 'minigame_play', { ownerId: userId });
        todayCommits = myPlays.filter(p => p.committed && p.local_date === today).length;
      }
      return {
        status: 200,
        data: {
          ...cfg,
          today_rewards_claimed: todayCommits,
          remaining_daily_rewards: Math.max(0, Number(cfg.daily_reward_limit) - todayCommits)
        }
      };
    }

    if (pathname === '/api/v1/minigames/play' && method === 'POST') {
      if (!userId) return util.unauthorized();
      const mode = ['wheel', 'duel', 'blindbox', 'fortune'].includes(body.mode) ? body.mode : 'wheel';
      const dishId = util.cleanText(body.dish_id || '', 60) || null;
      const dishName = util.cleanText(body.dish_name || '', 120) || null;
      const placeId = util.cleanText(body.place_id || '', 60) || null;
      const rec = await ms.insert({
        module: M,
        kind: 'minigame_play',
        ownerId: userId,
        data: {
          mode,
          dish_id: dishId,
          dish_name: dishName,
          place_id: placeId,
          committed: false,
          reward_points: 0,
          voucher_dropped: null,
          local_date: localDate(),
          created_at: new Date().toISOString()
        }
      });
      return { status: 201, data: { play_id: rec.id, mode } };
    }

    if (pathname === '/api/v1/minigames/commit' && method === 'POST') {
      if (!userId) return util.unauthorized();
      const cfg = await getMinigameConfig(ms);
      const mode = ['wheel', 'duel', 'blindbox', 'fortune'].includes(body.mode) ? body.mode : 'wheel';
      const dishId = util.cleanText(body.dish_id || '', 60) || null;
      const dishName = util.cleanText(body.dish_name || '', 120) || 'Món Việt';
      const placeId = util.cleanText(body.place_id || '', 60) || null;
      const playId = util.cleanText(body.play_id || '', 80) || null;
      const today = localDate();

      const myPlays = await ms.list(M, 'minigame_play', { ownerId: userId });
      const rewardedToday = myPlays.filter(p => p.committed && Number(p.reward_points) > 0 && p.local_date === today).length;
      const modePts = Math.max(0, Number(cfg.modes[mode]?.reward_points) || 0);
      const rewardPoints = rewardedToday < Number(cfg.daily_reward_limit) ? modePts : 0;

      // Optional real M13 voucher drop (only when Admin explicitly enabled & linked a real M13 voucher)
      let droppedVoucher = null;
      if (cfg.voucher_drop?.enabled && cfg.voucher_drop.voucher_id && rewardPoints > 0) {
        const allPlays = await ms.list(M, 'minigame_play');
        const dropsToday = allPlays.filter(p => p.voucher_dropped && p.local_date === today).length;
        const rate = Math.max(1, Math.min(100, Number(cfg.voucher_drop.drop_rate_pct) || 15));
        const roll = crypto.randomInt(1, 101);
        if (dropsToday < Number(cfg.voucher_drop.daily_cap || 5) && roll <= rate) {
          const g = await grantM13VoucherToWallet(ms, userId, cfg.voucher_drop.voucher_id, `Quà rơi từ Mini-game (${cfg.modes[mode]?.label || mode})`);
          if (g.ok) droppedVoucher = { id: g.voucher.id, code: g.wallet.code, title: g.voucher.title };
        }
      }

      if (playId) {
        const existingPlay = await ms.get(playId);
        if (existingPlay && existingPlay.owner_id === userId && existingPlay.kind === 'minigame_play') {
          await ms.update(playId, cur => ({
            ...cur,
            dish_id: dishId || cur.dish_id,
            dish_name: dishName || cur.dish_name,
            place_id: placeId || cur.place_id,
            committed: true,
            reward_points: cur.committed ? cur.reward_points : rewardPoints,
            voucher_dropped: cur.voucher_dropped || droppedVoucher?.id || null
          }));
        }
      } else {
        await ms.insert({
          module: M,
          kind: 'minigame_play',
          ownerId: userId,
          data: {
            mode,
            dish_id: dishId,
            dish_name: dishName,
            place_id: placeId,
            committed: true,
            reward_points: rewardPoints,
            voucher_dropped: droppedVoucher?.id || null,
            local_date: today,
            created_at: new Date().toISOString()
          }
        });
      }

      if (rewardPoints > 0) {
        await appendPointsLedger(ms, {
          userId,
          delta: rewardPoints,
          source: 'minigame_commit',
          refId: dishId || mode,
          note: `Chốt món "${dishName}" từ ${cfg.modes[mode]?.label || 'Mini-game'}`
        });
      }

      return {
        status: 200,
        data: {
          committed: true,
          reward_points: rewardPoints,
          daily_cap_reached: rewardPoints === 0 && modePts > 0,
          remaining_daily_rewards: Math.max(0, Number(cfg.daily_reward_limit) - rewardedToday - (rewardPoints > 0 ? 1 : 0)),
          dropped_voucher: droppedVoucher,
          message: droppedVoucher
            ? `🎉 Chốt món thành công (+${rewardPoints}đ) và trúng Voucher "${droppedVoucher.title}" vào Ví M13!`
            : rewardPoints > 0
              ? `🎉 Đã chốt món "${dishName}" (+${rewardPoints} điểm cộng đồng)!`
              : `Đã chốt món "${dishName}" (bạn đã nhận đủ thưởng Mini-game hôm nay).`
        }
      };
    }

    const rv = pathname.match(/^\/api\/v1\/places\/([^/]+)\/reviews$/);
    if (rv && method === 'GET') {
      const place = await ctx.repo.getPlace(rv[1]);
      if (!place || !publicPlace(place)) return util.notFound('Không tìm thấy quán');
      return { status: 200, data: { place_id: place.id, place_name: place.name, img_key: place.img_key || null, max_distance_m: MAX_REVIEW_DISTANCE_M, ...(await reviewStats(ms, place.id, userId)) } };
    }
    if (rv && method === 'POST') return submitReview(ctx, rv[1]);
    if (pathname === '/api/v1/reviews/gps' && method === 'POST') return submitReview(ctx, ctx.util.cleanText(body.place_id, 32));
    if (pathname === '/api/v1/reviews/mine' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const items = (await ms.list(M, 'review', { ownerId: userId })).reverse().map(r => pubReview(r, userId));
      return { status: 200, data: { total: items.length, items } };
    }
    const del = pathname.match(/^\/api\/v1\/reviews\/([^/]+)$/);
    if (del && method === 'PATCH') {
      if (!userId) return util.unauthorized();
      const r = await ms.get(decodeURIComponent(del[1]));
      if (!r || r.module !== M || r.kind !== 'review') return util.notFound('Không tìm thấy đánh giá');
      if (r.owner_id !== userId) return util.forbidden('Chỉ sửa được đánh giá của bạn');
      const patch = {};
      if (body.rating !== undefined) {
        const rating = Number(body.rating);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) return util.bad('rating phải là số nguyên 1–5');
        patch.rating = rating;
      }
      if (body.text !== undefined) {
        const text = util.cleanText(body.text, 500);
        if (text.length < 3) return util.bad('Nội dung đánh giá ít nhất 3 ký tự');
        patch.text = text;
      }
      if (body.dish_id !== undefined) {
        const dishId = util.cleanText(body.dish_id, 32) || null;
        if (dishId) {
          const place = await ctx.repo.getPlace(r.place_id);
          if (place && !(place.menu || []).some(m => m.dish_id === dishId)) return util.bad('Món không có trong thực đơn của quán');
        }
        patch.dish_id = dishId;
      }
      const next = await ms.update(r.id, cur => ({ ...cur, ...patch, updated_at: new Date().toISOString() }));
      await syncPlaceRating(ctx.repo, ms, r.place_id);
      return { status: 200, data: pubReview(next, userId) };
    }
    if (del && method === 'DELETE') {
      if (!userId) return util.unauthorized();
      const r = await ms.get(decodeURIComponent(del[1]));
      if (!r || r.module !== M || r.kind !== 'review') return util.notFound('Không tìm thấy đánh giá');
      if (r.owner_id !== userId) return util.forbidden('Chỉ xoá được đánh giá của bạn');
      await ms.remove(r.id);
      await syncPlaceRating(ctx.repo, ms, r.place_id);
      return { status: 200, data: { deleted: true, id: r.id } };
    }

    // Consumer Place Contribution -> enters M9 ai_proposal queue (pending_review only, Rule 5)
    if (pathname === '/api/v1/community/place-suggestions' && method === 'POST') {
      if (!userId) return util.unauthorized();
      const gCfg = await getGamifConfig(ms);
      const today = localDate();
      const myTodayProps = (await ms.list('M9', 'ai_proposal', { ownerId: userId }))
        .filter(p => p.source === 'community_user' && localDate(Date.parse(p.created_at || Date.now())) === today).length;
      if (myTodayProps >= Number(gCfg.daily_caps.contribution_submit_per_day || 5)) {
        return { status: 429, data: { error: `Bạn đã gửi đủ ${gCfg.daily_caps.contribution_submit_per_day} đóng góp trong hôm nay. Vui lòng quay lại vào ngày mai nhé!` } };
      }
      const name = util.cleanText(body.name, 120);
      const address = util.cleanText(body.address, 240);
      if (name.length < 2) return util.bad('Tên quán cần từ 2 đến 120 ký tự');
      if (address.length < 5) return util.bad('Vui lòng ghi rõ địa chỉ quán (tối thiểu 5 ký tự)');
      const phone = util.cleanText(body.phone, 24) || null;
      const signatureDishes = util.cleanText(body.signature_dishes, 200) || null;
      const priceRange = util.cleanText(body.price_range, 60) || null;
      const hoursNote = util.cleanText(body.hours, 80) || null;
      const mapsUrl = util.cleanText(body.maps_url, 400) || null;
      const note = util.cleanText(body.note, 400) || null;

      // Real coordinates only: from explicit lat/lng or Google Maps URL — NEVER silently fabricate default coords
      const fromMaps = parseGoogleMapsCoords(mapsUrl || address);
      const hasRawCoords = body.lat !== undefined && body.lat !== null && body.lat !== '' && body.lng !== undefined && body.lng !== null && body.lng !== '';
      const rawLat = hasRawCoords ? Number(body.lat) : (fromMaps ? fromMaps.lat : NaN);
      const rawLng = hasRawCoords ? Number(body.lng) : (fromMaps ? fromMaps.lng : NaN);
      const hasRealCoords = Number.isFinite(rawLat) && Number.isFinite(rawLng) && Math.abs(rawLat) <= 90 && Math.abs(rawLng) <= 180;

      const contributor = memberName(ctx.authUser, 1);
      const [existingPlaces, existingDishes] = await Promise.all([ctx.repo.listPlaces(), ctx.repo.listDishes()]);

      // Fuzzy unaccented duplicate detection across name + address
      const foldName = removeVietnameseTones(name);
      const foldAddr = removeVietnameseTones(address);
      let bestDup = null;
      for (const p of existingPlaces) {
        const pName = removeVietnameseTones(p.name || '');
        const pAddr = removeVietnameseTones(p.address || '');
        const nameSim = computeStringSimilarity(foldName, pName);
        const addrSim = foldAddr && pAddr ? computeStringSimilarity(foldAddr, pAddr) : 0;
        const sim = Math.max(nameSim, (nameSim * 0.65 + addrSim * 0.35));
        if (sim >= 0.72 && (!bestDup || sim > bestDup.similarity)) {
          bestDup = { id: p.id, name: p.name, similarity: Number(sim.toFixed(2)) };
        }
      }

      // Match real catalog dishes by explicit dish_ids or fuzzy unaccented name — NEVER corrupt DISH-101 with arbitrary text
      const matchedMenu = [];
      const unmatchedDishes = [];
      const seenDishIds = new Set();
      if (Array.isArray(body.dish_ids)) {
        for (const rawId of body.dish_ids.slice(0, 8)) {
          const d = existingDishes.find(x => x.id === String(rawId).trim());
          if (d && !seenDishIds.has(d.id)) {
            seenDishIds.add(d.id);
            matchedMenu.push({ dish_id: d.id, name: d.name, price: Number(d.ref_price) || 45000, available: true });
          }
        }
      }
      if (signatureDishes) {
        const parts = signatureDishes.split(/[,;\n/|]+/).map(s => s.trim()).filter(Boolean).slice(0, 8);
        const priceNum = (() => {
          const m = String(priceRange || '').match(/(\d{2,3})\s*k/i);
          return m ? Number(m[1]) * 1000 : null;
        })();
        for (const part of parts) {
          const folded = removeVietnameseTones(part);
          let bestDish = null;
          let bestScore = 0;
          for (const d of existingDishes) {
            if (d.category === 'drink' || String(d.id || '').startsWith('MCP-B')) continue;
            const dFold = removeVietnameseTones(d.name || '');
            const score = dFold.includes(folded) || folded.includes(dFold) ? Math.max(0.85, computeStringSimilarity(folded, dFold)) : computeStringSimilarity(folded, dFold);
            if (score > bestScore) { bestScore = score; bestDish = d; }
          }
          if (bestDish && bestScore >= 0.65 && !seenDishIds.has(bestDish.id)) {
            seenDishIds.add(bestDish.id);
            matchedMenu.push({ dish_id: bestDish.id, name: bestDish.name, price: priceNum || Number(bestDish.ref_price) || 45000, available: true });
          } else if (part.length >= 2) {
            unmatchedDishes.push(part);
          }
        }
      }

      const propId = `PROP-USR-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const placePayload = {
        name,
        address,
        lat: hasRealCoords ? rawLat : null,
        lng: hasRealCoords ? rawLng : null,
        missing_coordinates: !hasRealCoords,
        phone: phone || undefined,
        maps_url: mapsUrl || undefined,
        menu: matchedMenu,
        suggested_dishes: unmatchedDishes,
        hours_raw: hoursNote || undefined,
        source_author: contributor,
        source_license: 'Community user contribution',
        evidence: [signatureDishes && `Món gợi ý: ${signatureDishes}`, priceRange && `Giá: ${priceRange}`, hoursNote && `Giờ: ${hoursNote}`, mapsUrl && `Maps: ${mapsUrl}`, note].filter(Boolean).join(' | ') || 'Đề xuất trực tiếp từ người dùng ứng dụng'
      };
      const rec = await ms.insert({
        module: 'M9',
        kind: 'ai_proposal',
        id: propId,
        ownerId: userId,
        data: {
          entity_type: 'place',
          status: 'pending_review',
          source: 'community_user',
          source_agent: `Đóng góp cộng đồng (${contributor})`,
          submitted_by: userId,
          submitted_by_name: contributor,
          prompt: [signatureDishes && `Món đặc trưng: ${signatureDishes}`, priceRange && `Mức giá: ${priceRange}`, hoursNote && `Giờ mở cửa: ${hoursNote}`, note].filter(Boolean).join(' · ') || 'Người dùng đề xuất quán mới',
          duplicate_warning: bestDup,
          source_citations: mapsUrl ? [{ title: `Google Maps · ${name}`, url: mapsUrl, type: 'community_maps_link', fetched_at: new Date().toISOString() }] : [],
          allergen_warnings: [],
          payload: placePayload,
          draft: placePayload
        }
      });
      return {
        status: 201,
        data: {
          id: rec.id,
          status: rec.status,
          name,
          address,
          missing_coordinates: !hasRealCoords,
          matched_menu_count: matchedMenu.length,
          suggested_dishes: unmatchedDishes,
          duplicate_warning: rec.duplicate_warning || null,
          message: 'Đã gửi đề xuất quán mới vào hàng đợi Admin kiểm duyệt! Quán sẽ hiển thị công khai sau khi xác minh.'
        }
      };
    }

    if (pathname === '/api/v1/community/place-suggestions/mine' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const rows = (await ms.list('M9', 'ai_proposal', { ownerId: userId }))
        .filter(r => r.source === 'community_user' && r.entity_type === 'place')
        .reverse()
        .slice(0, 30)
        .map(r => ({
          id: r.id,
          name: r.payload?.name || r.draft?.name || 'Quán đề xuất',
          address: r.payload?.address || r.draft?.address || '',
          status: r.status || 'pending_review',
          note: r.prompt || '',
          review_reason: r.reject_reason || r.review_reason || null,
          created_at: r.created_at
        }));
      return { status: 200, data: { total: rows.length, items: rows } };
    }
    return null;
  }
};
