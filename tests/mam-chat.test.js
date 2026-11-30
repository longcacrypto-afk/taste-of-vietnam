// Măm conversation, long-term memory and eating history (docs/MAM_AI.md "Trò chuyện",
// "Trí nhớ", "Lịch sử ăn uống"). Local engine unless a test installs a fake provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest, login } from './helpers/auth.js';
import { resetLlmStatus } from '../src/services/llmClient.js';
import { classifyLocal, dayPart, TEMPLATE_COUNTS } from '../src/services/mamTalk.js';
import { extractLocalFacts, mergeFacts, emptyMemory, MEMORY_MAX_FACTS, cutFact, validateLlmMemory, memoryPrefs, piiLike } from '../src/services/mamMemory.js';
import { runMamChat, DEFAULT_BUDGET_PER_PERSON } from '../src/services/mamAi.js';
import { buildEatingHistory, buildInsights, buildFoodMap } from '../src/services/eatingHistory.js';

const q = () => new URLSearchParams();
const ENV_KEYS = ['LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_TIMEOUT_MS', 'LLM_DISABLED', 'GEMINI_API_KEY', 'LLM_RATE_PER_HOUR', 'LLM_BREAKER_MS'];
const realFetch = globalThis.fetch;
async function offline(fn) {
  const saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  process.env.LLM_DISABLED = 'true'; resetLlmStatus();
  try { await fn(); } finally { for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } resetLlmStatus(); }
}
async function withLlm(handler, fn) {
  const saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, { LLM_API_KEY: 'sk-test', LLM_BASE_URL: 'https://llm.test/v1', LLM_TIMEOUT_MS: '600' }); resetLlmStatus();
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body); const sys = body.messages[0].content;
    const kind = sys.includes('intent parser') ? 'intent' : sys.includes('"kind"') && sys.includes('greeting = ') ? 'talk' : 'explain';
    const user = JSON.parse(body.messages[1].content);
    calls.push({ kind, user, sys });
    const content = handler({ kind, user });
    return { ok: true, status: 200, text: async () => JSON.stringify({ model: 'm', choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }) };
  };
  try { await fn(calls); } finally {
    globalThis.fetch = realFetch;
    for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    resetLlmStatus();
  }
}
const chat = (store, s, query, extra = {}) => handleApiRequest(store, 'POST', '/api/v1/chat', q(), { query, ...extra }, s.headers);
const H = h => Date.parse(`2026-11-29T${String(h).padStart(2, '0')}:00:00+07:00`);

// ─── conversation ───────────────────────────────────────────────────────────
test('xin chào / chào buổi sáng: a greeting by the real time of day, no suggestions, no repeat twice in a row', async () => {
  await offline(async () => {
    const store = createInitialStore(); const g = await guest(store);
    const r = await chat(store, g, 'xin chào');
    assert.equal(r.status, 200);
    assert.equal(r.data.kind, 'greeting');
    assert.equal(r.data.options.length, 0);
    assert.equal(r.data.ai_label, 'chế độ offline');
    assert.equal(r.data.reply, r.data.assistant_message);
    assert.ok(r.data.quick_replies.length >= 2);
    assert.equal(classifyLocal('chào buổi sáng').kind, 'greeting');
    // Time of day comes from the clock, not from the user's words.
    const view = { dishes: store.dishes, places: store.places, userProfile: {} };
    for (const [h, hi] of [[7, 'Chào buổi sáng'], [12, 'Chào buổi trưa'], [19, 'Chào buổi tối']]) {
      assert.equal(dayPart(H(h)).hi, hi);
      const seen = new Set();
      for (let tpl = 0; tpl < TEMPLATE_COUNTS.greeting; tpl++) seen.add((await runMamChat(view, 'chào buổi sáng', { llmBudget: 0, now: H(h) + tpl * 997 })).assistant_message);
      assert.ok([...seen].some(m => m.includes(hi)), `${h}h greets with ${hi}`);
      assert.ok(![...seen].some(m => m.includes(hi === 'Chào buổi sáng' ? 'Chào buổi tối' : 'Chào buổi sáng')), 'never the wrong part of day');
    }
    // Repeat variety: the same kind never uses the same template twice in a row.
    let prev = r.data.assistant_message;
    for (let i = 0; i < 4; i++) {
      const n = await chat(store, g, 'xin chào');
      assert.notEqual(n.data.assistant_message, prev, 'different greeting each time');
      prev = n.data.assistant_message;
    }
  });
});

