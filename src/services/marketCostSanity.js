// Sanity range for an ESTIMATED market cost (chi phí đi chợ) per person, by tray role
// (src/modules/m11_mam.js roleOf). A computed cost outside the range is not used: the dish stays
// "chưa có giá đi chợ" instead of showing an absurd number (e.g. Bún bò Nam Bộ 6.000đ for 2).
import { roleOf } from '../modules/m11_mam.js';

export const COVERAGE_MIN = 0.85; // share of the recipe's quantified main ingredients priced by the table
export const PER_PERSON_RANGE = {
  don: [10000, 150000], man: [8000, 150000], canh: [3000, 100000], rau: [2000, 60000], trang_mieng: [3000, 60000]
};

/** {ok, role, per_person, min, max} for a whole-recipe cost `total` that feeds `servings` people. */
export function costSanity(dish, total, servings) {
  const role = roleOf(dish) || 'don';
  const [min, max] = PER_PERSON_RANGE[role];
  const n = Number(servings) > 0 ? Number(servings) : 2;
  const per = Number(total) / n;
  return { ok: Number.isFinite(per) && per >= min && per <= max, role, per_person: Math.round(per), min, max };
}
