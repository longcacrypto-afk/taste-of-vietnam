// =============================================================================
// ALLERGEN LEXICON — Vietnamese ingredient name → allergen tags (hard_allergies vocabulary)
// Used by the offline recipe build (scripts/research-recipes.mjs) and by tests to check
// that every recipe's ingredients are covered by its dish's allergen_flags.
// Conservative: an ingredient that may contain an allergen gets the tag. The build only
// ADDS tags to a dish, never removes one (docs/RECIPES_COOKING.md).
// Same vocabulary and rules as docs/DEMO_CATALOG.md / tests/demo-catalog.test.js, plus
// a few extra Vietnamese words (hàu, sò, nghêu, ghẹ, mì trứng, phô mai, mayonnaise…).
// =============================================================================

const W = (s) => new RegExp(`(^|[^\\p{L}])(${s})([^\\p{L}]|$)`, 'u'); // whole-word match

// [regex, tags, exception regex?]
export const ALLERGEN_RULES = [
  [W('tôm|tép|tôm khô|tôm nõn'), ['shrimp', 'shellfish'], /tép tỏi|tép hành|tép sả|tép bưởi|tép cam|tép chanh/u],
  // "ruốc" alone is shrimp paste in the South; ruốc thịt/heo/gà/nấm (Northern meat floss) is not.
  [/mắm tôm|mắm ruốc|ruốc|mắm tép|tôm chua/u, ['shrimp_paste', 'shrimp', 'shellfish'], /ruốc (thịt|heo|lợn|gà|bông|nấm|cá|chay)|chà bông/u],
  [W('cua|ghẹ|mực|hến|ốc|sò|nghêu|ngao|hàu|bề bề|tu hài|vẹm|điệp|hải sản'), ['shellfish']],
  [/dầu hào|dầu hàu/u, ['shellfish']],
  [/đậu phộng|đậu phọng|bơ đậu phộng/u, ['peanut']],
  [W('lạc'), ['peanut']],
  [/trứng|hột vịt|hột gà|mayonnaise|mayonaise|sốt mayo|bánh phồng tôm/u, ['egg']],
  [/sữa|kem sữa|whipping|phô mai|phomai|cheese|bơ lạt|bơ thực vật|bơ tỏi|sữa chua|váng sữa/u, ['dairy'],
    /sữa dừa|sữa đậu nành|sữa hạt|sữa gạo|sữa ong chúa/u],
  [W('bơ'), ['dairy'], /bơ sáp|quả bơ|trái bơ|bơ đậu phộng|bơ lạc|bơ hạt/u],
  [/đậu hũ|đậu phụ|tàu hũ|tàu hủ|tào phớ|nước tương|xì dầu|đậu nành|tương đen|tương hột|tương bần|tương cụ|tương hoisin|hoisin|chao|miso|váng đậu|tàu ky|tàu hũ ky|phù trúc/u, ['soy']],
  [/bột mì|bánh mì|quẩy|giò cháo quẩy|xì dầu|nước tương|tương đen|tương hoisin|hoisin|bột chiên|bột chiên giòn|bột chiên xù|mì trứng|mì vàng|mì gói|mì tôm|mì sợi|mì căn|mì xào|mì tươi|nui|bánh bao|vỏ bánh bao|bột bánh bao|bánh quy|lúa mạch|bột năng mì/u, ['gluten'],
    /mì quảng/u],
  [/nước mắm|mắm nêm|mắm cá|mắm linh|mắm sặc|mắm cá linh|mắm thái|cá cơm|lươn|chả cá|bột cá/u, ['fish'],
    /nước mắm chay|mắm chay/u],
  [W('cá'), ['fish'], /nước mắm chay|cá chay|cà chua|cà tím|cà rốt|cà pháo|cà phê/u]
];

/** Allergen tags implied by one ingredient name (lower-cased, NFC). */
export function allergensForIngredient(name) {
  const s = String(name || '').normalize('NFC').toLowerCase();
  const out = new Set();
  for (const [re, tags, except] of ALLERGEN_RULES) {
    if (!re.test(s)) continue;
    if (except && except.test(s) && !re.test(s.replace(except, ' '))) continue;
    tags.forEach(t => out.add(t));
  }
  return [...out];
}

/** Union of allergens implied by a list of ingredients ({name} or strings). */
export function allergensForIngredients(list = []) {
  const out = new Set();
  for (const i of list) allergensForIngredient(typeof i === 'string' ? i : i?.name).forEach(t => out.add(t));
  return [...out];
}