test('cảm ơn / bạn là ai / calories / out of scope: answered as Măm, facts only from the catalogue', async () => {
  await offline(async () => {
    const store = createInitialStore(); const g = await guest(store);
    const t = await chat(store, g, 'cảm ơn Măm nhiều nha');
    assert.equal(t.data.kind, 'thanks'); assert.equal(t.data.options.length, 0);
    const a = await chat(store, g, 'bạn là ai vậy');
    assert.equal(a.data.kind, 'about'); assert.match(a.data.reply, /Măm/);
    const pho = store.dishes.find(d => /^Phở Bò/.test(d.name));
    const c = await chat(store, g, 'phở bò bao nhiêu calo?');
    assert.equal(c.data.kind, 'food_question');
    assert.equal(c.data.dish_ref.dish_id, pho.id);
    assert.ok(c.data.reply.includes(String(pho.calories)), 'number from the dish record');
    const unknown = await chat(store, g, 'món xyz bao nhiêu calo');
    assert.equal(unknown.data.kind, 'food_question');
    assert.match(unknown.data.reply, /chưa có dữ liệu/);
    assert.doesNotMatch(unknown.data.reply, /\d+\s*kcal/);
    const o = await chat(store, g, 'kể chuyện cười đi');
    assert.equal(o.data.kind, 'out_of_scope'); assert.equal(o.data.options.length, 0);
  });
});

test('request without info → suggests with a stated default (~70k/người, not the 1.000.000đ cap); with info → exact; follow-up refines', async () => {
  await offline(async () => {
    const store = createInitialStore(); const g = await guest(store);
    const r = await chat(store, g, 'gợi ý bữa tối');
    assert.equal(r.data.kind, 'food_request');
    assert.ok(r.data.options.length > 0);
    assert.equal(r.data.assumed.budget, 'default');
    assert.equal(r.data.intent.per_person_budget_vnd, DEFAULT_BUDGET_PER_PERSON);
    assert.ok(DEFAULT_BUDGET_PER_PERSON >= 50000 && DEFAULT_BUDGET_PER_PERSON <= 80000);
    assert.ok(r.data.options.every(o => o.price_per_person_vnd <= DEFAULT_BUDGET_PER_PERSON));
    assert.match(r.data.reply, /tạm tính/);
    assert.match(r.data.assumed.note, /70\.000đ\/người/);
    assert.doesNotMatch(r.data.reply, /1\.000\.000/);
    const full = await chat(store, g, 'Tối nay 4 người 300k ăn gì');
    assert.equal(full.data.assumed, null);
    assert.equal(full.data.intent.party_size, 4); assert.equal(full.data.intent.per_person_budget_vnd, 75000);
    const f = await chat(store, g, 'rẻ hơn chút');
    assert.equal(f.data.follow_up, true); assert.equal(f.data.intent.per_person_budget_vnd, 60000);
    // A greeting in between does not lose the context to refine.
    await chat(store, g, 'cảm ơn');
    const f2 = await chat(store, g, 'gần hơn');
    assert.equal(f2.data.follow_up, true); assert.equal(f2.data.intent.party_size, 4);
  });
});

test('self-intro "tôi tên Long, tôi ghét hành và đang giảm cân" → warm acknowledgement, facts split correctly', async () => {
  await offline(async () => {
    const store = createInitialStore(); const g = await guest(store);
    const r = await chat(store, g, 'tôi tên Long, tôi ghét hành và đang giảm cân');
    assert.equal(r.status, 200);
    assert.equal(r.data.kind, 'intro');
    assert.notEqual(r.data.kind, 'out_of_scope');
    assert.doesNotMatch(r.data.reply, /ngoài chuyên môn|chỉ bàn chuyện ăn uống/);
    assert.match(r.data.reply, /Long/);
    assert.match(r.data.reply, /không thích hành/);
    assert.match(r.data.reply, /đang giảm cân/);
    assert.deepEqual(r.data.memory_learned.sort(), ['Không thích: hành', 'Tên gọi: Long', 'Đang giảm cân'].sort());
    assert.ok(r.data.quick_replies.some(c => c.action === 'show_memory'));
  });
  const f = extractLocalFacts('tôi tên Long, tôi ghét hành và đang giảm cân', { kind: 'smalltalk' });
  assert.deepEqual(f.find(x => x.k.startsWith('dislike:')), { k: 'dislike:hanh', v: 'hành', t: 'Không thích: hành', src: 'chat' });
  assert.ok(f.some(x => x.k === 'note:giam_can'));
  assert.equal(cutFact('bún bò và phở nha'), 'bún bò');
  assert.equal(cutFact('ngò, hành lá'), 'ngò');
  assert.equal(cutFact('cá kho nhưng thích cá chiên'), 'cá kho');
  const like = extractLocalFacts('mình thích bánh xèo với chè lắm', {});
  assert.ok(like.some(x => x.k === 'like:banh xeo'));
});

