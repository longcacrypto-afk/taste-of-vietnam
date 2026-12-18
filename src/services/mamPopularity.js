// =============================================================================
// MĂM AI — Real Community Popularity Intelligence (Zero fabricated data)
// Aggregates actual user choices across:
//   - suggestion_history (eaten ×2, liked ×1.5)
//   - M2 cook_log (cooked ×2)
//   - M12 dish_rating (ratings count + avg stars)
//   - M12 review (reviews linked to dish_id)
//   - M3 meal_note (meals picked from Măm AI)
// =============================================================================

/**
 * Compute real per-dish popularity stats from repository + module store.
 * Returns a Map<dish_id, PopularityStats>. Never invents counts.
 */
export async function computeDishPopularity(repo, ms) {
  const safe = (p) => Promise.resolve(p).catch(() => []);
  const [historyPicks, cookLogs, dishRatings, reviews, mealNotes] = await Promise.all([
    safe(typeof repo?.listPopularDishPicks === 'function' ? repo.listPopularDishPicks() : []),
    safe(ms && typeof ms.list === 'function' ? ms.list('M2', 'cook_log') : []),
    safe(ms && typeof ms.list === 'function' ? ms.list('M12', 'dish_rating') : []),
    safe(ms && typeof ms.list === 'function' ? ms.list('M12', 'review') : []),
    safe(ms && typeof ms.list === 'function' ? ms.list('M3', 'meal_note') : []),
  ]);

  const map = new Map();
  const row = (dishId) => {
    const id = String(dishId || '').trim();
    if (!id) return null;
    if (!map.has(id)) {
      map.set(id, {
        dish_id: id,
        eaten_count: 0,
        liked_count: 0,
        cooked_count: 0,
        meal_note_count: 0,
        ratings_count: 0,
        rating_sum: 0,
        reviews_count: 0,
        picks_count: 0,
        avg_rating: null,
        popularity_score: 0,
        is_popular: false,
      });
    }
    return map.get(id);
  };

  for (const h of Array.isArray(historyPicks) ? historyPicks : []) {
    const r = row(h?.dish_id);
    if (!r) continue;
    r.eaten_count += Math.max(0, Number(h.eaten_count) || 0);
    r.liked_count += Math.max(0, Number(h.liked_count) || 0);
  }

  for (const c of Array.isArray(cookLogs) ? cookLogs : []) {
    const r = row(c?.dish_id);
    if (!r) continue;
    r.cooked_count += 1;
  }

  for (const rt of Array.isArray(dishRatings) ? dishRatings : []) {
    const r = row(rt?.dish_id);
    if (!r) continue;
    const stars = Number(rt?.rating ?? rt?.stars);
    if (Number.isFinite(stars) && stars >= 1 && stars <= 5) {
      r.ratings_count += 1;
      r.rating_sum += stars;
    }
  }

  for (const rv of Array.isArray(reviews) ? reviews : []) {
    const r = row(rv?.dish_id);
    if (!r) continue;
    r.reviews_count += 1;
    const stars = Number(rv?.rating ?? rv?.stars);
    if (Number.isFinite(stars) && stars >= 1 && stars <= 5) {
      r.ratings_count += 1;
      r.rating_sum += stars;
    }
  }

  for (const mn of Array.isArray(mealNotes) ? mealNotes : []) {
    const r = row(mn?.dish_id);
    if (!r) continue;
    r.meal_note_count += 1;
  }

  const ranked = [];
  for (const r of map.values()) {
    r.picks_count = r.eaten_count + r.liked_count + r.cooked_count + r.meal_note_count;
    r.avg_rating = r.ratings_count > 0 ? Math.round((r.rating_sum / r.ratings_count) * 10) / 10 : null;
    const ratingBoost = r.avg_rating !== null && r.avg_rating >= 4.0 ? r.ratings_count * 1.5 : r.ratings_count * 0.5;
    r.popularity_score = Math.round(
      (r.eaten_count * 2 + r.cooked_count * 2 + r.liked_count * 1.5 + r.meal_note_count * 1 + r.reviews_count * 1 + ratingBoost) * 10
    ) / 10;
    delete r.rating_sum;
    if (r.popularity_score > 0) ranked.push(r);
  }

  ranked.sort((a, b) => b.popularity_score - a.popularity_score || b.picks_count - a.picks_count || a.dish_id.localeCompare(b.dish_id));
  const topIds = new Set(ranked.slice(0, 6).map((x) => x.dish_id));
  for (const r of ranked) {
    r.is_popular = topIds.has(r.dish_id) && (r.picks_count >= 1 || (r.ratings_count >= 1 && (r.avg_rating ?? 0) >= 4));
  }
  return map;
}

