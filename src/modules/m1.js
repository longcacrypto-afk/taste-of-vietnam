// =============================================================================
// M1 Hồ sơ (profile) — the parts of the profile screens the core router does not answer.
//   GET    /api/v1/me/stats   personal numbers from the real eating history (no invented values)
//   GET    /api/v1/me/avatar  the user's picture: a preset mascot or an uploaded image
//   PUT    /api/v1/me/avatar  { preset: 'mam'|'miu'|'la'|'bep' } or { image: 'data:image/…;base64,…' }
//   DELETE /api/v1/me/avatar
// Core profile read/write, export and account deletion stay in src/api/router.js.
// The uploaded picture is a module record (kind 'avatar'): exported with /me/export and
// deleted with the account (personalKinds). Profile JSON only keeps { kind, id | v }.
// =============================================================================
import { loadEatingSources, buildEatingHistory } from '../services/eatingHistory.js';
import { AVATAR_PRESETS } from '../services/profileService.js';
import { placeWithStatus, placeDistance } from '../services/placeQuery.js';

export const AVATAR_MAX_BYTES = 200 * 1024; // decoded image; the UI resizes to 256 px before upload
const MIME = { jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46] };
const safeId = userId => String(userId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
const avatarId = userId => `M1-AVA-${safeId(userId)}`;
const savedPlaceId = (userId, placeId) => `M1-SP-${safeId(userId)}-${safeId(placeId)}`;
const memoryId = userId => `M3-MEM-${safeId(userId)}`; // same id as src/modules/m3.js
const DAY = 86400000;

/** Decode and check a data URL picture. Returns { mime, b64, bytes } or { error, status }. */
export function parseAvatarImage(dataUrl) {
  if (typeof dataUrl !== 'string') return { error: 'Ảnh không hợp lệ', status: 400 };
  const m = dataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) return { error: 'Chỉ nhận ảnh JPG, PNG hoặc WebP', status: 400 };
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length) return { error: 'Ảnh không hợp lệ', status: 400 };
  if (buf.length > AVATAR_MAX_BYTES) return { error: `Ảnh quá lớn (tối đa ${Math.round(AVATAR_MAX_BYTES / 1024)} KB)`, status: 413 };
  const magic = MIME[m[1]];
  if (!magic.every((b, i) => buf[i] === b) || (m[1] === 'webp' && buf.subarray(8, 12).toString('ascii') !== 'WEBP'))
    return { error: 'Nội dung không phải ảnh ' + m[1].toUpperCase(), status: 400 };
  return { mime: 'image/' + m[1], b64: m[2], bytes: buf.length };
}

/**
 * Personal numbers from the eating timeline (src/services/eatingHistory.js). Meals = "Đã ăn" /
 * cooked entries after the user's history cut-off. Spend sums only meals with a known price
 * (always an estimate: price at the time × people). Nothing recorded → zeros and empty lists.
 */
const vnDay = t => new Date(t + 7 * 3600000).toISOString().slice(0, 10);

/**
 * Hồ sơ đợt 3 — chuỗi ngày & món mới thử, only from logged meals ("Đã ăn" / tự nấu).
 * streak_days: consecutive days (Asia/Ho_Chi_Minh) ending today, or yesterday when today has
 * nothing yet (the chain is still alive). new_dishes_30d: dishes first logged in the last 30 days.
 */
export function buildStreak(meals, now = Date.now()) {
  const days = new Set(meals.map(e => vnDay(Date.parse(e.at))).filter(Boolean));
  let streak = 0;
  let d = days.has(vnDay(now)) ? now : days.has(vnDay(now - DAY)) ? now - DAY : null;
  while (d !== null && days.has(vnDay(d))) { streak++; d -= DAY; }
  const sorted = [...days].sort();
  let best = 0, run = 0, prev = null;
  for (const day of sorted) {
    run = prev && Date.parse(day) - Date.parse(prev) === DAY ? run + 1 : 1;
    best = Math.max(best, run); prev = day;
  }
  const first = new Map();
  for (const e of meals) {
    const key = e.dish_id || e.dish_name; if (!key) continue;
    const t = Date.parse(e.at);
    if (!first.has(key) || t < first.get(key)) first.set(key, t);
  }
  return { streak_days: streak, best_streak_days: best, logged_today: days.has(vnDay(now)), active_days: days.size,
    new_dishes_30d: [...first.values()].filter(t => now - t <= 30 * DAY).length };
}

