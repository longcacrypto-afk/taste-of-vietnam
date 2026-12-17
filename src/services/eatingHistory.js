// =============================================================================
// EATING HISTORY · FOOD MAP · HABIT INSIGHTS (per user, computed — not duplicated)
//
// Sources (read where they already live; nothing is copied):
//   suggestion_history (core feedback "đã ăn / thích / bỏ qua", + "đã ăn" from an order
//     loopback: id "hist-<orderId>") ─ the meal log
//   order_redirects (M5: GrabFood/ShopeeFood/Maps redirects = "đã chọn")
//   module_records M13 'booking' (đặt bàn: place, date, time, party_size)
//   module_records M2 'cook_log' (cooking mode "đã nấu": servings, est cost, history_id)
//     ← hook written by the recipes branch; when it is absent the list is simply empty
//   module_records M3 'meal_note' (party size / spend Măm knew when the user tapped
//     "đã ăn" on a chat option: { dish_id, at, party_size, spend_vnd })
// "Clear" in Măm's memory sets a cut-off (M3 memory.history_cleared_at): Măm stops using
// older entries; the raw rows stay in their own screens until the account is deleted.
// =============================================================================
const DAY = 86400000;
const TZ_OFFSET = 7 * 3600000; // Asia/Ho_Chi_Minh, no DST
const vnDate = t => new Date(t + TZ_OFFSET).toISOString().slice(0, 10);
const vnMinutes = t => { const d = new Date(t + TZ_OFFSET); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
export const SLOT_LABEL = { breakfast: 'Bữa sáng', lunch: 'Bữa trưa', afternoon: 'Bữa xế', dinner: 'Bữa tối', late: 'Ăn khuya' };
export const REGION_LABEL = { bac: 'miền Bắc', trung: 'miền Trung', nam: 'miền Nam' };
export function slotOf(minutes) {
  if (minutes >= 300 && minutes < 630) return 'breakfast';
  if (minutes >= 630 && minutes < 840) return 'lunch';
  if (minutes >= 840 && minutes < 1020) return 'afternoon';
  if (minutes >= 1020 && minutes < 1320) return 'dinner';
  return 'late';
}
const median = a => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const dist = (a, b) => {
  if (![a?.lat, a?.lng, b?.lat, b?.lng].every(v => Number.isFinite(Number(v)))) return null;
  const R = 6371000, rad = x => (Number(x) * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
};

/**
 * One timeline (newest first) from the existing sources.
 * Meal = "eaten" history entry. Choice = liked/skipped/order redirect/booking.
 */
export function buildEatingHistory({ history = [], orders = [], bookings = [], cookLogs = [], mealNotes = [], dishes = [], places = [], since = null } = {}) {
  const dish = new Map(dishes.map(d => [d.id, d]));
  const place = new Map(places.map(p => [p.id, p]));
  const cookByHist = new Map(cookLogs.filter(c => c.history_id).map(c => [c.history_id, c]));
  const orderById = new Map(orders.map(o => [o.id, o]));
  const after = x => !since || String(x) > since; // entries at the cut-off instant are cleared too
  const events = [];
  for (const h of history) {
    if (!h?.created_at || !after(h.created_at)) continue;
    const at = Date.parse(h.created_at);
    if (!Number.isFinite(at)) continue;
    const d = dish.get(h.dish_id);
    if (h.action !== 'eaten') {
      events.push({ type: h.action === 'liked' ? 'liked' : 'skipped', at: h.created_at, dish_id: h.dish_id, dish_name: h.dish_name, place_id: h.place_id || null, place_name: h.place_name || null, source: 'feedback' });
      continue;
    }
    const cook = cookByHist.get(h.id);
    const order = String(h.id).startsWith('hist-') ? orderById.get(String(h.id).slice(5)) : null;
    const note = mealNotes.find(n => n.dish_id === h.dish_id && Math.abs(Date.parse(n.at) - at) <= 10 * 60000);
    const party = cook ? Number(cook.servings) || null : (Number(note?.party_size) || null);
    const unit = Number.isFinite(Number(h.price_vnd)) ? Number(h.price_vnd) : null;
    let spend = null, spendEstimate = true;
    if (cook && Number.isFinite(Number(cook.est_cost_vnd))) { spend = Number(cook.est_cost_vnd); spendEstimate = cook.cost_is_estimate !== false; }
    else if (Number.isFinite(Number(note?.spend_vnd))) { spend = Number(note.spend_vnd); }
    else if (unit !== null) spend = unit * (party || 1);
    events.push({
      type: cook ? 'cooked' : 'eaten', at: h.created_at, dish_id: h.dish_id, dish_name: h.dish_name,
      place_id: h.place_id || null, place_name: h.place_name || null,
      mode: cook ? 'cook' : h.place_id || order ? 'eat_out' : 'unknown',
      party_size: party, spend_vnd: spend, spend_is_estimate: spendEstimate,
      calories: Number.isFinite(Number(d?.calories)) ? Number(d.calories) : null,
      region: d?.region || null, is_soup: typeof d?.is_soup === 'boolean' ? d.is_soup : null, category: d?.category || null,
      source: cook ? 'cook_log' : order ? 'order' : 'feedback'
    });
  }
  for (const o of orders) {
    if (!o?.created_at || !after(o.created_at)) continue;
    events.push({ type: 'ordered', at: o.created_at, dish_id: o.dish_id || null, dish_name: o.dish_name || null, place_id: o.place_id || null,
      place_name: o.place_name || place.get(o.place_id)?.name || null, partner: o.partner || null, confirmed_eaten: !!o.loopback_confirmed_eaten, source: 'order' });
  }
  for (const b of bookings) {
    if (!b?.created_at || !after(b.created_at)) continue;
    events.push({ type: 'booked', at: b.created_at, place_id: b.place_id || null, place_name: b.place_name || null, party_size: Number(b.party_size) || null,
      booking_date: b.date || null, booking_time: b.time || null, status: b.status || null, source: 'booking' });
  }
  return events.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** Places the user ate at / ordered from / booked / said they like, with counts. */
export function buildFoodMap(events, { places = [], likedPlaceIds = [], origin = null, now = Date.now() } = {}) {
  const byId = new Map(places.map(p => [p.id, p]));
  const map = new Map();
  const row = id => {
    if (!map.has(id)) {
      const p = byId.get(id);
      map.set(id, { place_id: id, name: p?.name || null, lat: p?.lat ?? null, lng: p?.lng ?? null, img_key: p?.img_key || null,
        visits: 0, orders: 0, bookings: 0, liked: false, last_at: null, distance_m: p ? dist(origin, p) : null });
    }
    return map.get(id);
  };
  for (const e of events) {
    if (!e.place_id) continue;
    const r = row(e.place_id);
    if (!r.name && e.place_name) r.name = e.place_name;
    if (e.type === 'eaten') r.visits++;
    else if (e.type === 'ordered') r.orders++;
    else if (e.type === 'booked' && e.status !== 'cancelled') {
      r.bookings++;
      // A kept booking whose time has passed counts as a visit.
      const t = e.booking_date && e.booking_time ? Date.parse(`${e.booking_date}T${e.booking_time}:00+07:00`) : NaN;
      if (Number.isFinite(t) && t < now) r.visits++;
    } else if (e.type === 'liked') r.liked = true;
    else continue;
    if (!r.last_at || e.at > r.last_at) r.last_at = e.at;
  }
  for (const id of likedPlaceIds) row(id).liked = true;
  return [...map.values()].filter(r => r.name)
    .sort((a, b) => (b.visits + b.orders + b.bookings) - (a.visits + a.orders + a.bookings) || String(b.last_at).localeCompare(String(a.last_at)));
}

/** Habit insights from the meal events. Only facts with enough data are stated. */
export function buildInsights(events, { now = Date.now() } = {}) {
  const meals = events.filter(e => e.type === 'eaten' || e.type === 'cooked');
  const out = { meals_total: meals.length, meals_30d: 0, meal_times: [], regions: [], dish_types: [], avg_spend_vnd: null,
    avg_spend_is_estimate: true, eat_out: 0, cook: 0, unknown_mode: 0, eat_out_ratio: null, variety_score: null, streak_days: 0, lines: [] };
  if (!meals.length) return out;
  const recent = meals.filter(e => now - Date.parse(e.at) <= 30 * DAY);
  out.meals_30d = recent.length;
  const slots = {};
  for (const e of meals) { const m = vnMinutes(Date.parse(e.at)); (slots[slotOf(m)] ||= []).push(m); }
  out.meal_times = Object.entries(slots).map(([slot, ms]) => ({ slot, label: SLOT_LABEL[slot], usual_time: hhmm(median(ms)), count: ms.length }))
    .sort((a, b) => ['breakfast', 'lunch', 'afternoon', 'dinner', 'late'].indexOf(a.slot) - ['breakfast', 'lunch', 'afternoon', 'dinner', 'late'].indexOf(b.slot));
  const count = (key, label) => {
    const c = {};
    for (const e of meals) { const k = key(e); if (k) c[k] = (c[k] || 0) + 1; }
    const total = Object.values(c).reduce((a, b) => a + b, 0);
    return Object.entries(c).map(([k, n]) => ({ key: k, label: label(k), count: n, share: Math.round((n / total) * 100) })).sort((a, b) => b.count - a.count);
  };
  out.regions = count(e => e.region, k => REGION_LABEL[k] || k);
  out.dish_types = count(e => (e.category === 'drink' ? 'drink' : e.is_soup === true ? 'soup' : e.is_soup === false ? 'dry' : null),
    k => ({ drink: 'Đồ uống', soup: 'Món nước', dry: 'Món khô' }[k]));
  const spends = meals.map(e => e.spend_vnd).filter(v => Number.isFinite(v) && v > 0);
  if (spends.length) {
    out.avg_spend_vnd = Math.round(spends.reduce((a, b) => a + b, 0) / spends.length / 1000) * 1000;
    out.avg_spend_is_estimate = meals.some(e => e.spend_is_estimate !== false);
  }
  for (const e of meals) { if (e.mode === 'cook') out.cook++; else if (e.mode === 'eat_out') out.eat_out++; else out.unknown_mode++; }
  if (out.cook + out.eat_out) out.eat_out_ratio = Math.round((out.eat_out / (out.cook + out.eat_out)) * 100);
  if (recent.length) out.variety_score = Math.round((new Set(recent.map(e => e.dish_id)).size / recent.length) * 100);
  const days = new Set(meals.map(e => vnDate(Date.parse(e.at))));
  let d = days.has(vnDate(now)) ? now : days.has(vnDate(now - DAY)) ? now - DAY : null;
  while (d !== null && days.has(vnDate(d))) { out.streak_days++; d -= DAY; }
  // Short Vietnamese lines (Măm's memory summary + the history header). ≥2 data points.
  for (const t of out.meal_times) if (t.count >= 2) out.lines.push(`${t.label} thường lúc ${t.usual_time}`);
  if (out.regions[0] && out.regions[0].count >= 2) out.lines.push(`Hay ăn món ${out.regions[0].label} (${out.regions[0].share}%)`);
  if (out.dish_types[0] && out.dish_types[0].count >= 2) out.lines.push(`Chuộng ${out.dish_types[0].label.toLowerCase()} (${out.dish_types[0].share}%)`);
  if (out.avg_spend_vnd && spends.length >= 2) out.lines.push(`Trung bình ~${out.avg_spend_vnd.toLocaleString('vi-VN')}đ/bữa${out.avg_spend_is_estimate ? ' (ước tính theo giá món)' : ''}`);
  if (out.eat_out_ratio !== null && out.cook + out.eat_out >= 2) out.lines.push(`Ăn ngoài ${out.eat_out_ratio}% · tự nấu ${100 - out.eat_out_ratio}%`);
  if (out.variety_score !== null && recent.length >= 3) out.lines.push(`Độ đa dạng 30 ngày: ${out.variety_score}/100`);
  if (out.streak_days >= 2) out.lines.push(`Chuỗi ${out.streak_days} ngày có ghi bữa ăn`);
  return out;
}

/** Load every source for one user (memory or Postgres repository + module store). */
export async function loadEatingSources(repo, ms, userId) {
  if (!userId) return { history: [], orders: [], bookings: [], cookLogs: [], mealNotes: [] };
  const safe = p => Promise.resolve(p).catch(() => []);
  const [history, orders, bookings, cookLogs, mealNotes] = await Promise.all([
    safe(repo.listHistory(userId)),
    safe(typeof repo.listOrderRedirects === 'function' ? repo.listOrderRedirects(userId) : []),
    safe(ms.list('M13', 'booking', { ownerId: userId })),
    safe(ms.list('M2', 'cook_log', { ownerId: userId })),
    safe(ms.list('M3', 'meal_note', { ownerId: userId }))
  ]);
  return { history, orders, bookings, cookLogs, mealNotes };
}
