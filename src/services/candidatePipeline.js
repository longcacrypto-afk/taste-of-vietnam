import { publicDish, publicPlace } from './dataEntry.js';
import { effectiveAllergens } from './allergenLexicon.js';
import { cookFit, cookScore, dislikedIngredientHit } from './kitchenPrefs.js';
// One candidate gate for Today, chat and decision games. No network/provider calls.
import { getPlaceOpenStatus, isPlaceEligible } from './placeHours.js';
import { haversineDistanceMeters } from './textUtils.js';

export const REJECTION_MESSAGES = {
  safety: 'Thông tin an toàn chưa được duyệt hoặc thiếu nhãn dị ứng.',
  allergy: 'Có thành phần trùng dị ứng của bạn.',
  disliked: 'Món nằm trong danh sách không thích.',
  disliked_ingredient: 'Có nguyên liệu bạn không thích (chế độ ẩn hẳn).',
  cook_prefs: 'Công thức vượt thời gian nấu, trình độ hoặc dụng cụ bếp bạn đã chọn (và không có quán phù hợp).',
  diet: 'Không phù hợp chế độ ăn đã chọn.',
  meal: 'Không phù hợp bữa ăn đã chọn.',
  spice: 'Vượt mức cay cho phép.',
  cooldown: 'Đã ăn trong 72 giờ gần đây.',
  budget: 'Không có lựa chọn trong khoảng ngân sách.',
  mode: 'Không có quán đủ điều kiện hoặc công thức hợp lệ.',
  invalid_context: 'Điều kiện lựa chọn không hợp lệ.',
  insufficient_candidates: 'Không đủ 3 món phù hợp; không tự nới điều kiện.'
};
export const UNPRICED_LABEL = 'chưa có giá đi chợ';
const finite = value => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value));
const number = (value, fallback) => value === undefined ? fallback : finite(value) ? Number(value) : NaN;
const MODES = ['both', 'eat_out', 'cook'];
export const SOFT_DIETS = ['eat_clean', 'low_fat', 'low_carb', 'high_protein'];
// eat_clean / low_fat: a light preference for dishes whose recorded calories are ≤ 500 kcal.
const LIGHT_KCAL = 500;
const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];

export function candidateContext(profile = {}, opts = {}) {
  // Only vegetarian/vegan filter dishes. Soft goals (eat_clean, low_fat, low_carb, high_protein)
  // have no dish flag in the catalogue: as a filter they removed every dish.
  const diets = [...new Set([profile.diet_mode, opts.diet_mode].filter(d => d && !['balanced', 'normal', 'none'].includes(d) && !SOFT_DIETS.includes(d)))];
  const context = {
    mode: opts.mode ?? profile.mode ?? 'both',
    meal_slot: opts.meal_slot ?? profile.meal_slot ?? 'lunch',
    diets,
    budget_min: number(opts.budget_min, number(profile.budget_min, 0)),
    budget_max: number(opts.budget_max, number(profile.budget_max, 60000)),
    spice_max: opts.spice_max === undefined && profile.spice_max === undefined ? null : Math.min(number(opts.spice_max, 3), number(profile.spice_max, 3)),
    radius_m: number(opts.radius_m, number(profile.radius_m, 3000)),
    party_size: number(opts.party_size, 1)
  };
  context.valid = MODES.includes(context.mode) && MEALS.includes(context.meal_slot)
    && diets.every(d => typeof d === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(d)) && context.budget_min >= 0
    && Number.isFinite(context.budget_max) && context.budget_max >= context.budget_min
    && context.radius_m > 0 && context.radius_m <= 100000
    && Number.isInteger(context.party_size) && context.party_size >= 1 && context.party_size <= 100
    && (context.spice_max === null || (Number.isFinite(context.spice_max) && context.spice_max >= 0 && context.spice_max <= 3));
  return context;
}

// Share M4's verified-hours policy; eligibility is not a claim of being open.
export function placeEligibility(place, now = Date.now()) {
  return publicPlace(place) && (place?.closed_report_count ?? 0) < 3 && isPlaceEligible(place, now, {
    requireVerifiedHours: process.env.REQUIRE_VERIFIED_HOURS === 'true'
  });
}

