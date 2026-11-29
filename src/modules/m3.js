// =============================================================================
// M3 · Măm AI chat (M3-S04/S05) + history view (M3-S07) — takes over the core paths
// POST /api/v1/chat and GET /api/v1/suggestions/history (routeEarly), adds
// GET/DELETE /api/v1/chat/session. Feedback (M3-S06) stays on the core route
// POST /api/v1/suggestions/feedback; its 72 h "eaten" cooldown is the shared gate.
//
// Conversation context: one module_records row per user (kind 'chat_session',
// owner = user) with the last 6 turns (redacted text + intent + option ids) and the
// timestamps of LLM calls in the last hour (rate limit). Anonymous callers get no
// context and share one hourly LLM bucket.
// =============================================================================
import { runMamChat, MAX_TURNS, MAX_QUERY_CHARS, cleanQuery, redactPii, AI_LABELS } from '../services/mamAi.js';
import { llmHealth } from '../services/llmClient.js';
import { mergeFacts, historyFacts, publicMemory, memorySummary, emptyMemory, redactName } from '../services/mamMemory.js';
import { validateImages, llmVision, visionReply, visionAvailable, imageDailyLimit, vnDay, visionModel,
  suggestFromIngredients, ingredientsReply, VISION_OFFLINE_REPLY, VISION_FAILED_REPLY } from '../services/mamVision.js';
import { buildEatingHistory, buildFoodMap, buildInsights, loadEatingSources } from '../services/eatingHistory.js';

const HOUR = 3600000;
const perUserLimit = () => Math.max(0, Number(process.env.LLM_RATE_PER_HOUR ?? 20));
const anonLimit = () => Math.max(0, Number(process.env.LLM_ANON_RATE_PER_HOUR ?? 20));
const anonCalls = [];
const sessionId = userId => `M3-CHAT-${String(userId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80)}`;
const ACTION_LABELS = { eaten: '✓ Đã ăn', liked: 'Yêu thích', skipped: 'Bỏ qua' };
const COOLDOWN_MS = 72 * HOUR;

async function loadSession(ms, userId) {
  if (!userId) return null;
  return ms.get(sessionId(userId));
}
const memoryId = userId => `M3-MEM-${String(userId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80)}`;
// Guests (and anonymous callers) get session-only memory: kept inside the chat session,
// gone with "Cuộc trò chuyện mới" / the 30-min session. Accounts get the long-term record.
const isGuest = u => !u || u.role === 'guest' || u.guest === true || String(u.id || '').startsWith('gst-');
const stripMem = r => (r ? { facts: r.facts || [], updated_at: r.updated_at || null, history_cleared_at: r.history_cleared_at || null } : null);

async function loadMemory(ms, authUser, session) {
  if (!authUser) return null;
  if (isGuest(authUser)) return session?.memory ? { ...session.memory } : null;
  return stripMem(await ms.get(memoryId(authUser.id)));
}
async function saveMemory(ms, authUser, memory) {
  if (!authUser || isGuest(authUser) || !memory) return;
  const data = stripMem(memory);
  const cur = await ms.get(memoryId(authUser.id));
  if (cur) await ms.update(cur.id, prev => ({ ...prev, ...data, history_cleared_at: prev.history_cleared_at || data.history_cleared_at }));
  else {
    try { await ms.insert({ module: 'M3', kind: 'memory', id: memoryId(authUser.id), ownerId: authUser.id, data }); }
    catch (e) { if (e.status === 409) await ms.update(memoryId(authUser.id), prev => ({ ...prev, ...data })); else throw e; }
  }
}
async function eating(ctx, since) {
  const { repo, ms, userId } = ctx;
  const src = await loadEatingSources(repo, ms, userId);
  const [dishes, places] = await Promise.all([repo.listDishes(), repo.listPlaces()]);
  const events = buildEatingHistory({ ...src, dishes, places, since });
  return { src, events, dishes, places };
}

/** Short, PII-redacted copy of what Măm answered (thread restore across devices). */
const optionBrief = o => ({ dish_id: o.dish_id, dish_name: o.dish_name, img_key: o.img_key ?? null, category: o.category ?? null,
  place_id: o.place?.place_id ?? null, place_name: o.place?.place_name ?? null, distance_m: o.place ? Math.round(o.place.distance_m) : null,
  price_per_person_vnd: o.price_per_person_vnd ?? null, estimated_group_cost_vnd: o.estimated_group_cost_vnd ?? null,
  is_sponsored: o.is_sponsored === true, prep_minutes: o.prep_minutes ?? null });
