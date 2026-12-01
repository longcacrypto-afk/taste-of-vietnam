// M11 "mâm cơm": a meal is a tray of positions (Món mặn, Món canh, Món rau, Tráng miệng…)
// or one single dish (phở, bún, bánh mì… — "món đơn", never combined into a tray).
// Roles come from the dish itself (dish.meal_role when entered) or from name rules here;
// nothing is invented: a role with no catalogue dish shows a clear "chưa có món" note.
import { norm } from './m11m13_shared.js';

export const ROLES = ['don', 'man', 'canh', 'rau', 'trang_mieng'];
export const ROLE_LABEL = { don: 'Món đơn', man: 'Món mặn', canh: 'Món canh', rau: 'Món rau', trang_mieng: 'Tráng miệng' };
export const ROLE_EMPTY = {
  don: 'Chưa có món đơn phù hợp trong danh mục', man: 'Chưa có món mặn phù hợp trong danh mục',
  canh: 'Chưa có món canh phù hợp trong danh mục', rau: 'Chưa có món rau (xào/luộc/gỏi) phù hợp trong danh mục',
  trang_mieng: 'Chưa có món tráng miệng phù hợp trong danh mục'
};
export const UNPRICED_LABEL = 'chưa có giá đi chợ';
/** Roles that may appear only once in one meal (balance: never two soups). */
export const SINGLE_ROLES = new Set(['canh', 'don']);
export const MAX_POSITIONS = 6;

const DESSERT = /^(che|banh flan|flan|sua chua|tau hu nuoc duong|kem|trai cay|hoa qua|rau cau)\b/;
const SOUP = /^(canh|sup|soup)\b/;
// One-bowl / one-plate dishes eaten on their own.
const SINGLE = /^(pho|bun|mi|my|hu tieu|banh|mien|chao|xoi|com|goi cuon|bot chien|lau|cao lau|nui|banh mi)\b/;
const VEG = /^(rau|goi|nom|dua|cai|bap cai|dau que|dau bap|muop|bi|mang|ca tim|su su|cu cai|kim chi)\b/;
const MAIN = /\b(kho|chien|nuong|rim|ram|xao|ran|hap|thui|cha|nem|ga|vit|bo|heo|ca|thit|tom|muc|oc|cua|trung|hot vit|dau hu|dau phu|suon|luon|ech|nam)\b/;

/** Role of a dish in a meal: entered value first, then name rules. Drinks have none. */
export function roleOf(dish) {
  if (!dish || dish.category === 'drink') return null;
  if (ROLES.includes(dish.meal_role)) return dish.meal_role;
  const n = norm(dish.name);
  if (DESSERT.test(n)) return 'trang_mieng';
  if (SOUP.test(n)) return 'canh';
  if (SINGLE.test(n)) return 'don';
  if (VEG.test(n)) return 'rau';
  if (MAIN.test(n)) return 'man';
  return 'don'; // unknown shape: eaten on its own, never forced into a tray
}

export const defaultRoles = slot => (slot === 'breakfast' ? ['don'] : ['man', 'canh', 'rau']);

let seq = 0;
export const newPos = (role, meal = null, extra = {}) => ({ pos: 'P' + Date.now().toString(36).slice(-4) + (seq++ % 1000), role, meal, ...extra });

/** Live meals of a tray (positions switched on and filled). */
export const trayMeals = tray => (tray || []).filter(p => !p.off && p.meal).map(p => p.meal);

/** Soft migration of a stored day (old shape: day.meals[slot] = one meal | null, day.skipped). */
export function legacyTray(day, slot, dishesById) {
  const m = day.meals?.[slot] || null;
  if (!m) {
    const off = (day.skipped || []).includes(slot);
    return defaultRoles(slot).map(r => newPos(r, null, off ? { off: true } : {}));
  }
  const role = roleOf(dishesById.get(m.dish_id) || { name: m.name }) || 'don';
  if (role === 'don' || slot === 'breakfast') return [newPos(role, m)];
  const roles = defaultRoles(slot);
  if (!roles.includes(role)) roles.push(role);
  return roles.map(r => newPos(r, r === role ? m : null));
}

/** Keep day.meals / day.skipped (old readers, Today, tests) in step with the trays. */
export function syncDay(day) {
  if (!day.trays) return day;
  const skipped = [];
  for (const [slot, tray] of Object.entries(day.trays)) {
    const live = (tray || []).filter(p => !p.off);
    const main = live.find(p => p.meal); // tray order: the first dish is the meal's main dish
    day.meals[slot] = main ? main.meal : null;
    if (!live.length) skipped.push(slot);
  }
  if (skipped.length) day.skipped = skipped; else delete day.skipped;
  return day;
}

/** Totals of a set of meals: known market costs only; unpriced dishes are counted, never guessed. */
export function costOf(meals) {
  let total = 0, unpriced = 0;
  for (const m of meals) { if (m.cost_vnd == null) unpriced++; else total += m.cost_vnd; }
  return { cost_vnd: total, unpriced_count: unpriced };
}
