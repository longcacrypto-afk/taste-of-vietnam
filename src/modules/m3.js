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
import { isFridgeIntent, fridgeChatAnswer } from '../services/fridgeChat.js';
import { fridgePicks } from './m18.js';
import { mergeFacts, historyFacts, publicMemory, memorySummary, emptyMemory, redactName } from '../services/mamMemory.js';
import { personalizationOff } from '../services/profileService.js';
import { validateImages, llmVision, visionReply, visionAvailable, imageDailyLimit, vnDay, visionModel,
  suggestFromIngredients, ingredientsReply, VISION_OFFLINE_REPLY, VISION_FAILED_REPLY } from '../services/mamVision.js';
import { buildEatingHistory, buildFoodMap, buildInsights, loadEatingSources } from '../services/eatingHistory.js';
import { computeDishPopularity } from '../services/mamPopularity.js';
import { recallBrainForQuery, recordBrainEvent, getRawBrainConfig } from '../services/aiBrainService.js';
import { idleMs, isIdle, isConversationId, isGuestConversationId, newGuestConversationId, getOwnConversation, createConversation,
  appendMessages, listConversations, pruneConversations, paginate, listRow, messagesPage, cleanTitle, LIST_PAGE, MESSAGES_PAGE,
  GUEST_MAX_CONVERSATIONS, MAX_CONVERSATIONS, MAX_AGE_DAYS } from '../services/mamConversations.js';

const HOUR = 3600000;
const perUserLimit = () => Math.max(0, Number(process.env.LLM_RATE_PER_HOUR ?? 20));
const anonLimit = () => Math.max(0, Number(process.env.LLM_ANON_RATE_PER_HOUR ?? 20));
const anonCalls = [];
const sessionId = userId => `M3-CHAT-${String(userId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80)}`;
const ACTION_LABELS = { eaten: '✓ Đã ăn', liked: 'Yêu thích', skipped: 'Bỏ qua' };
const COOLDOWN_MS = 72 * HOUR;

/**
 * Shared hourly Măm LLM budget for other Măm features (e.g. "💬 Hỏi Măm khi nấu", src/modules/m2.js):
 * signed-in users (and guests) count in their M3 chat_session llm_calls, anonymous callers in the
 * same anonymous bucket as the chat.
 */