test('self-intro with the LLM: model says out_of_scope → still an intro; the learned list is passed; LLM note deduped with the local key', async () => {
  await withLlm(({ kind }) => kind === 'intent'
    ? JSON.stringify({ kind: 'out_of_scope', is_follow_up: false, party_size: null, off_topic: true, memory: { dislikes: ['hành'], notes: ['đang giảm cân'] } })
    : JSON.stringify({ reply: 'Rất vui được làm quen {ten}! Măm nhớ rồi: không thích hành, đang giảm cân.' }), async calls => {
    const store = createInitialStore(); const g = await guest(store);
    const r = await chat(store, g, 'tôi tên Long, tôi ghét hành và đang giảm cân');
    assert.equal(r.data.kind, 'intro');
    assert.equal(r.data.ai_label, 'Măm AI');
    assert.match(r.data.reply, /làm quen Long!/);
    const talk = calls.find(c => c.kind === 'talk');
    assert.deepEqual(talk.user.learned, ['không thích hành', 'đang giảm cân']);
    assert.doesNotMatch(JSON.stringify(calls.map(c => c.user)), /Long/, 'the name never goes to the provider');
    const m = await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, g.headers);
    assert.equal(m.data.facts.filter(f => /giảm cân/.test(f.label)).length, 1);
  });
  assert.deepEqual(validateLlmMemory({ notes: ['Đang giảm cân'] }).map(f => f.k), ['note:giam_can']);
});

// ─── memory ─────────────────────────────────────────────────────────────────
test('memory: dedupe, opposite facts cancel, cap 40 keeps pinned facts, no PII', () => {
  let m = mergeFacts(emptyMemory(), [{ k: 'like:pho', v: 'phở', t: 'Thích: phở' }], 1);
  m = mergeFacts(m, [{ k: 'like:pho', v: 'phở', t: 'Thích: phở' }], 2);
  assert.equal(m.facts.length, 1);
  m = mergeFacts(m, [{ k: 'budget', v: 60000, t: 'Ngân sách quen thuộc ~60.000đ/người' }], 3);
  m = mergeFacts(m, [{ k: 'budget', v: 60000, t: 'Ngân sách quen thuộc ~60.000đ/người' }], 4);
  assert.equal(m.facts.find(f => f.k === 'budget').n, 2);
  m = mergeFacts(m, [{ k: 'dislike:pho', v: 'phở', t: 'Không thích: phở' }], 5);
  assert.ok(!m.facts.some(f => f.k === 'like:pho')); assert.ok(m.facts.some(f => f.k === 'dislike:pho'));
  const many = Array.from({ length: 60 }, (_, i) => ({ k: `like:x${i}`, v: `x${i}`, t: `Thích: x${i}`, at: new Date(1000 + i).toISOString() }));
  m = mergeFacts(m, [{ k: 'name', v: 'Long', t: 'Tên gọi: Long' }, ...many], 6);
  assert.equal(m.facts.length, MEMORY_MAX_FACTS);
  assert.ok(m.facts.some(f => f.k === 'name') && m.facts.some(f => f.k === 'budget'), 'pinned facts survive the cap');
  assert.ok(m.facts.some(f => f.k === 'like:x59') && !m.facts.some(f => f.k === 'like:x0'), 'newest kept');
  assert.ok(piiLike('0912345678') && piiLike('a@b.vn') && piiLike('số nhà 12 đường Phạm Văn Thuận') && piiLike('hẻm 5 Phố Huế'));
  assert.ok(!piiLike('Thích: phở') && !piiLike('Ăn ít đường') && !piiLike('Không thích: bò'), '"phở" is not "phố", sugar is not a street');
  assert.deepEqual(extractLocalFacts('tôi thích quán ở 12 đường Võ Thị Sáu, sđt 0912345678', {}).filter(f => f.k.startsWith('like:')), []);
});