const replyBrief = t => redactPii(String(t || '')).slice(0, 900);

async function saveTurn(ctx, session, turn, { calls = 0, tokens = 0, guestMem, reset = false, images = 0, now = Date.now() } = {}) {
  const { ms, userId } = ctx;
  const day = vnDay(now);
  const next = cur => ({
    ...(cur || {}),
    ...(guestMem ? { memory: guestMem } : {}),
    turns: [...(cur?.turns || []), turn].slice(-MAX_TURNS),
    llm_calls: [...(cur?.llm_calls || []).filter(t => now - t < HOUR), ...Array.from({ length: calls }, () => now)],
    tokens_total: (cur?.tokens_total || 0) + tokens,
    ...(images ? { image_day: day, image_count: (cur?.image_day === day ? cur.image_count || 0 : 0) + images } : {})
  });
  const base = cur => (reset ? { ...cur, turns: [], ...(guestMem !== undefined ? { memory: guestMem } : {}) } : cur);
  if (session) await ms.update(session.id, cur => next(base(cur)));
  else {
    try { await ms.insert({ module: 'M3', kind: 'chat_session', id: sessionId(userId), ownerId: userId, data: next(null) }); }
    catch (e) { if (e.status === 409) await ms.update(sessionId(userId), cur => next(cur)); else throw e; }
  }
}

async function textChat(ctx, rawQuery) {
  const { ms, userId, body } = ctx;
    ctx.store.analyticsEvents && (ctx.store.analyticsEvents.chat_query = (ctx.store.analyticsEvents.chat_query || 0) + 1);
    const now = Date.now();
    let session = await loadSession(ms, userId);
    if (body.reset === true || body.new_chat === true) session = session ? { ...session, turns: [], ...(isGuest(ctx.authUser) ? { memory: null } : {}) } : null;
    // Rate limit: LLM calls in the last hour.
    let left;
    if (userId) left = perUserLimit() - (session?.llm_calls || []).filter(t => now - t < HOUR).length;
    else {
      while (anonCalls.length && now - anonCalls[0] >= HOUR) anonCalls.shift();
      left = anonLimit() - anonCalls.length;
    }
    const budget = Math.max(0, Math.min(2, left));
    const view = await ctx.view();
    // Long-term memory (+ what the feedback history says) and habit insights.
    let memory = await loadMemory(ms, ctx.authUser, session);
    let insights = null;
    if (userId) {
      const since = memory?.history_cleared_at || null;
      const hf = historyFacts(view.suggestionHistory || [], since);
      if (hf.length) memory = mergeFacts(memory || emptyMemory(), hf, now);
      try { insights = buildInsights((await eating(ctx, since)).events, { now }); } catch { insights = null; }
    }
    const result = await runMamChat(view, rawQuery, { session, llmBudget: budget, now, memory, insights });
    const nextMemory = result.memory ? { ...result.memory, history_cleared_at: memory?.history_cleared_at || null } : memory;
    if (userId && nextMemory) await saveMemory(ms, ctx.authUser, nextMemory);
    const calls = Array.from({ length: result.llm.calls }, () => now);
    result.turn.reply = replyBrief(result.reply);
    result.turn.options = (result.options || []).slice(0, 3).map(optionBrief);
    if (!userId) anonCalls.push(...calls);
    else {
      const guestMem = isGuest(ctx.authUser) && nextMemory ? stripMem(nextMemory) : undefined;
      const next = cur => ({
        ...(guestMem ? { memory: guestMem } : {}),
        // the photo daily cap survives text turns
        ...(cur?.image_day ? { image_day: cur.image_day, image_count: cur.image_count || 0 } : {}),
        turns: [...(cur?.turns || []), result.turn].slice(-MAX_TURNS),
        llm_calls: [...(cur?.llm_calls || []).filter(t => now - t < HOUR), ...calls],
        tokens_total: (cur?.tokens_total || 0) + (result.llm.usage?.total_tokens || 0)
      });
      if (session) await ms.update(session.id, cur => next(body.reset === true || body.new_chat === true ? { ...cur, turns: [], memory: guestMem } : cur));
      else {
        try { await ms.insert({ module: 'M3', kind: 'chat_session', id: sessionId(userId), ownerId: userId, data: next(null) }); }
        catch (e) { if (e.status === 409) await ms.update(sessionId(userId), cur => next(cur)); else throw e; }
      }
    }
    if (result.llm.usage) console.log(`[MamAI] chat tokens=${result.llm.usage.total_tokens} calls=${result.llm.calls} intent=${result.llm.intent} reply=${result.llm.reply} ${result.llm.latency_ms}ms`);
    const { turn, query, memory: _m, explicit: _e, talk: _t, ...data } = result;
    data.memory_persisted = Boolean(userId && !isGuest(ctx.authUser));
    data.session_turns = userId ? Math.min(MAX_TURNS, ((session?.turns || []).length) + 1) : 0;
    data.llm.rate_limit = { per_hour: userId ? perUserLimit() : anonLimit(), remaining: Math.max(0, left - result.llm.calls) };
    return { status: result.context.valid ? 200 : 400, data };
}