export async function mamLlmLeft(ms, userId, now = Date.now()) {
  if (!userId) {
    while (anonCalls.length && now - anonCalls[0] >= HOUR) anonCalls.shift();
    return { left: anonLimit() - anonCalls.length, per_hour: anonLimit() };
  }
  const s = await ms.get(sessionId(userId));
  return { left: perUserLimit() - (s?.llm_calls || []).filter(t => now - t < HOUR).length, per_hour: perUserLimit() };
}
export async function chargeMamLlm(ms, userId, calls = 1, tokens = 0, now = Date.now()) {
  if (calls <= 0) return;
  const stamps = Array.from({ length: calls }, () => now);
  if (!userId) { anonCalls.push(...stamps); return; }
  const next = cur => ({ ...(cur || {}), turns: cur?.turns || [],
    llm_calls: [...(cur?.llm_calls || []).filter(t => now - t < HOUR), ...stamps], tokens_total: (cur?.tokens_total || 0) + tokens });
  const id = sessionId(userId);
  if (await ms.get(id)) { await ms.update(id, next); return; }
  try { await ms.insert({ module: 'M3', kind: 'chat_session', id, ownerId: userId, data: next(null) }); }
  catch (e) { if (e.status === 409) await ms.update(id, next); else throw e; }
}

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
  region: o.region ?? null, is_soup: o.is_soup === true, calories: o.calories ?? null,
  place_id: o.place?.place_id ?? null, place_name: o.place?.place_name ?? null, distance_m: o.place ? Math.round(o.place.distance_m) : null,
  price_per_person_vnd: o.price_per_person_vnd ?? null, estimated_group_cost_vnd: o.estimated_group_cost_vnd ?? null,
  is_sponsored: o.is_sponsored === true, prep_minutes: o.prep_minutes ?? null,
  verified_badge: o.verified_badge === true,
  image_verified: o.image_verified === true,
  ...(o.popularity ? { popularity: o.popularity } : {}),
  ...(o.is_demo === true ? { is_demo: true } : {}) });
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
    // "Đồng ý cá nhân hóa bằng AI" turned off (M1-S10): no long-term memory, no habit insights,
    // nothing new learned. Allergies/diet from the profile still apply (safety, not personalisation).
    const noPersonal = personalizationOff(ctx.profile);
    let memory = noPersonal ? null : await loadMemory(ms, ctx.authUser, session);
    let insights = null;
    if (userId && !noPersonal) {
      const since = memory?.history_cleared_at || null;
      const hf = historyFacts(view.suggestionHistory || [], since);
      if (hf.length) memory = mergeFacts(memory || emptyMemory(), hf, now);
      try { insights = buildInsights((await eating(ctx, since)).events, { now }); } catch { insights = null; }
    }
    const [popularity, brainRecall, brainCfg] = await Promise.all([
      computeDishPopularity(ctx.repo, ms),
      recallBrainForQuery(ms, rawQuery).catch(() => ({ playbooks: [], docs: [], gbrain_hits: [], prompt_block: '' })),
      getRawBrainConfig(ms).catch(() => null)
    ]);
    const autoExtractOff = brainCfg?.user_memory_policy?.auto_extract_memory === false;
    const result = await runMamChat(view, rawQuery, {
      session,
      llmBudget: budget,
      now,
      memory: autoExtractOff ? null : memory,
      insights,
      popularity,
      personalizationDisabled: noPersonal || autoExtractOff,
      brainContext: brainRecall.prompt_block || ''
    });
    if (brainRecall.playbooks.length || brainRecall.docs.length || brainRecall.gbrain_hits.length) {
      recordBrainEvent(ms, {
        eventType: 'recall_hit',
        title: cleanQuery(rawQuery).slice(0, 100),
        scope: brainRecall.playbooks[0]?.audience || brainRecall.docs[0]?.scope || 'gbrain',
        detail: `Playbooks:${brainRecall.playbooks.length} Docs:${brainRecall.docs.length} gbrain:${brainRecall.gbrain_hits.length}`
      }).catch(() => {});
    } else if (brainCfg?.runtime?.enable_chat_gap_tracking !== false && result.kind === 'food_request' && (!result.options || result.options.length === 0)) {
      recordBrainEvent(ms, {
        eventType: 'knowledge_gap',
        title: redactPii(cleanQuery(rawQuery)).slice(0, 120),
        scope: 'unanswered',
        detail: (result.reasons || []).map(x => x.code || x.message).join(', ').slice(0, 200) || 'Không tìm thấy món khớp'
      }).catch(() => {});
    }
    const nextMemory = noPersonal ? null : result.memory ? { ...result.memory, history_cleared_at: memory?.history_cleared_at || null } : memory;
    if (userId && nextMemory) await saveMemory(ms, ctx.authUser, nextMemory);
    const calls = Array.from({ length: result.llm.calls }, () => now);
    result.turn.reply = replyBrief(result.reply);
    result.turn.options = (result.options || []).slice(0, 3).map(optionBrief);
    if (!userId) anonCalls.push(...calls);
    else {
      const guestMem = isGuest(ctx.authUser) && nextMemory ? stripMem(nextMemory) : undefined;
      const next = cur => ({
        ...(cur || {}),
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
    data.memory_persisted = Boolean(userId && !isGuest(ctx.authUser) && !noPersonal);
    if (noPersonal) data.personalization_off = true;
    data.session_turns = userId ? Math.min(MAX_TURNS, ((session?.turns || []).length) + 1) : 0;
    data.llm.rate_limit = { per_hour: userId ? perUserLimit() : anonLimit(), remaining: Math.max(0, left - result.llm.calls) };
    return { status: result.context.valid ? 200 : 400, data };
}

/**
 * POST /chat "🧊 Dùng đồ trong tủ" (body.intent 'use_fridge' or a plain request): the user's M18
 * fridge → catalogue dishes (src/services/fridgeChat.js). No token: an honest note, no fridge read.
 * At most one LLM call (explanation only), counted in the same hourly LLM budget as text chat.
 */
async function fridgeChat(ctx, now) {
  const { ms, userId } = ctx;
  const signedIn = Boolean(userId);
  let session = signedIn ? await loadSession(ms, userId) : null;
  const left = signedIn ? perUserLimit() - (session?.llm_calls || []).filter(t => now - t < HOUR).length : 0;
  const picks = signedIn ? await fridgePicks(ctx, 3) : { live: [], soon: [], dishes: [], is_demo: false };
  const view = signedIn ? await ctx.view() : null;
  const catalogueNames = view ? (view.dishes || []).map(d => d.name) : [];
  const data = await fridgeChatAnswer(picks, { signedIn, catalogueNames, llmAllowed: left > 0 });
  if (signedIn && data.llm.calls) {
    const calls = [now];
    if (session) await ms.update(session.id, cur => ({ ...cur, llm_calls: [...(cur?.llm_calls || []).filter(t => now - t < HOUR), ...calls] }));
    else {
      try { await ms.insert({ module: 'M3', kind: 'chat_session', id: sessionId(userId), ownerId: userId, data: { turns: [], llm_calls: calls } }); }
      catch (e) { if (e.status !== 409) throw e; }
    }
  }
  if (data.llm.usage) console.log(`[MamAI] fridge explain tokens=${data.llm.usage.total_tokens} ${data.llm.error || 'ok'}`);
  return { status: 200, data: { ...data, memory_persisted: signedIn && !isGuest(ctx.authUser) } };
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
  const [view, popularity] = await Promise.all([ctx.view(), computeDishPopularity(ctx.repo, ms)]);
  let out;
  if (r.ok) out = { ...base, kind: 'vision', ...visionReply(r.vision, view, { popularity }) };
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

// ── Conversations (multi-thread chat) ────────────────────────────────────────
// The chat_session row keeps the ACTIVE conversation's LLM context (`turns`, last MAX_TURNS)
// + `active_conversation_id` / `active_at`; switching conversation swaps `turns`. Accounts:
// conversations + messages in M3 'conversation' rows (mamConversations.js). Guests: the
// conversations are on the device only; the server keeps `guest_ctx[localId] = {turns, at}`
// (≤ GUEST_MAX_CONVERSATIONS) so a guest's follow-ups stay inside their conversation.
async function patchSession(ms, userId, fn) {
  const s = await loadSession(ms, userId);
  if (s) return ms.update(s.id, cur => fn(cur));
  try { return await ms.insert({ module: 'M3', kind: 'chat_session', id: sessionId(userId), ownerId: userId, data: fn({}) }); }
  catch (e) { if (e.status === 409) return ms.update(sessionId(userId), cur => fn(cur)); throw e; }
}
const trimGuestCtx = ctxMap => Object.fromEntries(Object.entries(ctxMap || {}).sort((a, b) => String(b[1]?.at || '').localeCompare(String(a[1]?.at || ''))).slice(0, GUEST_MAX_CONVERSATIONS));
const convMeta = (conv, { created = false, guest = false, id } = {}) => guest
  ? { id, local: true, created }
  : { ...listRow(conv), created };

/** Swap the session's LLM context to conversation `id` (no-op when it is already active). */
async function switchContext(ms, userId, { id, guest, turns }) {
  await patchSession(ms, userId, cur => {
    if (cur.active_conversation_id === id) return cur;
    const next = { ...cur, active_conversation_id: id, turns: turns || [] };
    if (guest) {
      const g = { ...(cur.guest_ctx || {}) };
      if (cur.active_conversation_id && isGuestConversationId(cur.active_conversation_id)) g[cur.active_conversation_id] = { turns: cur.turns || [], at: cur.active_at || new Date().toISOString() };
      if (!turns) next.turns = g[id]?.turns || [];
      delete g[id];
      next.guest_ctx = trimGuestCtx(g);
    }
    return next;
  });
}

/**
 * POST /chat: which conversation this message goes to. Explicit conversation_id (own only,
 * else 404); else the active one unless it is idle > MAM_CONVERSATION_IDLE_HOURS (6 h) or a
 * reset was asked; else a new one. Returns {id, conv, created, guest} or {error}.
 */
async function activateConversation(ctx, now) {
  const { ms, userId, body, util, authUser } = ctx;
  if (!userId) return null;
  const guest = isGuest(authUser);
  // new_conversation: the client's "+ Cuộc trò chuyện mới" (keeps a guest's session memory, unlike reset)
  const reset = body.reset === true || body.new_chat === true || body.new_conversation === true;
  const session = await loadSession(ms, userId);
  const activeId = session?.active_conversation_id || null;
  const requested = body.conversation_id;
  let id = null, conv = null, created = false;
  if (requested !== undefined && requested !== null && requested !== '') {
    if (guest) {
      if (!isGuestConversationId(requested)) return { error: util.bad('conversation_id không hợp lệ') };
      id = requested;
    } else {
      conv = await getOwnConversation(ms, userId, requested);
      if (!conv) return { error: util.notFound('Không tìm thấy cuộc trò chuyện') };
      id = conv.id;
    }
  } else if (!reset && activeId) {
    if (guest) { if (isGuestConversationId(activeId) && !(session.active_at && now - Date.parse(session.active_at) > idleMs())) id = activeId; }
    else { conv = await getOwnConversation(ms, userId, activeId); if (conv && !isIdle(conv, now)) id = conv.id; else conv = null; }
  }
  if (!id) {
    created = true;
    if (guest) id = newGuestConversationId();
    else { conv = (await createConversation(ms, userId, { now })).row; id = conv.id; }
  }
  if (id !== activeId || created) await switchContext(ms, userId, { id, guest, turns: created ? [] : guest ? null : conv.turns || [] });
  return { id, conv, created, guest };
}

/** Store the exchange (accounts) / the guest's context timestamp; adds data.conversation. */
async function recordExchange(ctx, act, r, { text, images = 0, now }) {
  const { ms, userId } = ctx;
  const d = r.data || {};
  const reply = d.reply || d.assistant_message;
  const at = new Date(now).toISOString();
  const session = await loadSession(ms, userId);
  if (session?.active_conversation_id === act.id) await ms.update(session.id, cur => ({ ...cur, active_at: at }));
  if (act.guest) { d.conversation = convMeta(null, { guest: true, id: act.id, created: act.created }); return; }
  let conv = act.conv;
  if (reply) {
    conv = await appendMessages(ms, act.id, [
      { role: 'user', text: text || '', images, at },
      { role: 'assistant', text: reply, kind: d.kind, ai_label: d.ai_label, ai_source: d.ai_source, at,
        options: (d.options || []).slice(0, 3).map(optionBrief), quick_replies: d.quick_replies, vision: d.vision?.type ? d.vision : null, dish_ref: d.dish_ref,
        ...(d.kind === 'fridge_dishes' ? { suggestions: d.suggestions } : {}) }
    ], { turns: (session?.active_conversation_id === act.id ? session.turns : undefined), now, visionType: d.vision?.type || null }) || conv;
  }
  d.conversation = convMeta(conv, { created: act.created });
  d.conversation.user_message_id = conv?.next_seq ? String(conv.next_seq - 2) : null;
}

async function conversationRoutes(ctx) {
  const { method, pathname, ms, userId, body, util, searchParams, authUser } = ctx;
  if (!pathname.startsWith('/api/v1/chat/conversations')) return null;
  if (!userId) return util.unauthorized();
  const guest = isGuest(authUser);
  const now = Date.now();
  const session = await loadSession(ms, userId);
  const info = { idle_hours: idleMs() / 3600000, max_conversations: guest ? GUEST_MAX_CONVERSATIONS : MAX_CONVERSATIONS, max_age_days: guest ? null : MAX_AGE_DAYS };

  if (pathname === '/api/v1/chat/conversations') {
    if (method === 'GET') {
      if (guest) return { status: 200, data: { items: [], next_cursor: null, total: 0, local: true, active_conversation_id: session?.active_conversation_id || null, ...info } };
      await pruneConversations(ms, userId, { now });
      const limit = searchParams.has('limit') ? Math.round(util.cleanNumber(searchParams.get('limit'), 1, 50, LIST_PAGE)) : LIST_PAGE;
      const page = paginate(await listConversations(ms, userId), searchParams.get('cursor') || null, limit);
      return { status: 200, data: { ...page, local: false, active_conversation_id: session?.active_conversation_id || null, ...info } };
    }
    if (method === 'POST') {
      if (guest) {
        const id = newGuestConversationId();
        await switchContext(ms, userId, { id, guest: true, turns: [] });
        return { status: 201, data: { conversation: { id, local: true, created: true } } };
      }
      const { row, pruned } = await createConversation(ms, userId, { now, title: typeof body.title === 'string' ? body.title : null });
      await switchContext(ms, userId, { id: row.id, guest: false, turns: [] });
      return { status: 201, data: { conversation: convMeta(row, { created: true }), pruned: pruned.length } };
    }
    return null;
  }
  const m = pathname.match(/^\/api\/v1\/chat\/conversations\/([^/]+)(\/messages)?$/);
  if (!m) return null;
  const id = decodeURIComponent(m[1]);
  if (guest) {
    // Device-only conversations: the server only forgets their LLM context.
    if (method === 'DELETE' && isGuestConversationId(id)) {
      await patchSession(ms, userId, cur => {
        const g = { ...(cur.guest_ctx || {}) }; delete g[id];
        return { ...cur, guest_ctx: g, ...(cur.active_conversation_id === id ? { active_conversation_id: null, turns: [] } : {}) };
      });
      return { status: 200, data: { deleted: true, id, local: true } };
    }
    return util.notFound('Tài khoản khách: cuộc trò chuyện chỉ lưu trên máy này');
  }
  const conv = await getOwnConversation(ms, userId, id);
  if (!conv) return util.notFound('Không tìm thấy cuộc trò chuyện');
  if (m[2]) {
    if (method !== 'GET') return null;
    const limit = searchParams.has('limit') ? Math.round(util.cleanNumber(searchParams.get('limit'), 1, 100, MESSAGES_PAGE)) : MESSAGES_PAGE;
    const before = searchParams.has('before') ? Math.round(util.cleanNumber(searchParams.get('before'), 1, 1e9, 1e9)) : null;
    return { status: 200, data: { conversation: listRow(conv), ...messagesPage(conv.messages, { before, limit }) } };
  }
  if (method === 'GET') return { status: 200, data: { conversation: listRow(conv), active: session?.active_conversation_id === conv.id } };
  if (method === 'PATCH') {
    const title = cleanTitle(body.title);
    if (!title) return util.bad('Tên cuộc trò chuyện không được để trống');
    const row = await ms.update(conv.id, cur => ({ ...cur, title, title_source: 'user' }));
    return { status: 200, data: { conversation: listRow(row) } };
  }
  if (method === 'DELETE') {
    await ms.remove(conv.id);
    if (session?.active_conversation_id === conv.id) await ms.update(session.id, cur => ({ ...cur, active_conversation_id: null, turns: [] }));
    return { status: 200, data: { deleted: true, id: conv.id } };
  }
  return null;
}

export default {
  id: 'M3',
  personalKinds: ['chat_session', 'memory', 'meal_note', 'conversation'],

  async routeEarly(ctx) {
    const { method, pathname, ms, userId, body, util, repo, searchParams } = ctx;

    if (pathname === '/api/v1/chat' && method === 'POST') {
      if (body.query !== undefined && typeof body.query !== 'string') return util.bad('query phải là chuỗi');
      if (typeof body.query === 'string' && body.query.length > 4 * MAX_QUERY_CHARS) return util.bad(`Câu hỏi tối đa ${MAX_QUERY_CHARS} ký tự`);
      const withImages = body.images !== undefined && !(Array.isArray(body.images) && body.images.length === 0);
      if (withImages) { const v = validateImages(body.images); if (!v.ok) return { status: v.status, data: { error: v.error } }; }
      const now = Date.now();
      const act = await activateConversation(ctx, now);
      if (act?.error) return act.error;
      const r = withImages ? await visionChat(ctx) : isFridgeIntent(body) ? await fridgeChat(ctx, now) : await textChat(ctx, body.query ?? 'Hôm nay ăn gì?');
      if (act && r?.data && (r.status === 200 || r.data.kind === 'vision_limit')) {
        await recordExchange(ctx, act, r, { text: typeof body.query === 'string' ? cleanQuery(body.query) : (withImages ? '' : 'Hôm nay ăn gì?'),
          images: withImages ? body.images.length : 0, now });
      }
      return r;
    }

    const conv = await conversationRoutes(ctx);
    if (conv) return conv;

    // Confirmed photo ingredients → dishes from the catalogue only (allergy hard filter).
    if (pathname === '/api/v1/chat/ingredients' && method === 'POST') {
      const raw = Array.isArray(body.items) ? body.items : null;
      if (!raw) return util.bad('items phải là danh sách nguyên liệu');
      const names = raw.slice(0, 30).map(i => util.cleanText(typeof i === 'string' ? i : (i?.name_vi || i?.name), 60)).filter(n => n.length >= 2);
      if (!names.length) return util.bad('Cần ít nhất 1 nguyên liệu');
      const [view, popularity] = await Promise.all([ctx.view(), computeDishPopularity(repo, ms)]);
      const res = suggestFromIngredients(view, names, { popularity });
      const qr = res.suggestions.length >= 2
        ? [
            { label: 'So sánh các món này', query: 'So sánh các món vừa gợi ý giúp mình chọn với' },
            { label: `Cách nấu ${res.suggestions[0].dish_name}`, query: `Cách nấu ${res.suggestions[0].dish_name}` },
          ]
        : res.suggestions.length === 1
          ? [{ label: `Cách nấu ${res.suggestions[0].dish_name}`, query: `Cách nấu ${res.suggestions[0].dish_name}` }]
          : [];
      const data = { kind: 'ingredient_dishes', reply: ingredientsReply(res), ...res, quick_replies: qr, ai_source: 'local', ai_label: 'Dữ liệu món của Măm' };
      // Save suggested dish IDs in session turns so immediate follow-up Q&A ("món 1 nấu sao?") works!
      if (userId && res.suggestions.length > 0) {
        const s = await loadSession(ms, userId);
        await saveTurn(ctx, s, {
          query: `[xác nhận ${names.length} nguyên liệu]`,
          intent: null,
          exclude_dish_ids: [],
          option_dish_ids: res.suggestions.map(x => x.dish_id),
          talk: { kind: 'ingredient_dishes' },
          reply: replyBrief(data.reply),
          source: 'local',
          at: new Date().toISOString()
        });
      }
      // Kept in the conversation the photo was in (accounts; guests keep it on the device).
      const own = body.conversation_id && !isGuest(ctx.authUser) ? await getOwnConversation(ms, userId, body.conversation_id) : null;
      if (body.conversation_id && !isGuest(ctx.authUser) && !own) return util.notFound('Không tìm thấy cuộc trò chuyện');
      if (own) {
        const row = await appendMessages(ms, own.id, [{ role: 'assistant', kind: 'ingredient_dishes', text: data.reply, ai_label: data.ai_label, ai_source: 'local', suggestions: res.suggestions, quick_replies: qr }]);
        data.conversation = listRow(row);
      }
      return { status: 200, data };
    }

    if (pathname === '/api/v1/chat/session' && method === 'GET') {
      const s = await loadSession(ms, userId);
      return { status: 200, data: {
        turns: (s?.turns || []).map(t => ({ query: t.query, intent: t.intent, option_dish_ids: t.option_dish_ids, source: t.source, at: t.at,
          reply: t.reply || null, options: t.options || [], kind: t.talk?.kind || null, images: t.images || 0 })),
        conversation_id: s?.active_conversation_id || null, max_turns: MAX_TURNS, llm: { configured: llmHealth().configured, model: llmHealth().model } } };
    }
    if (pathname === '/api/v1/chat/session' && method === 'DELETE') {
      if (!userId) return util.unauthorized();
      const s = await loadSession(ms, userId);
      // A guest's memory lives in the session, so a new conversation forgets it too.
      // The conversation itself stays in the history; the next message starts a new one.
      if (s) await ms.update(s.id, cur => ({ ...cur, turns: [], active_conversation_id: null, ...(isGuest(ctx.authUser) ? { memory: null } : {}) }));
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
        personalization_off: personalizationOff(ctx.profile),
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
    const memOne = pathname.match(/^\/api\/v1\/chat\/memory\/([^/]+)$/);
    if (memOne && method === 'DELETE') {
      if (!userId) return util.unauthorized();
      const targetKey = decodeURIComponent(memOne[1]);
      const at = new Date().toISOString();
      if (isGuest(ctx.authUser)) {
        const s = await loadSession(ms, userId);
        if (s?.memory?.facts) {
          await ms.update(s.id, cur => ({ ...cur, memory: { ...(cur.memory || {}), facts: (cur.memory?.facts || []).filter(f => f.k !== targetKey), updated_at: at } }));
        }
        return { status: 200, data: { removed: targetKey } };
      }
      const cur = await ms.get(memoryId(userId));
      if (cur) {
        const nextFacts = (cur.facts || []).filter(f => f.k !== targetKey);
        await ms.update(cur.id, prev => ({ ...prev, facts: nextFacts, updated_at: at }));
      }
      return { status: 200, data: { removed: targetKey } };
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
