import { dislikedIngredientHit } from './kitchenPrefs.js';
// M3 response adapter: every selectable dish has passed the shared candidate gate.
import { buildCandidates, eligiblePlaces, candidateContext } from './candidatePipeline.js';
import { effectiveAllergens } from './allergenLexicon.js';
import { isDishVerifiedBadge, dishQualityScore, dedupeCandidatesByName } from './mamPopularity.js';

// Legacy catalogue/semantic helper; recommendation approval lives in buildCandidates.
export function isDishSafeForUser(dish, userProfile) {
  const allergies = userProfile.hard_allergies || [];
  if (allergies.length && !Array.isArray(dish.allergen_tags)) return false;
  return !effectiveAllergens(dish).some(tag => allergies.includes(tag))
    && !(userProfile.disliked_dish_ids || []).includes(dish.id)
    && !(userProfile.dislike_mode === 'hard' && dislikedIngredientHit(dish, userProfile.disliked_ingredients));
}
export function getRecentlyEatenDishIds(store, withinDays = 3) {
  const cutoff = Date.now() - withinDays * 86400000;
  return new Set((store.suggestionHistory || []).filter(h => h.action === 'eaten' && Date.parse(h.created_at) > cutoff).map(h => h.dish_id));
}
export function findOpenPlacesForDish(store, dishId, lat, lng, radius = 3000) {
  return eligiblePlaces({ ...store, userProfile: { ...store.userProfile, lat, lng } }, dishId, candidateContext(store.userProfile, { radius_m: radius }));
}
// Weather reason only from a real reading (weatherProvider) whose condition the dish fits.
function weatherReason(dish, weather) {
  return weather?.condition && weather.label && (dish.weather_fit || []).includes(weather.condition)
    ? ` · Hợp trời hiện tại (${weather.label.replace(/ · /g, ', ')})` : '';
}
export function suggestionItem(candidate, weather = null, popularity = null) {
  const { dish: d, nearest_place: place } = candidate;
  const pop = popularity instanceof Map ? popularity.get(d.id) : null;
  return { dish_id: d.id, name: d.name, description: d.description, price_vnd: candidate.price_vnd,
    calories: d.calories, prep_minutes: d.prep_minutes, difficulty: d.difficulty, tags: d.tags,
    allergen_tags: effectiveAllergens(d), img_key: d.img_key, is_sponsored: false, badge_label: 'Gợi ý tự nhiên',
    verified_badge: isDishVerifiedBadge(d),
    image_verified: Boolean(d.cms?.image_verified),
    ...(pop && pop.ratings_count > 0 ? { avg_rating: pop.avg_rating, ratings_count: pop.ratings_count } : {}),
    ...(pop && pop.picks_count > 0 ? { picks_count: pop.picks_count } : {}),
    reason: `${place ? `Quán cách ${Math.round(place.distance_m)}m` : 'Có công thức tự nấu'} · Hợp điều kiện đã chọn${weatherReason(d, weather)}${candidate.disliked_ingredient ? ` · Có ${candidate.disliked_ingredient} (bạn không thích, đã xếp sau)` : ''}`,
    nearest_place: place, open_places_count: candidate.open_places.length, score: candidate.score,
    ...(d.is_demo === true ? { is_demo: true } : {}) };
}
export function getTodaySuggestions(store, opts = {}) {
  const start = performance.now();
  const result = buildCandidates(store, opts);
  const popMap = store.popularity instanceof Map ? store.popularity : null;
  // Boost by real community rating & deduplicate same-name dishes keeping highest-rated version first
  const ranked = popMap
    ? dedupeCandidatesByName(
        result.candidates
          .map(c => {
            const p = popMap.get(c.dish_id);
            const boost = p && p.ratings_count > 0 ? Math.round((dishQualityScore(p, c.dish) - 3.5) * 10) : 0;
            return { ...c, score: c.score + boost + (isDishVerifiedBadge(c.dish) ? 3 : 0) };
          })
          .sort((a, b) => b.score - a.score || a.dish_id.localeCompare(b.dish_id)),
        popMap
      ).sort((a, b) => b.score - a.score || a.dish_id.localeCompare(b.dish_id))
    : dedupeCandidatesByName(result.candidates);
  const selected = ranked.slice(0, 3).map(c => suggestionItem(c, store.weather, popMap));
  // Legacy campaigns never bypass the shared gate, budget, radius or actual denominator.
  if (selected.length === 3 && result.context.mode !== 'cook') {
    for (const cmp of store.campaigns || []) {
      if (cmp.status !== 'active') continue;
      const candidate = ranked.find(c => c.dish_id === cmp.dish_id);
      const place = candidate?.open_places.find(p => p.place_id === cmp.place_id
        && p.distance_m <= Math.min(Number(cmp.radius_m) || result.context.radius_m, result.context.radius_m));
      if (!place) continue;
      const sponsored = { ...suggestionItem(candidate, store.weather, popMap), nearest_place: place, price_vnd: place.price_vnd,
        is_sponsored: true, campaign_id: cmp.id, badge_label: 'Tài trợ' };
      const index = selected.findIndex(c => c.dish_id === cmp.dish_id);
      selected[index < 0 ? 2 : index] = sponsored;
      break;
    }
  }
  return { weather: store.weather || null, latency_ms: Number((performance.now() - start).toFixed(2)),
    sponsored_ratio: selected.length ? Number((selected.filter(c => c.is_sponsored).length / selected.length).toFixed(2)) : 0,
    items: selected, reasons: result.reasons, context: result.context, safety_approval_required: result.safety_approval_required };
}