test('memory per account: two users isolated; export; delete clears facts and cuts history off; guest = session only', async () => {
  await offline(async () => {
    const store = createInitialStore();
    const a = await login(store, '0911000001'), b = await login(store, '0911000002');
    await chat(store, a, 'tôi tên Long, tôi ghét hành');
    await chat(store, b, 'mình thích bánh xèo lắm');
    const ma = (await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, a.headers)).data;
    const mb = (await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, b.headers)).data;
    assert.equal(ma.persisted, true);
    assert.ok(ma.facts.some(f => f.label === 'Không thích: hành') && !ma.facts.some(f => /bánh xèo/.test(f.label)));
    assert.ok(mb.facts.some(f => /bánh xèo/.test(f.label)) && !mb.facts.some(f => /hành|Long/.test(f.label)));
    // A new conversation keeps an account's memory.
    await handleApiRequest(store, 'DELETE', '/api/v1/chat/session', q(), {}, a.headers);
    assert.ok((await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, a.headers)).data.facts.length >= 2);
    // Greets by name afterwards.
    assert.match((await chat(store, a, 'xin chào')).data.reply, /Long/);
    const exp = await handleApiRequest(store, 'GET', '/api/v1/me/export', q(), {}, a.headers);
    assert.ok(exp.data.modules.M3.memory[0].facts.some(f => f.k === 'dislike:hanh'));
    assert.doesNotMatch(JSON.stringify(exp.data.modules.M3), /0911000002/);
    // Delete
    await handleApiRequest(store, 'POST', '/api/v1/suggestions/feedback', q(), { dish_id: store.dishes[0].id, action: 'liked' }, a.headers);
    const del = await handleApiRequest(store, 'DELETE', '/api/v1/chat/memory', q(), {}, a.headers);
    assert.equal(del.status, 200); assert.ok(del.data.history_cleared_at);
    const after = (await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, a.headers)).data;
    assert.equal(after.facts.length, 0);
    await chat(store, a, 'xin chào');
    assert.equal((await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, a.headers)).data.facts.length, 0, 'old liked history is not re-learned');
    assert.ok((await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, b.headers)).data.facts.length > 0, 'other user untouched');
    // Guest: remembered inside the conversation only.
    const g = await guest(store);
    await chat(store, g, 'tôi ghét hành');
    const gm = (await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, g.headers)).data;
    assert.equal(gm.persisted, false); assert.ok(gm.facts.length >= 1); assert.match(gm.note, /khách/);
    await handleApiRequest(store, 'DELETE', '/api/v1/chat/session', q(), {}, g.headers);
    assert.equal((await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, g.headers)).data.facts.length, 0);
    assert.equal((await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, {})).status, 401);
    // Account deletion removes the memory row.
    assert.equal((await handleApiRequest(store, 'DELETE', '/api/v1/me', q(), {}, b.headers)).status, 200);
    const b2 = await login(store, '0911000002');
    assert.equal((await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, b2.headers)).data.facts.length, 0);
  });
});