export function eligiblePlaces(store, dishId, context, now = Date.now(), predicate = placeEligibility) {
  const user = store.userProfile || {};
  if (![user.lat, user.lng].every(finite) || Math.abs(Number(user.lat)) > 90 || Math.abs(Number(user.lng)) > 180) return [];
  const results = [];
  for (const p of store.places || []) {
    if (!predicate(p, now) || ![p.lat, p.lng].every(finite) || Math.abs(Number(p.lat)) > 90 || Math.abs(Number(p.lng)) > 180) continue;
    const distance = haversineDistanceMeters(Number(user.lat), Number(user.lng), Number(p.lat), Number(p.lng));
    if (!Number.isFinite(distance) || distance > context.radius_m) continue;
    const menu = (p.menu || []).find(m => m.dish_id === dishId && m.available === true && finite(m.price) && Number(m.price) >= 0);
    if (!menu) continue;
    results.push({ place_id: p.id, place_name: p.name, address: p.address, distance_m: distance,
      price_vnd: Number(menu.price), rating: p.rating, has_ac: p.has_ac, has_kids_seat: p.has_kids_seat,
      phone: p.phone, links: p.links, open_status: getPlaceOpenStatus(p, now),
      is_currently_open: getPlaceOpenStatus(p, now).is_currently_open });
  }
  return results.sort((a, b) => a.distance_m - b.distance_m);
}

/**
 * Hồ sơ đợt 3 — mục tiêu năng lượng (tùy chọn, không phải tư vấn y khoa): the kcal one meal may
 * use = what is left of profile.kcal_goal today (only "Đã ăn" dishes with a recorded kcal count),
 * kept between 15% and 40% of the goal. null when no goal. Soft preference only: dishes without
 * a kcal value are never moved.
 */
export function mealKcalTarget(profile = {}, store = {}, now = Date.now()) {
  const goal = Number(profile.kcal_goal);
  if (!Number.isInteger(goal) || goal <= 0) return null;
  const vnDay = t => new Date(t + 7 * 3600000).toISOString().slice(0, 10);
  const today = vnDay(now);
  const kcal = new Map((store.dishes || []).filter(d => Number(d.calories) > 0).map(d => [d.id, Number(d.calories)]));
  const eaten = (store.suggestionHistory || []).filter(h => h?.action === 'eaten' && Number.isFinite(Date.parse(h.created_at)) && vnDay(Date.parse(h.created_at)) === today);
  const known = eaten.filter(h => kcal.has(h.dish_id));
  const used = known.reduce((a, h) => a + kcal.get(h.dish_id), 0);
  const target = Math.round(Math.min(goal * 0.4, Math.max(goal * 0.15, goal - used)));
  return { goal, used_kcal: used, meals_today: eaten.length, meals_with_kcal: known.length, target };
}

