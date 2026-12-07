// profile2 (03/12): "Bếp của tôi" and "Nguyên liệu không thích" — the parts of the profile that
// change which dishes are suggested to cook at home, and how disliked ingredients are handled.
// Pure functions, used by candidatePipeline.buildCandidates and recommender.isDishSafeForUser.

/** Total recipe minutes (prep + cook + wait) when the recipe says so, else the dish's prep_minutes. null = unknown. */
export function recipeMinutes(dish) {
  const m = dish?.recipe_meta;
  const parts = m ? [m.prep_time, m.cook_time, m.wait_time].filter(v => Number.isFinite(Number(v)) && v !== null && v !== '') : [];
  if (parts.length) return parts.reduce((a, v) => a + Number(v), 0);
  const p = Number(dish?.prep_minutes);
  return Number.isFinite(p) && p > 0 ? p : null;
}
/** 1 = dễ, 2 = trung bình, 3 = khó; null = not recorded. */
export function difficultyLevel(dish) {
  const d = String(dish?.difficulty ?? dish?.recipe_meta?.difficulty ?? '').normalize('NFC').toLowerCase();
  if (!d) return null;
  if (d.includes('khó')) return 3;
  if (d.includes('trung bình')) return 2;
  if (d.includes('dễ')) return 1;
  return null;
}
// A tool counts as needed when a step/ingredient line names it without offering "hoặc" (an alternative).
export const TOOL_PATTERNS = {
  oven: /lò nướng/, microwave: /lò vi sóng/, air_fryer: /nồi chiên không dầu/,
  pressure_cooker: /nồi áp suất/, steamer: /xửng hấp|nồi hấp/, blender: /máy xay/
};
export const TOOL_LABELS = { oven: 'Lò nướng', microwave: 'Lò vi sóng', air_fryer: 'Nồi chiên không dầu', pressure_cooker: 'Nồi áp suất', steamer: 'Xửng / nồi hấp', blender: 'Máy xay' };
export function requiredTools(dish) {
  const lines = [...(dish?.steps || []).map(s => [s?.title, s?.text, s?.instruction].filter(Boolean).join(' ')),
    ...(dish?.ingredients || []).map(i => i?.name || '')].map(t => String(t).normalize('NFC').toLowerCase());
  const need = new Set();
  for (const line of lines) for (const sentence of line.split(/[.;!?\n]/)) {
    if (/hoặc|nếu có|tùy chọn|không bắt buộc/.test(sentence)) continue;
    for (const [tool, re] of Object.entries(TOOL_PATTERNS)) if (re.test(sentence)) need.add(tool);
  }
  return [...need];
}
/**
 * Can this recipe be suggested for cooking at home under the user's kitchen settings?
 * Unknown time/difficulty never blocks (the dish keeps its place, honest "chưa rõ").
 * kitchen_tools only applies once the user saved a list (an array).
 */
export function cookFit(dish, profile = {}) {
  const max = Number.isInteger(profile.cook_max_minutes) ? profile.cook_max_minutes : null;
  const minutes = recipeMinutes(dish);
  if (max !== null && minutes !== null && minutes > max) return { ok: false, reason: 'time', minutes };
  const level = difficultyLevel(dish);
  if (profile.cook_skill === 'beginner' && level === 3) return { ok: false, reason: 'skill', level };
  if (Array.isArray(profile.kitchen_tools)) {
    const missing = requiredTools(dish).filter(t => !profile.kitchen_tools.includes(t));
    if (missing.length) return { ok: false, reason: 'tools', missing };
  }
  return { ok: true, minutes, level };
}
/** Score nudge for the cook path: beginners prefer easy recipes; confident cooks are not nudged. */
export function cookScore(dish, profile = {}) {
  const level = difficultyLevel(dish);
  if (profile.cook_skill === 'beginner') return level === 1 ? 6 : level === 2 ? -6 : 0;
  if (profile.cook_skill === 'home') return level === 3 ? -4 : 0;
  return 0;
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = term => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(term)}(?=$|[^\\p{L}\\p{N}])`, 'u');
/** First disliked ingredient the dish's name / ingredient list / main ingredients names (whole words, accents kept). */
export function dislikedIngredientHit(dish, terms = []) {
  if (!Array.isArray(terms) || !terms.length || !dish) return null;
  const hay = [dish.name, ...(dish.ingredients || []).map(i => i?.name), ...(Array.isArray(dish.main_ingredients) ? dish.main_ingredients : [])]
    .filter(Boolean).map(t => String(t).normalize('NFC').toLowerCase());
  for (const raw of terms) {
    const term = String(raw || '').normalize('NFC').toLowerCase().trim();
    if (term && hay.some(h => wordRe(term).test(h))) return raw;
  }
  return null;
}
