// =============================================================================
// M2 — Recipes & Cooking Mode (docs/RECIPES_COOKING.md)
//   GET  /api/v1/dishes/:id/recipe?servings=1..10&start=HH:MM&eat_at=HH:MM
//        scaled recipe (kitchen-rounded amounts, cost, step times, critical path,
//        "xong lúc" from the client's local start time, "bắt đầu lúc" for an eat-at time)
//   POST /api/v1/dishes/:id/cooked {servings}   (token, guest OK)
//        logs "đã nấu": a meal-history entry (action 'eaten', no place → feeds the M12
//        streak/badges and the 72 h cooldown) + a personal M2 'cook_log' record
//   GET  /api/v1/me/cooked                       own cook log + home-cooking streak
// The core router keeps GET /dishes/:id and /dishes/:id/ingredients (src/api/dishRoutes.js).
// =============================================================================
import { scaleRecipe, isClock } from '../services/recipeScaler.js';

const M = 'M2';
const DAY = 86400000;
// Calendar day in Vietnam (UTC+7), like the other modules' local dates.
const vnDate = (t) => new Date(t + 7 * 3600000).toISOString().slice(0, 10);

function streak(logs, now = Date.now()) {
  const days = new Set(logs.map(l => vnDate(Date.parse(l.cooked_at))).filter(Boolean));
  let d = days.has(vnDate(now)) ? now : days.has(vnDate(now - DAY)) ? now - DAY : null;
  let n = 0;
  while (d !== null && days.has(vnDate(d))) { n++; d -= DAY; }
  return n;
}

async function homeCook(ms, userId) {
  const logs = (await ms.list(M, 'cook_log', { ownerId: userId })).sort((a, b) => String(b.cooked_at).localeCompare(String(a.cooked_at)));
  return { total: logs.length, streak_days: streak(logs), last_cooked_at: logs[0]?.cooked_at || null, items: logs.slice(0, 50) };
}

export default {
  id: M,
  personalKinds: ['cook_log'],
  async route(ctx) {
    const { repo, ms, method, pathname, searchParams, body, authUser, userId, profile, util } = ctx;

    const rec = pathname.match(/^\/api\/v1\/dishes\/([^/]+)\/recipe$/);
    if (rec && method === 'GET') {
      const raw = searchParams.get('servings');
      if (raw !== null && !/^(?:[1-9]|10)$/.test(raw)) return util.bad('Khẩu phần phải là số nguyên từ 1 đến 10');
      for (const k of ['start', 'eat_at']) {
        const v = searchParams.get(k);
        if (v !== null && !isClock(v)) return util.bad(`${k} phải có dạng HH:MM (giờ máy của bạn)`);
      }
      const dish = await repo.getDish(decodeURIComponent(rec[1]));
      if (!dish) return util.notFound('Không tìm thấy món');
      const data = scaleRecipe(dish, raw === null ? null : Number(raw), { start: searchParams.get('start'), eatAt: searchParams.get('eat_at') });
      // Hard allergies still apply here: say which of the user's allergens the dish has.
      const allergies = Array.isArray(profile?.hard_allergies) ? profile.hard_allergies : [];
      data.allergy_conflicts = (dish.allergen_tags || []).filter(t => allergies.includes(t));
      data.safe_for_user = data.allergy_conflicts.length === 0;
      return { status: 200, data };
    }

    const cooked = pathname.match(/^\/api\/v1\/dishes\/([^/]+)\/cooked$/);
    if (cooked && method === 'POST') {
      if (!authUser) return util.unauthorized();
      const dish = await repo.getDish(decodeURIComponent(cooked[1]));
      if (!dish) return util.notFound('Không tìm thấy món');
      const s = body?.servings ?? dish.base_servings ?? 2;
      if (!Number.isInteger(Number(s)) || Number(s) < 1 || Number(s) > 10) return util.bad('Khẩu phần phải là số nguyên từ 1 đến 10');
      const view = scaleRecipe(dish, Number(s));
      if (!view.has_recipe) return { status: 409, data: { error: 'Món này chưa có công thức để ghi "đã nấu".' } };
      const now = new Date().toISOString();
      const entry = { id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, dish_id: dish.id, dish_name: dish.name,
        place_id: null, place_name: null, price_vnd: view.scaled_market_cost_vnd ?? null, action: 'eaten', skip_reason: null, created_at: now };
      const historyCount = await repo.addHistory(userId, entry);
      const log = await ms.insert({ module: M, kind: 'cook_log', ownerId: userId, data: {
        dish_id: dish.id, dish_name: dish.name, servings: Number(s), cooked_at: now, history_id: entry.id,
        est_cost_vnd: view.scaled_market_cost_vnd ?? null, cost_is_estimate: view.market_cost_is_estimate,
        total_time_min: view.timing.critical_path_min, is_demo_dish: dish.is_demo === true } });
      return { status: 201, data: { recorded: entry, cook_log: log, history_count: historyCount, home_cook: await homeCook(ms, userId) } };
    }

    if (pathname === '/api/v1/me/cooked' && method === 'GET') {
      if (!authUser) return util.unauthorized();
      return { status: 200, data: await homeCook(ms, userId) };
    }
    return null;
  }
};
