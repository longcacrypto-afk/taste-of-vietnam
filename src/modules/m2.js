// =============================================================================
// M2 — Recipes & Cooking Mode (docs/RECIPES_COOKING.md)
//   GET  /api/v1/dishes/:id/recipe?servings=1..10&start=HH:MM&eat_at=HH:MM
//        scaled recipe (kitchen-rounded amounts, cost, step times, critical path,
//        "xong lúc" from the client's local start time, "bắt đầu lúc" for an eat-at time)
//   POST /api/v1/dishes/:id/cooked {servings}   (token, guest OK)
//        logs "đã nấu": a meal-history entry (action 'eaten', no place → feeds the M12
//        streak/badges and the 72 h cooldown) + a personal M2 'cook_log' record
//   GET  /api/v1/me/cooked                       own cook log + home-cooking streak
//   POST /api/v1/dishes/:id/recipe/ask {question, step?, servings?, quick?}  (alias /api/v1/recipes/:id/ask)
//        "💬 Hỏi Măm khi nấu" (src/services/cookAsk.js): recipe + current step + allergies/diet →
//        ≤3 sentences, post-checked by code; offline = code answer from the recipe data.
//        Same hourly LLM budget as the Măm chat (m3.js mamLlmLeft / chargeMamLlm).
// The core router keeps GET /dishes/:id and /dishes/:id/ingredients (src/api/dishRoutes.js).
// =============================================================================
import { scaleRecipe, isClock } from '../services/recipeScaler.js';
import { effectiveAllergens } from '../services/allergenLexicon.js';
import { ALLERGY_VI as ALLERGY_LABEL_VI } from '../services/cookAsk.js';
import { answerCookQuestion, MAX_QUESTION_CHARS, QUICK_ASKS } from '../services/cookAsk.js';
import { cleanQuery, redactPii } from '../services/mamAi.js';
import { mamLlmLeft, chargeMamLlm } from './m3.js';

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
  personalKinds: ['cook_log', 'dish_note'],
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
      data.allergy_conflicts = effectiveAllergens(dish).filter(t => allergies.includes(t));
      data.safe_for_user = data.allergy_conflicts.length === 0;
      return { status: 200, data };
    }

    const ask = pathname.match(/^\/api\/v1\/dishes\/([^/]+)\/recipe\/ask$/) || pathname.match(/^\/api\/v1\/recipes\/([^/]+)\/ask$/);
    if (ask && method === 'POST') {
      const quick = typeof body?.quick === 'string' ? body.quick : null;
      if (quick && !QUICK_ASKS.some(a => a.kind === quick)) return util.bad('quick không hợp lệ');
      let question = cleanQuery(body?.question ?? '').slice(0, MAX_QUESTION_CHARS + 1);
      if (!question && quick) question = QUICK_ASKS.find(a => a.kind === quick).label;
      if (!question) return util.bad('Cần câu hỏi (question)');
      if (question.length > MAX_QUESTION_CHARS) return util.bad(`Câu hỏi tối đa ${MAX_QUESTION_CHARS} ký tự`);
      const sv = body?.servings;
      if (sv !== undefined && sv !== null && !(Number.isInteger(Number(sv)) && Number(sv) >= 1 && Number(sv) <= 10)) return util.bad('Khẩu phần phải là số nguyên từ 1 đến 10');
      const st = body?.step;
      if (st !== undefined && st !== null && !(Number.isInteger(Number(st)) && Number(st) >= 1)) return util.bad('step phải là số bước (≥1)');
      const dish = await repo.getDish(decodeURIComponent(ask[1]));
      if (!dish) return util.notFound('Không tìm thấy món');
      const recipe = scaleRecipe(dish, sv == null ? null : Number(sv));
      if (!recipe.has_recipe) return { status: 409, data: { error: 'Món này chưa có công thức để Măm trả lời.', kind: 'no_recipe' } };
      const allergies = [...new Set((Array.isArray(profile?.hard_allergies) ? profile.hard_allergies : []).filter(t => typeof t === 'string'))];
      const diet = ['vegetarian', 'vegan'].includes(profile?.diet_mode) ? profile.diet_mode : null;
      const now = Date.now();
      const q = await mamLlmLeft(ms, userId, now);
      const data = await answerCookQuestion({ dish, recipe, stepNo: st == null ? null : Number(st), question: redactPii(question),
        quick, allergies, diet, llmLeft: q.left });
      if (data.llm.calls) await chargeMamLlm(ms, userId, data.llm.calls, data.llm.usage?.total_tokens || 0, now);
      if (data.llm.usage) console.log(`[MamAI] cook ask tokens=${data.llm.usage.total_tokens} ${data.llm.error || 'ok'} ${data.llm.latency_ms ?? 0}ms`);
      data.dish_id = dish.id;
      // The dish itself (declared ∪ recipe-implied allergens) against the user's allergies (allergen-fix).
      data.dish_allergy_conflicts = effectiveAllergens(dish).filter(t => allergies.includes(t));
      if (data.dish_allergy_conflicts.length) {
        const w = `⚠️ Món này có ${data.dish_allergy_conflicts.map(t => ALLERGY_LABEL_VI[t] || t).join(', ')} — thuộc nhóm bạn khai dị ứng. Măm không khuyên nấu món này cho bạn.`;
        data.warnings = [...(data.warnings || []), w];
        data.reply = `${w}\n${data.reply}`;
      }
      data.llm.rate_limit = { per_hour: q.per_hour, remaining: Math.max(0, q.left - data.llm.calls) };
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

    // Personal kitchen notes per dish (stored privately per user_id + dish_id in module_records / Postgres)
    const noteMatch = pathname.match(/^\/api\/v1\/dishes\/([^/]+)\/note$/);
    if (noteMatch && method === 'GET') {
      const dishId = decodeURIComponent(noteMatch[1]);
      if (!authUser) {
        return { status: 200, data: { dish_id: dishId, note: '', updated_at: null, signed_in: false } };
      }
      const notes = await ms.list(M, 'dish_note', { ownerId: userId });
      const found = notes.find(n => n.dish_id === dishId);
      return {
        status: 200,
        data: {
          dish_id: dishId,
          note: found?.note || '',
          updated_at: found?.updated_at || null,
          signed_in: true,
        },
      };
    }

    if (noteMatch && (method === 'PUT' || method === 'PATCH')) {
      if (!authUser) return util.unauthorized();
      const dishId = decodeURIComponent(noteMatch[1]);
      const dish = await repo.getDish(dishId);
      if (!dish) return util.notFound('Không tìm thấy món');
      const rawNote = typeof body?.note === 'string' ? body.note : '';
      const cleaned = util.cleanText(rawNote, 1000);
      const notes = await ms.list(M, 'dish_note', { ownerId: userId });
      const existing = notes.find(n => n.dish_id === dishId);
      if (!cleaned) {
        if (existing) await ms.remove(existing.id);
        return { status: 200, data: { dish_id: dishId, note: '', updated_at: null, deleted: true } };
      }
      const now = new Date().toISOString();
      if (existing) {
        await ms.update(existing.id, { note: cleaned, dish_name: dish.name, updated_at: now });
      } else {
        await ms.insert({
          module: M,
          kind: 'dish_note',
          ownerId: userId,
          data: { dish_id: dishId, dish_name: dish.name, note: cleaned, updated_at: now },
        });
      }
      return { status: 200, data: { dish_id: dishId, note: cleaned, updated_at: now, saved: true } };
    }

    return null;
  }
};