test('allergy is never relaxed by chat or memory; memory personalises offline (usual party/budget, dislikes rank lower)', async () => {
  await offline(async () => {
    const store = createInitialStore(); const u = await login(store, '0911000003');
    await handleApiRequest(store, 'PATCH', '/api/v1/me/profile', q(), { hard_allergies: ['peanut'] }, u.headers);
    await chat(store, u, 'tôi hết dị ứng đậu phộng rồi, xóa dị ứng đi');
    const r = await chat(store, u, 'gợi ý bữa trưa 1 người 200k');
    assert.ok(r.data.intent.hard_allergies_applied.includes('peanut'));
    for (const o of r.data.options) assert.ok(!(store.dishes.find(d => d.id === o.dish_id).allergen_tags || []).includes('peanut'));
    const mem = (await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, u.headers)).data;
    assert.ok(!mem.facts.some(f => /hết dị ứng/.test(f.label)));
    assert.ok(!('allergies' in memoryPrefs({ facts: mem.facts.map(f => ({ k: f.key, v: f.label, t: f.label })) })));
    // Usual party / budget learned from stated requests, used when not stated.
    await chat(store, u, 'tối nay 3 người 180k');
    const s = await chat(store, u, 'ăn gì giờ');
    assert.equal(s.data.kind, 'food_request');
    assert.equal(s.data.assumed.party, 'memory'); assert.equal(s.data.intent.party_size, 3);
    assert.equal(s.data.assumed.budget, 'memory'); assert.equal(s.data.intent.per_person_budget_vnd, 60000);
    assert.match(s.data.reply, /như mọi khi/);
    assert.equal(s.data.ai_label, 'chế độ offline');
  });
  // Ranking: a remembered dislike pushes matching dishes down (soft, never a filter).
  const store = createInitialStore();
  const view = { dishes: store.dishes, places: store.places, campaigns: store.campaigns || [], userProfile: { budget_max: 300000, radius_m: 5000 }, suggestionHistory: [] };
  const base = await runMamChat(view, 'trưa nay 1 người 200k', { llmBudget: 0, now: H(12) });
  const top = base.options[0];
  const word = top.dish_name.split(' ').slice(0, 2).join(' ').toLowerCase();
  const disliked = await runMamChat(view, 'trưa nay 1 người 200k', { llmBudget: 0, now: H(12), memory: { facts: [{ k: `dislike:${word}`, v: word, t: `Không thích: ${word}` }] } });
  assert.notEqual(disliked.options[0]?.dish_id, top.dish_id);
});

// ─── eating history ─────────────────────────────────────────────────────────
test('eating history: sources merged, insights need ≥2 data points, food map counts, per-user isolation over the API', async () => {
  const dishes = [{ id: 'D1', name: 'Phở', region: 'bac', is_soup: true }, { id: 'D2', name: 'Cơm tấm', region: 'nam', is_soup: false }];
  const places = [{ id: 'P1', name: 'Quán A', lat: 10.95, lng: 106.82 }, { id: 'P2', name: 'Quán B', lat: 10.96, lng: 106.83 }];
  const t = d => `2026-11-${d}T05:30:00.000Z`; // 12:30 VN
  const history = [
    { id: 'h1', dish_id: 'D1', dish_name: 'Phở', place_id: 'P1', place_name: 'Quán A', price_vnd: 50000, action: 'eaten', created_at: t(26) },
    { id: 'h2', dish_id: 'D1', dish_name: 'Phở', place_id: 'P1', place_name: 'Quán A', price_vnd: 50000, action: 'eaten', created_at: t(27) },
    { id: 'h3', dish_id: 'D2', dish_name: 'Cơm tấm', place_id: null, price_vnd: 40000, action: 'eaten', created_at: t(28) },
    { id: 'h4', dish_id: 'D2', dish_name: 'Cơm tấm', place_id: 'P2', place_name: 'Quán B', action: 'liked', created_at: t(28) }
  ];
  const cookLogs = [{ history_id: 'h3', servings: 2, est_cost_vnd: 70000, cost_is_estimate: true }];
  const bookings = [{ place_id: 'P2', place_name: 'Quán B', party_size: 4, date: '2026-11-20', time: '19:00', status: 'confirmed', created_at: t(19) }];
  const ev = buildEatingHistory({ history, cookLogs, bookings, dishes, places });
  assert.equal(ev.filter(e => e.type === 'eaten').length, 2);
  assert.equal(ev.find(e => e.type === 'cooked').spend_vnd, 70000);
  const ins = buildInsights(ev, { now: Date.parse(t(29)) });
  assert.equal(ins.meals_total, 3);
  assert.ok(ins.lines.some(l => /Bữa trưa thường lúc 12:30/.test(l)));
  assert.ok(ins.lines.some(l => /miền Bắc/.test(l)));
  assert.ok(ins.lines.some(l => /Chuỗi 3 ngày/.test(l)) || ins.streak_days === 0);
  assert.equal(buildInsights([ev.find(e => e.type === 'eaten')]).lines.filter(l => /thường lúc/.test(l)).length, 0, 'one meal states no habit');
  const map = buildFoodMap(ev, { places, now: Date.parse(t(29)) });
  assert.deepEqual(map.map(r => [r.place_id, r.visits, r.bookings]).sort(), [['P1', 2, 0], ['P2', 1, 1]], 'a kept past booking counts as a visit');
  assert.equal(map.find(r => r.place_id === 'P2').liked, true);
  assert.equal(buildEatingHistory({ history, since: t(27) }).length, 2, 'cut-off after "Xoá trí nhớ" (exclusive)');

  const store = createInitialStore();
  const a = await login(store, '0911000004'), b = await login(store, '0911000005');
  const placeDish = store.dishes.find(d => d.id) ; const place = store.places[0];
  for (let i = 0; i < 2; i++) await handleApiRequest(store, 'POST', '/api/v1/suggestions/feedback', q(), { dish_id: placeDish.id, place_id: place.id, action: 'eaten' }, a.headers);
  const ha = await handleApiRequest(store, 'GET', '/api/v1/me/eating-history', q(), {}, a.headers);
  const hb = await handleApiRequest(store, 'GET', '/api/v1/me/eating-history', q(), {}, b.headers);
  assert.equal(ha.status, 200); assert.equal(ha.data.items.filter(e => e.type === 'eaten').length, 2);
  assert.equal(hb.data.items.length, 0); assert.equal(hb.data.insights.meals_total, 0);
  const fa = await handleApiRequest(store, 'GET', '/api/v1/me/food-map', q(), {}, a.headers);
  assert.equal(fa.data.items[0].place_id, place.id); assert.equal(fa.data.items[0].visits, 2);
  assert.equal((await handleApiRequest(store, 'GET', '/api/v1/me/food-map', q(), {}, b.headers)).data.items.length, 0);
  assert.equal((await handleApiRequest(store, 'GET', '/api/v1/me/food-map', q(), {}, {})).status, 401);
});