// Animal products that contradict a vegan / vegetarian dish (used to reject a source recipe
// that is not the vegetarian version of the dish). Egg / dairy only contradict vegan.
const MEAT = W('thịt|bò|heo|lợn|gà|vịt|ngan|ngỗng|sườn|giò heo|chả lụa|giò lụa|lạp xưởng|xương|tủy|mỡ heo|mỡ hành heo|tóp mỡ|huyết|lòng|gan|ba chỉ|ba rọi|nạc|cá|tôm|cua|mực|ốc|hến|nghêu|sò|ghẹ|lươn|thịt nguội|xúc xích|pate|patê|ruốc|mắm|nước mắm|dầu hào|gelatin|gelatine');
const MEAT_EXCEPT = /nước mắm chay|mắm chay|chay|cà chua|cà tím|cà rốt|bò bía chay|nấm|đậu|giò chay|chả chay/u;
const EGG_DAIRY = /trứng|hột vịt|hột gà|sữa|bơ lạt|phô mai|whipping|kem sữa|mayonnaise/u;
const EGG_DAIRY_EXCEPT = /sữa dừa|sữa đậu nành|sữa hạt|nước cốt dừa/u;

/** 'meat' | 'egg_dairy' | null — what an ingredient would break for a vegetarian/vegan dish. */
export function dietConflict(name) {
  let s = String(name || '').normalize('NFC').toLowerCase();
  if (/chay|thuần thực vật/.test(s)) return null;            // "chả lụa chay", "nước mắm chay"
  s = s.replace(/nấm [\p{L} ]*?(gà|bò|heo|đùi gà)|nấm đùi gà|nấm mỡ/gu, ' nấm ');  // nấm đùi gà… are mushrooms
  const eggy = /trứng|hột vịt|hột gà|lòng đỏ|lòng trắng/.test(s);
  s = s.replace(/(trứng|hột|lòng đỏ trứng|lòng trắng trứng|lòng đỏ|lòng trắng)( (gà|vịt|cút|gà ta|vịt lộn))?/gu, ' ');
  if (MEAT.test(s) && !(MEAT_EXCEPT.test(s) && !MEAT.test(s.replace(MEAT_EXCEPT, ' ')))) return 'meat';
  if (eggy || (EGG_DAIRY.test(s) && !(EGG_DAIRY_EXCEPT.test(s) && !EGG_DAIRY.test(s.replace(EGG_DAIRY_EXCEPT, ' '))))) return 'egg_dairy';
  if (/(^|[^\p{L}])bơ([^\p{L}]|$)/u.test(s) && !/quả bơ|trái bơ|bơ sáp/.test(s)) return 'egg_dairy';
  return null;
}

// ── Safety guard (allergen-fix, 12/2026) ─────────────────────────────────────────────
// A dish's declared allergen_tags can miss an allergen its own recipe names (DISH-105 Canh chua
// cá lóc had none, so fish-allergic users were shown it). Every hard allergy filter therefore
// uses effectiveAllergens(): declared tags ∪ tags implied by the recipe's ingredient names and
// the dish name. Only ADDS tags (AGENTS.md rule 4); description/step text is not used here (too
// many false hits like "xoắn ốc", "máy đánh trứng") — scripts/audit-allergens.mjs reviews those.
const inferCache = new WeakMap();

/** Allergen tags implied by a dish's ingredient names and its name (cached per dish object). */
export function inferredDishAllergens(dish) {
  if (!dish || typeof dish !== 'object') return [];
  const names = (Array.isArray(dish.ingredients) ? dish.ingredients : [])
    .map(i => (typeof i === 'string' ? i : i?.name)).filter(n => typeof n === 'string' && n.trim());
  const key = [dish.name || '', ...names].join('\u0001');
  const hit = inferCache.get(dish);
  if (hit && hit.key === key) return hit.tags;
  const tags = new Set(allergensForIngredient(dish.name));
  for (const n of names) allergensForIngredient(n).forEach(t => tags.add(t));
  const out = [...tags].sort();
  inferCache.set(dish, { key, tags: out });
  return out;
}

/** Declared allergen tags ∪ inferred ones. Never removes a declared tag. */
export function effectiveAllergens(dish) {
  const declared = Array.isArray(dish?.allergen_tags) ? dish.allergen_tags.filter(t => typeof t === 'string') : [];
  const inferred = inferredDishAllergens(dish);
  if (inferred.every(t => declared.includes(t))) return declared;
  return [...declared, ...inferred.filter(t => !declared.includes(t))];
}

/**
 * The dish with allergen_tags widened to effectiveAllergens (same object when nothing is added).
 * A dish whose allergen_tags is not an array (undeclared) is returned unchanged: undeclared
 * stays undeclared, which the hard filter already treats as unsafe for allergic users.
 */
export function withEffectiveAllergens(dish) {
  if (!dish || !Array.isArray(dish.allergen_tags)) return dish;
  const eff = effectiveAllergens(dish);
  return eff === dish.allergen_tags || eff.length === dish.allergen_tags.length ? dish : { ...dish, allergen_tags: eff };
}

/** True when the dish (with inferred allergens) hits one of the user's hard allergies. */
export function hitsAllergies(dish, allergies = []) {
  if (!allergies.length) return false;
  return effectiveAllergens(dish).some(t => allergies.includes(t));
}
