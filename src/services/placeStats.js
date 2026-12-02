// =============================================================================
// Per-place counters for the merchant portal (M6 "Thống kê quán"): real events only.
//   views        GET /api/v1/places/:id answered 200 (place detail opened in the app)
//   impressions  the place was the nearest_place of a dish shown by a suggestion surface
//                (Hôm nay, vòng quay/trò chơi, Măm chat) — counted once per response
//   saves        POST /suggestions/feedback "liked" (❤ Lưu) with this place_id
// Bookings are not counted here: they are read from the M13 booking records themselves.
// One module_records row per place per local day (module 'M6', kind 'place_stat',
// id M6-PS-<place>-<yyyy-mm-dd>), row-locked increments on Postgres. Never seeded, never demo.
// Recording never fails a request: errors are swallowed (a lost count is better than a 500).
// =============================================================================
import { moduleStore } from '../modules/moduleStore.js';

const VN = 7 * 3600000;
export const statDay = (t = Date.now()) => new Date(new Date(t).getTime() + VN).toISOString().slice(0, 10);
export const statId = (placeId, day) => `M6-PS-${placeId}-${day}`;
export const METRICS = ['views', 'impressions', 'saves'];
const SUGGEST_PATHS = new Set(['/api/v1/suggestions/today', '/api/v1/suggestions/spin', '/api/v1/suggestions/game',
  '/api/v1/suggestions/fortune', '/api/v1/suggestions/blind-box', '/api/v1/chat']);
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Place ids a response showed as the nearest place of a suggested dish (depth-limited walk). */
export function shownPlaceIds(data, depth = 0, out = new Set()) {
  if (!data || typeof data !== 'object' || depth > 6) return out;
  if (Array.isArray(data)) { for (const x of data.slice(0, 50)) shownPlaceIds(x, depth + 1, out); return out; }
  const np = data.nearest_place;
  if (np && typeof np === 'object' && typeof np.place_id === 'string' && ID_RE.test(np.place_id)) out.add(np.place_id);
  for (const [k, v] of Object.entries(data)) if (k !== 'nearest_place' && v && typeof v === 'object') shownPlaceIds(v, depth + 1, out);
  return out;
}

/** Which counters a finished API call adds: [{ place_id, metric }]. Pure, for tests. */
export function eventsFor(method, pathname, body, res) {
  if (!res || res.status !== 200 || !res.data) return [];
  if (method === 'GET') {
    const m = pathname.match(/^\/api\/v1\/places\/([^/]+)$/);
    if (m && ID_RE.test(m[1]) && res.data.id === m[1]) return [{ place_id: m[1], metric: 'views' }];
  }
  if (SUGGEST_PATHS.has(pathname) && (method === 'GET' || pathname === '/api/v1/chat'))
    return [...shownPlaceIds(res.data)].map(place_id => ({ place_id, metric: 'impressions' }));
  if (method === 'POST' && pathname === '/api/v1/suggestions/feedback') {
    const rec = res.data.recorded;
    if (rec && rec.action === 'liked' && typeof rec.place_id === 'string' && ID_RE.test(rec.place_id)) return [{ place_id: rec.place_id, metric: 'saves' }];
  }
  return [];
}

export async function bumpPlaceStat(repo, placeId, metric, n = 1, now = Date.now()) {
  if (!METRICS.includes(metric)) return;
  const ms = moduleStore(repo);
  const day = statDay(now), id = statId(placeId, day);
  try { await ms.insert({ module: 'M6', kind: 'place_stat', id, data: { place_id: placeId, date: day, views: 0, impressions: 0, saves: 0 } }); }
  catch (e) { if (e.status !== 409) throw e; }
  await ms.update(id, cur => ({ ...cur, [metric]: (Number(cur[metric]) || 0) + n }));
}

/** Called once per API response (router). */
export async function recordPlaceEvents(repo, method, pathname, body, res) {
  let events;
  try { events = eventsFor(method, pathname, body, res); } catch { return; }
  for (const e of events) {
    try { await bumpPlaceStat(repo, e.place_id, e.metric); } catch { /* never fail the request */ }
  }
}

/** Daily rows for one place over the last `days` local days (oldest first), zeros where nothing happened. */
export async function placeStatSeries(ms, placeId, days, now = Date.now()) {
  const keys = Array.from({ length: days }, (_, i) => statDay(now - (days - 1 - i) * 86400000));
  // One keyed read per day (≤30): never scans every place's rows.
  const rows = await Promise.all(keys.map(k => ms.get(statId(placeId, k))));
  const by = new Map(rows.filter(r => r && r.place_id === placeId).map(r => [r.date, r]));
  return keys.map(date => ({ date, views: Number(by.get(date)?.views) || 0, impressions: Number(by.get(date)?.impressions) || 0, saves: Number(by.get(date)?.saves) || 0 }));
}