export function buildCandidates(store, opts = {}, { now = Date.now(), placePredicate = placeEligibility } = {}) {
  const profile = store.userProfile || {};
  const context = candidateContext(profile, opts);
  const kcalTarget = mealKcalTarget(profile, store, now);
  const excluded = {};
  const reject = reason => { excluded[reason] = (excluded[reason] || 0) + 1; };
  const candidates = [];
  const approvalRequired = process.env.REQUIRE_SAFETY_APPROVAL === 'true';
  if (!Array.isArray(profile.hard_allergies ?? []) || !Array.isArray(profile.disliked_dish_ids ?? []) || !(profile.hard_allergies ?? []).every(t => typeof t === 'string')) context.valid = false;
  if (!context.valid) reject('invalid_context');
  else for (const dish of store.dishes || []) {
    if(!publicDish(dish)) { reject('safety'); continue; }
    // Drinks (demo catalogue, category 'drink') are searchable in M2 but are never a meal pick.
    // Only an explicit drink request (Măm chat: opts.drinks === 'only') returns drinks,
    // and then only drinks; drinks are not tied to a meal slot.
    const drinksOnly = opts.drinks === 'only';
    if ((dish.category === 'drink') !== drinksOnly) { reject('meal'); continue; }
    const allergens = dish.allergen_tags;
    const allergies = profile.hard_allergies || [];
    if (dish.safety_status === 'rejected' || (approvalRequired && dish.safety_status !== 'approved')
      || ((allergies.length > 0 || approvalRequired || allergens !== undefined) && (!Array.isArray(allergens) || allergens.some(t => typeof t !== 'string')))) { reject('safety'); continue; }
    // Hard filter on declared ∪ recipe-implied allergens (allergen-fix: a dish missing a tag never slips through).
    if (effectiveAllergens(dish).some(t => allergies.includes(t))) { reject('allergy'); continue; }
    if ((profile.disliked_dish_ids || []).includes(dish.id)) { reject('disliked'); continue; }
    // Nguyên liệu không thích: "hard" hides the dish, "soft" (default) only ranks it lower.
    const dislikedHit = dislikedIngredientHit(dish, profile.disliked_ingredients);
    if (dislikedHit && profile.dislike_mode === 'hard') { reject('disliked_ingredient'); continue; }
    const flags = Array.isArray(dish.diet_flags) ? dish.diet_flags : [];
    if (!context.diets.every(d => flags.includes(d) || (d === 'vegetarian' && flags.includes('vegan')))) { reject('diet'); continue; }
    if (!drinksOnly && (!Array.isArray(dish.meal_slots) || !dish.meal_slots.includes(context.meal_slot))) { reject('meal'); continue; }
    if (context.spice_max !== null && (!finite(dish.spice_level) || Number(dish.spice_level) > context.spice_max)) { reject('spice'); continue; }
    if ((store.suggestionHistory || []).some(h => h.dish_id === dish.id && h.action === 'eaten'
      && Number.isFinite(Date.parse(h.created_at)) && Date.parse(h.created_at) > now - 72 * 3600000)) { reject('cooldown'); continue; }
    const places = context.mode === 'cook' ? [] : eligiblePlaces(store, dish.id, context, now, placePredicate);
    const recipe = Array.isArray(dish.ingredients) && dish.ingredients.length > 0 && dish.ingredients.every(i => i && typeof i.name === 'string' && i.name.trim())
      && Array.isArray(dish.steps) && dish.steps.length > 0 && dish.steps.every(s => s && (s.title || s.text)) && finite(dish.base_servings) && Number(dish.base_servings) > 0;
    const costKnown = finite(dish.market_cost_base) && Number(dish.market_cost_base) >= 0;
    // A recipe without a market cost (not enough ingredient prices to estimate one) is only
    // cookable when the caller opts in (fridge/"use what I have" paths, where no budget applies);
    // it is then labelled "chưa có giá đi chợ" and never priced. Budget-driven paths (Today,
    // chat with a budget, weekly menu) keep requiring a cost. docs/RECIPES_COOKING.md.
    // Bếp của tôi: a recipe over the user's max time / skill / tools is not offered to cook.
    const fit = recipe ? cookFit(dish, profile) : { ok: true };
    const canCook = context.mode !== 'eat_out' && recipe && fit.ok && (costKnown || opts.allow_unpriced_recipe === true);
    if (!places.length && !canCook) { reject(recipe && !fit.ok && context.mode !== 'eat_out' ? 'cook_prefs' : 'mode'); continue; }
    const withinBudget = price => price >= context.budget_min && price <= context.budget_max;
    const affordablePlaces = places.filter(p => withinBudget(p.price_vnd));
    const recipePrice = canCook && costKnown ? Number(dish.market_cost_base) / Number(dish.base_servings) : null;
    const place = affordablePlaces[0] || null;
    const unpriced = canCook && !costKnown;
    if (!place && !(canCook && (unpriced || withinBudget(recipePrice)))) { reject('budget'); continue; }
    const unitPrice = place ? place.price_vnd : recipePrice;
    let score = 50;
    if ((profile.regions || []).includes(dish.region)) score += 20;
    if ((dish.weather_fit || []).includes(store.weather?.condition)) score += 15;
    if (Number(dish.spice_level) === profile.spice_level) score += 10;
    if (['eat_clean', 'low_fat'].includes(profile.diet_mode) && Number(dish.calories) > 0 && Number(dish.calories) <= LIGHT_KCAL) score += 8;
    if (place) score += 15;
    if (!place) score += cookScore(dish, profile);
    if (dislikedHit) score -= 25;
    let kcalFit = null;
    if (kcalTarget && Number(dish.calories) > 0) {
      kcalFit = Number(dish.calories) <= kcalTarget.target ? 'within' : Number(dish.calories) > kcalTarget.target * 1.25 ? 'over' : 'near';
      score += kcalFit === 'within' ? 5 : kcalFit === 'over' ? -5 : 0;
    }
    if (!place && unpriced) score -= 10;
    candidates.push({ dish, dish_id: dish.id, price_vnd: unitPrice, nearest_place: place,
      open_places: affordablePlaces, option_type: place ? 'verified_restaurant' : 'home_recipe', score,
      ...(dislikedHit ? { disliked_ingredient: dislikedHit } : {}),
      ...(kcalFit ? { kcal_fit: kcalFit } : {}),
      ...(!place && unpriced ? { market_cost_known: false, market_cost_label: UNPRICED_LABEL } : {}) });
  }
  candidates.sort((a, b) => b.score - a.score || a.dish_id.localeCompare(b.dish_id));
  const reasons = Object.entries(excluded).map(([code, count]) => ({ code, count, message: REJECTION_MESSAGES[code] }));
  if (candidates.length < 3) reasons.push({ code: 'insufficient_candidates', message: REJECTION_MESSAGES.insufficient_candidates });
  return { candidates, context, reasons, safety_approval_required: approvalRequired };
}