import { removeVietnameseTones } from './textUtils.js';

const normName = (s) => removeVietnameseTones(String(s || '')).replace(/\s+/g, ' ').trim();

/** True when Admin has verified & approved the dish (or AI image audit passed + approved). */
export function isDishVerifiedBadge(dish) {
  if (!dish || typeof dish !== 'object') return false;
  if (dish.safety_status !== 'approved') return false;
  if (dish.verified_badge === true || dish.cms?.verified_badge === true) return true;
  if (dish.cms?.image_verified === true) return true;
  return Boolean(dish.cms && dish.cms.status === 'published' && dish.cms.verified_at && dish.cms.verified_by);
}

/** Real Bayesian quality score for a dish (used to prioritize higher-rated duplicate dishes). */
export function dishQualityScore(pop, dish = null) {
  const ratingsCount = Number(pop?.ratings_count) || 0;
  const avgRating = Number.isFinite(Number(pop?.avg_rating)) ? Number(pop.avg_rating) : 0;
  const picksCount = Number(pop?.picks_count) || 0;
  // Bayesian average anchored at 3.5 with prior weight 2:
  // 5.0★×5 (4.57) > 5.0★×1 (4.00) > unrated (0) > 2.0★×3 (2.60)
  const ratingScore = ratingsCount > 0 ? (avgRating * ratingsCount + 3.5 * 2) / (ratingsCount + 2) : 0;
  const picksBonus = picksCount > 0 ? Math.min(0.8, Math.log2(1 + picksCount) * 0.2) : 0;
  const verifiedBonus = isDishVerifiedBadge(dish) ? 0.35 : 0;
  return Math.round((ratingScore + picksBonus + verifiedBonus) * 1000) / 1000;
}

/**
 * When multiple dishes share the same normalized name (e.g. catalog vs community duplicate),
 * keep the highest-rated version first based on real ratings, picks, and verified status.
 */
export function dedupeCandidatesByName(candidates, popularityMap = null) {
  const bestByName = new Map();
  const counts = new Map();
  const order = [];
  for (const c of Array.isArray(candidates) ? candidates : []) {
    const dish = c?.dish || c;
    const key = normName(dish?.name);
    if (!key) { order.push(c); continue; }
    counts.set(key, (counts.get(key) || 0) + 1);
    const pop = popularityMap instanceof Map ? popularityMap.get(c.dish_id || dish.id) : (c.popularity || null);
    const qScore = dishQualityScore(pop, dish);
    const hasRating = (pop?.ratings_count || 0) > 0;
    const prev = bestByName.get(key);
    if (!prev) {
      bestByName.set(key, { item: c, qScore, hasRating, avg: pop?.avg_rating ?? 0, ratingsCount: pop?.ratings_count || 0 });
      order.push(key);
    } else {
      // Compare strictly: real rating quality score wins first; ties fall back to chat_score / score
      const curRank = Number(c.chat_score ?? c.score ?? 0);
      const prevRank = Number(prev.item.chat_score ?? prev.item.score ?? 0);
      const curWins =
        (hasRating !== prev.hasRating ? hasRating : false) ||
        (hasRating && prev.hasRating && qScore !== prev.qScore ? qScore > prev.qScore : false) ||
        (!hasRating && !prev.hasRating && qScore !== prev.qScore ? qScore > prev.qScore : false) ||
        (qScore === prev.qScore && curRank > prevRank);
      if (curWins) {
        bestByName.set(key, { item: c, qScore, hasRating, avg: pop?.avg_rating ?? 0, ratingsCount: pop?.ratings_count || 0 });
      }
    }
  }
  const out = [];
  for (const k of order) {
    if (typeof k !== 'string') { out.push(k); continue; }
    const entry = bestByName.get(k);
    if (!entry) continue;
    const n = counts.get(k) || 1;
    out.push(n > 1 ? { ...entry.item, duplicate_variants_count: n } : entry.item);
  }
  return out;
}

/** Compact public popularity payload attached to a Măm AI option card (null if no real signal). */
export function publicPopularity(pop) {
  if (!pop || (pop.picks_count <= 0 && pop.ratings_count <= 0)) return null;
  return {
    picks_count: pop.picks_count,
    eaten_count: pop.eaten_count,
    liked_count: pop.liked_count,
    cooked_count: pop.cooked_count,
    ratings_count: pop.ratings_count,
    avg_rating: pop.avg_rating,
    is_popular: Boolean(pop.is_popular),
    badge: pop.is_popular ? 'Được chọn nhiều' : null,
  };
}