/** Today's energy from logged meals whose dish has a recorded kcal value (no guessing). */
export function kcalToday(meals, dishes = [], goal = null, now = Date.now()) {
  const kcal = new Map(dishes.filter(d => Number(d.calories) > 0).map(d => [d.id, Number(d.calories)]));
  const today = meals.filter(e => vnDay(Date.parse(e.at)) === vnDay(now));
  const known = today.filter(e => kcal.has(e.dish_id));
  return { goal: Number.isInteger(goal) ? goal : null, meals_today: today.length, meals_with_kcal: known.length,
    kcal: known.reduce((a, e) => a + kcal.get(e.dish_id), 0),
    note: 'Chỉ cộng món đã ghi “Đã ăn”/tự nấu hôm nay có số kcal trong dữ liệu món (1 phần). Ước tính, không phải tư vấn y khoa.' };
}

export function buildStats(events, { savedCount = 0, now = Date.now() } = {}) {
  const meals = events.filter(e => e.type === 'eaten' || e.type === 'cooked');
  const priced = meals.filter(e => Number.isFinite(e.spend_vnd) && e.spend_vnd >= 0);
  const recent = meals.filter(e => now - Date.parse(e.at) <= 30 * DAY);
  const byDish = new Map();
  for (const e of meals) {
    const key = e.dish_id || e.dish_name;
    if (!key) continue;
    const cur = byDish.get(key) || { dish_id: e.dish_id || null, name: e.dish_name || null, count: 0, last_at: e.at };
    cur.count++;
    if (!cur.name && e.dish_name) cur.name = e.dish_name;
    if (String(e.at) > String(cur.last_at)) cur.last_at = e.at;
    byDish.set(key, cur);
  }
  const top = [...byDish.values()].filter(d => d.name)
    .sort((a, b) => b.count - a.count || String(b.last_at).localeCompare(String(a.last_at))).slice(0, 3);
  return {
    meals_total: meals.length,
    eaten_out: meals.filter(e => e.type === 'eaten').length,
    cooked: meals.filter(e => e.type === 'cooked').length,
    meals_30d: recent.length,
    distinct_dishes: byDish.size,
    spend_estimate_vnd: priced.length ? priced.reduce((a, e) => a + e.spend_vnd, 0) : null,
    spend_meals: priced.length,
    spend_30d_estimate_vnd: recent.some(e => Number.isFinite(e.spend_vnd)) ? recent.filter(e => Number.isFinite(e.spend_vnd)).reduce((a, e) => a + e.spend_vnd, 0) : null,
    top_dishes: top,
    saved_count: savedCount,
    first_meal_at: meals.length ? meals[meals.length - 1].at : null,
    last_meal_at: meals.length ? meals[0].at : null,
    empty: meals.length === 0,
    ...buildStreak(meals, now)
  };
}

async function avatarView(ms, userId, profile) {
  const a = profile?.avatar;
  if (a?.kind === 'preset' && AVATAR_PRESETS.includes(a.id)) return { kind: 'preset', id: a.id };
  if (a?.kind === 'upload') {
    const rec = await ms.get(avatarId(userId));
    if (rec?.b64) return { kind: 'upload', data_url: `data:${rec.mime};base64,${rec.b64}`, bytes: rec.bytes, updated_at: rec.uploaded_at || rec.updated_at };
  }
  return { kind: null };
}