/**
 * POST /chat with images: vision for signed-in users and guests (a token is required: the
 * daily cap is per account). Never stored, never logged; counts toward LLM_RATE_PER_HOUR.
 */
async function visionChat(ctx) {
  const { ms, userId, body, util } = ctx;
  const v = validateImages(body.images);
  if (!v.ok) return { status: v.status, data: { error: v.error } };
  if (!userId) return util.unauthorized();
  const now = Date.now();
  const text = cleanQuery(body.query || '');
  const reset = body.reset === true || body.new_chat === true;
  let session = await loadSession(ms, userId);
  if (reset && session) session = { ...session, turns: [] };
  const n = v.images.length;
  const base = { options: [], quick_replies: [], dish_ref: null, assumed: null, intent: null, follow_up: false, context: { valid: true }, reasons: [] };
  const limit = imageDailyLimit();
  const used = session?.image_day === vnDay(now) ? session.image_count || 0 : 0;
  if (!visionAvailable()) {
    if (text) {
      const r = await textChat(ctx, text);
      r.data.reply = r.data.assistant_message = `${VISION_OFFLINE_REPLY}\n${r.data.reply}`;
      r.data.vision = { status: 'offline' };
      return r;
    }
    return { status: 200, data: { ...base, kind: 'vision_unavailable', reply: VISION_OFFLINE_REPLY, assistant_message: VISION_OFFLINE_REPLY,
      vision: { status: 'offline' }, ai_source: 'local', ai_label: AI_LABELS.local } };
  }
  const left = perUserLimit() - (session?.llm_calls || []).filter(t => now - t < HOUR).length;
  if (left <= 0) {
    const reply = 'Giờ này Măm đã xem nhiều yêu cầu của bạn rồi. Đợi ít phút rồi gửi lại ảnh, hoặc gõ tên nguyên liệu để Măm giúp ngay nhé.';
    return { status: 429, data: { ...base, error: reply, kind: 'vision_limit', reply, assistant_message: reply, vision: { status: 'rate_limited' }, ai_source: 'local', ai_label: AI_LABELS.local } };
  }
  if (used + n > limit) {
    const reply = `Hôm nay bạn đã dùng ${used}/${limit} lượt nhận diện ảnh${used < limit ? ` (còn ${limit - used}, tin này có ${n} ảnh)` : ''}. Ngày mai Măm xem tiếp được; bây giờ bạn gõ tên nguyên liệu để Măm giúp nhé.`;
    return { status: 429, data: { ...base, error: reply, kind: 'vision_limit', reply, assistant_message: reply, vision: { status: 'daily_limit', used, limit }, ai_source: 'local', ai_label: AI_LABELS.local } };
  }
  const r = await llmVision(v.images, text ? redactPii(redactName(text)) : '');
  const view = await ctx.view();
  let out;
  if (r.ok) out = { ...base, kind: 'vision', ...visionReply(r.vision, view) };
  else out = { ...base, kind: 'vision_failed', reply: VISION_FAILED_REPLY, vision: { status: 'failed' } };
  out.assistant_message = out.reply;
  out.ai_source = 'llm'; out.ai_label = AI_LABELS.llm;
  out.llm = { vision: true, model: r.model || visionModel(), usage: r.usage || null, latency_ms: r.latency_ms ?? null, calls: 1,
    ...(r.ok ? {} : { vision_error: r.error_code }), rate_limit: { per_hour: perUserLimit(), remaining: Math.max(0, left - 1) } };
  out.images_today = { used: used + n, limit };
  // Only text facts are kept: the redacted message, the photo type and the item names (never the image).
  await saveTurn(ctx, session, { query: text ? redactPii(redactName(text)).slice(0, 200) : '[ảnh]', images: n, intent: null, exclude_dish_ids: [],
    option_dish_ids: [], talk: { kind: 'vision' }, vision_type: r.ok ? r.vision.type : null, reply: replyBrief(out.reply), source: 'llm', at: new Date(now).toISOString() },
    { calls: 1, tokens: r.usage?.total_tokens || 0, images: n, now, reset });
  console.log(`[MamAI] vision images=${n} type=${r.ok ? r.vision.type : 'error:' + r.error_code} tokens=${r.usage?.total_tokens ?? 0} ${r.latency_ms ?? 0}ms`);
  return { status: 200, data: out };
}