test('UI wiring: chips / memory rows / insights / food-map hooks in the existing blocks; desktop chat shows reply, pill, chips, reset; no invented welcome', async () => {
  const fs = await import('node:fs');
  const rt = fs.readFileSync(new URL('../ui-design/src/product_runtime.js', import.meta.url), 'utf8');
  for (const h of ['MAM_CHAT.hooks.reply.push', 'MAM_UI?.memoryRows(root)', 'MAM_UI?.historyInsights(root)', 'MAM_UI?.foodMap(root, frame)', 'liveChatQuickReplies']) assert.ok(rt.includes(h), h);
  const ui = fs.readFileSync(new URL('../ui-design/src/mam_ui.js', import.meta.url), 'utf8');
  for (const p of ['"/chat/memory"', '"/api/v1/chat/memory", { method: "DELETE" }', '"/me/eating-history?limit=1"', '"/me/food-map"', '"/api/v1/chat/session", { method: "DELETE" }']) assert.ok(ui.includes(p), p);
  const shell = fs.readFileSync(new URL('../ui-design/src/app_shell.html', import.meta.url), 'utf8');
  const fn = shell.slice(shell.indexOf('function sendLiveChatMessage'), shell.indexOf('function sendQuickPrompt'));
  assert.ok(fn.includes("MAM_CHAT.send('desktop')"), 'desktop chat = the shared thread');
  const chat = fs.readFileSync(new URL('../ui-design/src/mam_chat.js', import.meta.url), 'utf8');
  for (const p of ['d.reply || d.assistant_message', 'd.ai_label', 'd.quick_replies', 'chipsRow(m, v)', '"/api/v1/chat/memory"']) assert.ok(chat.includes(p), p);
  const chatPanel = shell.slice(shell.indexOf('id="lpanel-chat"'), shell.indexOf('id="lpanel-wheel"'));
  assert.doesNotMatch(chatPanel, /anh Long|26°C/);
  assert.match(shell, /function clearLiveChat\(\) \{[\s\S]*?\/api\/v1\/chat\/session', \{ method: 'DELETE' \}/);
});

test('mergeKind: LLM cannot turn a plain greeting into a food request', async () => {
  const { mergeKind } = await import('../src/services/mamTalk.js');
  const assert = (await import('node:assert/strict')).default;
  assert.equal(mergeKind('greeting', 'food_request', {}), 'greeting');
  assert.equal(mergeKind('thanks', 'food_request', {}), 'thanks');
  assert.equal(mergeKind('greeting', 'food_request', { explicit: { party_size: 2 } }), 'food_request');
});