export default {
  id: 'M1',
  personalKinds: ['avatar', 'session', 'deletion', 'saved_place'],
  async route(ctx) {
    const { pathname, method, ms, repo, userId, util, searchParams } = ctx;

    // Saved / Favorite Restaurants (M1-SP-*) — auto-exported & deleted via personalKinds
    if (pathname === '/api/v1/me/saved-places' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const [savedRows, allPlaces] = await Promise.all([
        ms.list('M1', 'saved_place', { ownerId: userId }),
        repo.listPlaces()
      ]);
      const byId = new Map((allPlaces || []).map(p => [p.id, p]));
      const lat = searchParams?.has('lat') ? Number(searchParams.get('lat')) : Number(ctx.profile?.lat);
      const lng = searchParams?.has('lng') ? Number(searchParams.get('lng')) : Number(ctx.profile?.lng);
      const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
      const now = new Date();
      const sorted = [...savedRows].sort((a, b) => String(b.saved_at || '').localeCompare(String(a.saved_at || '')));
      const items = [];
      const place_ids = [];
      for (const row of sorted) {
        const raw = byId.get(row.place_id);
        if (!raw || raw.cms?.status === 'archived') continue;
        const proj = typeof repo._projectPlace === 'function' ? repo._projectPlace(raw) : raw;
        const withSt = placeWithStatus(proj, now);
        place_ids.push(raw.id);
        items.push({
          ...withSt,
          distance_m: hasCoords ? placeDistance(proj, lat, lng) : null,
          saved_at: row.saved_at || row.created_at || null
        });
      }
      return { status: 200, data: { items, place_ids, total: items.length } };
    }

    if (pathname === '/api/v1/me/saved-places' && method === 'POST') {
      if (!userId) return util.unauthorized();
      const placeId = util.cleanText(ctx.body?.place_id, 80);
      if (!placeId) return util.bad('place_id là bắt buộc');
      const place = await repo.getPlace(placeId);
      if (!place || place.cms?.status === 'archived') return util.notFound('Không tìm thấy quán ăn này');
      const recId = savedPlaceId(userId, placeId);
      const existing = await ms.get(recId);
      if (existing) {
        return { status: 200, data: { saved: true, already_saved: true, place_id: placeId, saved_at: existing.saved_at } };
      }
      const saved_at = new Date().toISOString();
      try {
        await ms.insert({ module: 'M1', kind: 'saved_place', id: recId, ownerId: userId, data: { place_id: placeId, saved_at } });
      } catch (e) {
        if (e.status !== 409) throw e;
      }
      return { status: 201, data: { saved: true, already_saved: false, place_id: placeId, saved_at } };
    }

    const delSavedPlace = pathname.match(/^\/api\/v1\/me\/saved-places\/([^/]+)$/);
    if (delSavedPlace && method === 'DELETE') {
      if (!userId) return util.unauthorized();
      const placeId = decodeURIComponent(delSavedPlace[1]);
      const recId = savedPlaceId(userId, placeId);
      const existing = await ms.get(recId);
      if (existing) await ms.remove(recId);
      return { status: 200, data: { deleted: true, place_id: placeId } };
    }

    if (pathname === '/api/v1/me/stats' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const mem = await ms.get(memoryId(userId)).catch(() => null);
      const since = mem?.history_cleared_at || null;
      const [src, dishes, places, collections] = await Promise.all([
        loadEatingSources(repo, ms, userId), repo.listDishes(), repo.listPlaces(),
        Promise.resolve(repo.listCollections(userId)).catch(() => [])
      ]);
      const events = buildEatingHistory({ ...src, dishes, places, since });
      const known = new Set(dishes.map(d => d.id));
      const saved = new Set((collections || []).flatMap(c => c.dish_ids || []).filter(id => known.has(id)));
      const meals = events.filter(e => e.type === 'eaten' || e.type === 'cooked');
      return { status: 200, data: { ...buildStats(events, { savedCount: saved.size }), history_cleared_at: since,
        kcal_today: kcalToday(meals, dishes, ctx.profile?.kcal_goal ?? null),
        spend_note: 'Chi tiêu ước tính từ giá món lúc chọn × số người; bữa không rõ giá không được cộng.' } };
    }

    if (pathname !== '/api/v1/me/avatar') return null;
    if (!userId) return util.unauthorized();
    const profile = ctx.profile || {};
    if (method === 'GET') return { status: 200, data: await avatarView(ms, userId, profile) };
    if (method === 'DELETE') {
      if (await ms.get(avatarId(userId))) await ms.remove(avatarId(userId));
      const { avatar: _old, ...rest } = profile;
      await repo.saveProfile(userId, rest);
      return { status: 200, data: { avatar: { kind: null }, profile: rest } };
    }
    if (method !== 'PUT' && method !== 'POST') return null;
    const body = ctx.body || {};
    let next;
    if (typeof body.preset === 'string') {
      if (!AVATAR_PRESETS.includes(body.preset)) return util.bad('Ảnh đại diện có sẵn không hợp lệ');
      if (await ms.get(avatarId(userId))) await ms.remove(avatarId(userId));
      next = { kind: 'preset', id: body.preset };
    } else if (body.image !== undefined) {
      const img = parseAvatarImage(body.image);
      if (img.error) return { status: img.status, data: { error: img.error, max_bytes: AVATAR_MAX_BYTES } };
      const data = { mime: img.mime, b64: img.b64, bytes: img.bytes, uploaded_at: new Date().toISOString() };
      if (await ms.get(avatarId(userId))) await ms.update(avatarId(userId), () => data);
      else {
        try { await ms.insert({ module: 'M1', kind: 'avatar', id: avatarId(userId), ownerId: userId, data }); }
        catch (e) { if (e.status === 409) await ms.update(avatarId(userId), () => data); else throw e; }
      }
      next = { kind: 'upload', v: Date.parse(data.uploaded_at) };
    } else return util.bad('Cần preset hoặc image');
    const saved = { ...profile, avatar: next };
    await repo.saveProfile(userId, saved);
    return { status: 200, data: { avatar: await avatarView(ms, userId, saved), profile: saved } };
  }
};