export default {
  id: 'M3',
  personalKinds: ['chat_session', 'memory', 'meal_note'],

  async routeEarly(ctx) {
    const { method, pathname, ms, userId, body, util, repo, searchParams } = ctx;

    if (pathname === '/api/v1/chat' && method === 'POST') {
      if (body.query !== undefined && typeof body.query !== 'string') return util.bad('query phải là chuỗi');
      if (typeof body.query === 'string' && body.query.length > 4 * MAX_QUERY_CHARS) return util.bad(`Câu hỏi tối đa ${MAX_QUERY_CHARS} ký tự`);
      if (body.images !== undefined && !(Array.isArray(body.images) && body.images.length === 0)) return visionChat(ctx);
      return textChat(ctx, body.query ?? 'Hôm nay ăn gì?');
    }

    // Confirmed photo ingredients → dishes from the catalogue only (allergy hard filter).
    if (pathname === '/api/v1/chat/ingredients' && method === 'POST') {
      const raw = Array.isArray(body.items) ? body.items : null;
      if (!raw) return util.bad('items phải là danh sách nguyên liệu');
      const names = raw.slice(0, 30).map(i => util.cleanText(typeof i === 'string' ? i : i?.name, 60)).filter(n => n.length >= 2);
      if (!names.length) return util.bad('Cần ít nhất 1 nguyên liệu');
      const res = suggestFromIngredients(await ctx.view(), names);
      return { status: 200, data: { kind: 'ingredient_dishes', reply: ingredientsReply(res), ...res, quick_replies: [],
        ai_source: 'local', ai_label: 'Dữ liệu món của Măm' } };
    }

    if (pathname === '/api/v1/chat/session' && method === 'GET') {
      const s = await loadSession(ms, userId);
      return { status: 200, data: {
        turns: (s?.turns || []).map(t => ({ query: t.query, intent: t.intent, option_dish_ids: t.option_dish_ids, source: t.source, at: t.at,
          reply: t.reply || null, options: t.options || [], kind: t.talk?.kind || null, images: t.images || 0 })),
        max_turns: MAX_TURNS, llm: { configured: llmHealth().configured, model: llmHealth().model } } };
    }
    if (pathname === '/api/v1/chat/session' && method === 'DELETE') {
      if (!userId) return util.unauthorized();
      const s = await loadSession(ms, userId);
      // A guest's memory lives in the session, so a new conversation forgets it too.
      if (s) await ms.update(s.id, cur => ({ ...cur, turns: [], ...(isGuest(ctx.authUser) ? { memory: null } : {}) }));
      return { status: 200, data: { cleared: true } };
    }

    // ── Măm memory (PDPD: view + clear; exported and deleted with the account) ──
    if (pathname === '/api/v1/chat/memory' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const session = await loadSession(ms, userId);
      const memory = await loadMemory(ms, ctx.authUser, session);
      let insights = null;
      try { insights = buildInsights((await eating(ctx, memory?.history_cleared_at || null)).events); } catch { insights = null; }
      return { status: 200, data: { persisted: !isGuest(ctx.authUser), facts: publicMemory(memory), summary: memorySummary(memory, { insights }),
        habit_lines: insights?.lines || [], updated_at: memory?.updated_at || null, history_cleared_at: memory?.history_cleared_at || null,
        note: isGuest(ctx.authUser) ? 'Tài khoản khách: Măm chỉ nhớ trong cuộc trò chuyện này.' : null } };
    }
    if (pathname === '/api/v1/chat/memory' && method === 'DELETE') {
      if (!userId) return util.unauthorized();
      const at = new Date().toISOString();
      const s = await loadSession(ms, userId);
      if (s) await ms.update(s.id, cur => ({ ...cur, turns: [], memory: null }));
      if (!isGuest(ctx.authUser)) {
        // Facts are deleted; older history is no longer read by Măm (cut-off), meal notes go.
        const cur = await ms.get(memoryId(userId));
        if (cur) await ms.update(cur.id, () => ({ facts: [], updated_at: at, history_cleared_at: at }));
        else await ms.insert({ module: 'M3', kind: 'memory', id: memoryId(userId), ownerId: userId, data: { facts: [], updated_at: at, history_cleared_at: at } });
        for (const n of await ms.list('M3', 'meal_note', { ownerId: userId })) await ms.remove(n.id);
      }
      return { status: 200, data: { cleared: true, history_cleared_at: isGuest(ctx.authUser) ? null : at } };
    }

    // ── Eating history (all sources), habit insights, personal food map ──────
    if (pathname === '/api/v1/me/eating-history' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const mem = await loadMemory(ms, ctx.authUser, await loadSession(ms, userId));
      const since = mem?.history_cleared_at || null;
      const { events } = await eating(ctx, since);
      const limit = searchParams.has('limit') ? Math.round(util.cleanNumber(searchParams.get('limit'), 1, 200, 50)) : 50;
      return { status: 200, data: { items: events.slice(0, limit), total: events.length, insights: buildInsights(events), cleared_at: since,
        sources: ['suggestion_history', 'order_redirects', 'M13 booking', 'M2 cook_log', 'M3 meal_note'] } };
    }
    if (pathname === '/api/v1/me/food-map' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const mem = await loadMemory(ms, ctx.authUser, await loadSession(ms, userId));
      const since = mem?.history_cleared_at || null;
      const { events, places } = await eating(ctx, since);
      const liked = (mem?.facts || []).filter(f => f.k.startsWith('place:')).map(f => f.v);
      const profile = ctx.profile || ctx.authUser?.profile;
      const origin = profile && Number.isFinite(Number(profile.lat)) ? { lat: Number(profile.lat), lng: Number(profile.lng) } : null;
      const items = buildFoodMap(events, { places, likedPlaceIds: liked, origin });
      return { status: 200, data: { items, center: origin, total_visits: items.reduce((a, r) => a + r.visits, 0) } };
    }

    // "Đã ăn" on a chat option: remember how many people Măm planned for (party / spend
    // context the core history row does not have), then let the core route record it.
    if (pathname === '/api/v1/suggestions/feedback' && method === 'POST' && userId && body?.action !== 'liked' && body?.action !== 'skipped') {
      const dishId = typeof body.dish_id === 'string' ? body.dish_id.slice(0, 32) : null;
      if (dishId && await repo.getDish(dishId)) {
        const s = await loadSession(ms, userId);
        const turn = [...(s?.turns || [])].reverse().find(t => (t.option_dish_ids || []).includes(dishId) && t.intent && Date.now() - Date.parse(t.at) < 6 * HOUR);
        const stated = Number(body.party_size);
        const party = Number.isInteger(stated) && stated >= 1 && stated <= 50 ? stated : turn?.intent?.party_size;
        if (party) await ms.insert({ module: 'M3', kind: 'meal_note', ownerId: userId, data: { dish_id: dishId, at: new Date().toISOString(), party_size: party, spend_vnd: null } });
      }
      return null;
    }

    // M3-S07: real history, newest first, with the dish picture and the 72 h cooldown.
    if (pathname === '/api/v1/suggestions/history' && method === 'GET') {
      const limit = searchParams.has('limit') ? Math.round(util.cleanNumber(searchParams.get('limit'), 1, 100, 50)) : 50;
      const before = searchParams.get('before');
      const all = [...await repo.listHistory(userId)].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      const rows = before ? all.filter(h => String(h.created_at) < before) : all;
      const page = rows.slice(0, limit);
      const dishes = new Map((await repo.listDishes()).map(d => [d.id, d]));
      const now = Date.now();
      const items = page.map(h => {
        const d = dishes.get(h.dish_id);
        const at = Date.parse(h.created_at);
        const cooldown = h.action === 'eaten' && Number.isFinite(at) && at + COOLDOWN_MS > now ? new Date(at + COOLDOWN_MS).toISOString() : null;
        return { ...h, img_key: d?.img_key ?? null, action_label: ACTION_LABELS[h.action] || h.action, cooldown_until: cooldown };
      });
      return { status: 200, data: { items, next_cursor: rows.length > limit ? page[page.length - 1].created_at : null } };
    }
    return null;
  }
};
