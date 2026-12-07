// "💬 Hỏi Măm khi nấu" (ui-cook, 2026-12-02): POST /api/v1/dishes/:id/recipe/ask (alias /recipes/:id/ask)
// inside Cooking Mode M2-S06/S07 — recipe + current step + allergies/diet → short answer; every
// answer is post-checked by code (allergen / diet / links / money / shops); offline = code answer from
// the recipe; same hourly LLM budget as the Măm chat. Mocked provider, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createInitialStore as baseStore } from '../src/data/seed.js';
import { applyDemoCatalog } from '../src/data/demoCatalog.js';
const createInitialStore = () => { const s = baseStore(); applyDemoCatalog(s); return s; };
import { handleApiRequest } from '../src/api/router.js';
import { guest } from './helpers/auth.js';
import { resetLlmStatus } from '../src/services/llmClient.js';
import { classifyQuestion, sanitizeAnswer, safeSubstitutes, targetIngredients, localCookAnswer, QUICK_ASKS } from '../src/services/cookAsk.js';

const q = (s = '') => new URLSearchParams(s);
const api = (store, u, m, p, body) => handleApiRequest(store, m, p, q(), body, u?.headers || {});
const ENV = ['LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_DISABLED', 'GEMINI_API_KEY', 'LLM_RATE_PER_HOUR', 'LLM_ANON_RATE_PER_HOUR', 'LLM_BREAKER_MS', 'LLM_TIMEOUT_MS'];
const realFetch = globalThis.fetch;
const completion = reply => ({ ok: true, status: 200, text: async () => JSON.stringify({ model: 'gemini-2.5-flash-lite', choices: [{ message: { content: JSON.stringify({ reply }) }, finish_reason: 'stop' }], usage: { prompt_tokens: 600, completion_tokens: 40, total_tokens: 640 } }) });

async function withLlm(handler, fn, env = {}) {
  const saved = Object.fromEntries(ENV.map(k => [k, process.env[k]]));
  for (const k of ENV) delete process.env[k];
  Object.assign(process.env, { LLM_API_KEY: 'sk-test-SECRET', LLM_BASE_URL: 'https://llm.test/v1', LLM_TIMEOUT_MS: '2000', ...env });
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
  resetLlmStatus();
  const calls = [], log = console.log;
  console.log = () => {};
  globalThis.fetch = async (url, init) => { calls.push(JSON.parse(init.body)); return handler(calls.length); };
  try { await fn(calls); }
  finally {
    console.log = log; globalThis.fetch = realFetch;
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    resetLlmStatus();
  }
}
const ASK = '/api/v1/dishes/DISH-D001/recipe/ask'; // Bún chả Hà Nội: nước mắm, dầu hào in step 1

test('cookAsk: question kinds, targets with tones ("trụng" ≠ "trứng"), compound names', () => {
  assert.equal(classifyQuestion('Thay nước mắm bằng gì?'), 'substitute');
  assert.equal(classifyQuestion('không có hành tím thì sao'), 'substitute');
  assert.equal(classifyQuestion('Lửa to hay nhỏ?'), 'heat');
  assert.equal(classifyQuestion('bước này mất bao lâu'), 'time');
  assert.equal(classifyQuestion('làm sao biết thịt chín chưa'), 'done');
  assert.equal(classifyQuestion('abc', 'heat'), 'heat');
  assert.equal(classifyQuestion('abc', 'bogus'), 'general');
  const recipe = { ingredients: [{ name: 'Gừng & Hành tím nướng' }, { name: 'Bánh phở tươi' }] };
  const step = { step: 2, title: 'Chần bánh phở', instruction: 'Trụng bánh phở qua nước sôi 15 giây.' };
  assert.deepEqual(targetIngredients(recipe, step, 'Thay nguyên liệu này bằng gì?'), ['Bánh phở']);
  assert.ok(targetIngredients(recipe, null, 'không có hành tím thì sao').includes('Hành tím'));
  assert.deepEqual(targetIngredients(recipe, null, 'thay nuoc mam'), ['nước mắm'], 'typed without tones');
  assert.equal(QUICK_ASKS.length, 4);
});

test('cookAsk: code substitutes never include the user allergy groups or break the diet', () => {
  assert.deepEqual(safeSubstitutes('nước mắm', { allergies: ['soy'] }).includes('nước tương'), false);
  assert.ok(safeSubstitutes('nước mắm', { allergies: ['soy'] }).length > 0);
  assert.ok(!safeSubstitutes('mực', { allergies: ['shrimp'] }).includes('tôm'));
  assert.ok(!safeSubstitutes('dầu ăn', { diet: 'vegetarian' }).includes('mỡ heo'));
  assert.ok(!safeSubstitutes('thịt heo', { diet: 'vegetarian' }).some(s => /thịt/.test(s)));
  assert.ok(!safeSubstitutes('nước cốt dừa', { allergies: ['dairy'] }).some(s => /sữa tươi/.test(s)));
  const l = localCookAnswer({ recipe: { ingredients: [] }, step: null, kind: 'substitute', targets: ['tôm'], allergies: ['shrimp', 'shellfish'] });
  assert.match(l.text, /Tôm: thay bằng thịt gà/);
  assert.match(l.text, /thuộc nhóm bạn dị ứng/);
  assert.doesNotMatch(l.text.replace(/^Tôm[^:]*:|\(tôm thuộc[^)]*\)/gi, ''), /\btôm\b(?! thuộc)/i);
});

test('cookAsk: sanitizeAnswer drops allergen / diet / link / money / shop sentences and warns once', () => {
  const s = sanitizeAnswer('Bạn có thể thay bằng nước mắm cá cơm. Nêm muối và chút đường cho vừa. Mua ở siêu thị gần nhà nhé. Giá khoảng 20.000đ. Xem https://x.vn/a.', { allergies: ['fish'] });
  assert.equal(s.reply, 'Nêm muối và chút đường cho vừa.');
  assert.equal(s.dropped.allergy, 1); assert.equal(s.dropped.place, 1); assert.equal(s.dropped.money, 1); assert.equal(s.dropped.link, 1);
  assert.equal(s.warnings.length, 1); assert.match(s.warnings[0], /⚠️.*cá/);
  const d = sanitizeAnswer('Thay bằng thịt ba chỉ. Thêm nấm cho ngọt.', { diet: 'vegetarian' });
  assert.equal(d.reply, 'Thêm nấm cho ngọt.'); assert.match(d.warnings[0], /chay/);
  assert.equal(sanitizeAnswer('Xào 3 phút. Đun 2 đĩa nhỏ. Hạ lửa lúc 18:30.', {}).kept, 3, 'minutes / dishes / clock are not money');
  const sw = sanitizeAnswer('Thay nước mắm bằng muối và chút đường. Thay dầu hào bằng nước tương. Không cần nước mắm.', { allergies: ['fish', 'soy', 'shellfish'] });
  assert.equal(sw.reply, 'Thay nước mắm bằng muối và chút đường.', '"thay <allergen> bằng <safe>" kept; unsafe replacement or other mention dropped');
  assert.equal(sw.dropped.allergy, 2);
  const long = sanitizeAnswer('Một câu. Hai câu. Ba câu. Bốn câu.', {});
  assert.equal(long.reply, 'Một câu. Hai câu. Ba câu.');
});

test('POST /recipe/ask: LLM answer is post-checked — allergen suggestion removed, warning added, shared budget charged', async () => {
  const store = createInitialStore(); const g = await guest(store);
  await api(store, g, 'PUT', '/api/v1/me/profile', { hard_allergies: ['fish', 'soy'], diet_mode: 'balanced' });
  await withLlm(() => completion('Bạn thay nước mắm bằng nước tương nhé. Hoặc dùng muối pha chút đường cho vừa ăn. Trộn đều rồi ướp 30 phút.'), async calls => {
    const r = await api(store, g, 'POST', ASK, { question: 'Thay nước mắm bằng gì? gọi 0912345678', step: 1, servings: 2 });
    assert.equal(r.status, 200);
    assert.equal(r.data.kind, 'cook_answer'); assert.equal(r.data.ai_source, 'llm'); assert.equal(r.data.ai_label, 'Măm AI'); assert.equal(r.data.offline, false);
    assert.doesNotMatch(r.data.answer, /nước tương/);
    assert.match(r.data.answer, /muối pha chút đường/);
    assert.equal(r.data.removed_for_safety, 1);
    assert.match(r.data.warnings[0], /đậu nành/);
    assert.equal(r.data.step.step, 1);
    assert.equal(calls.length, 1);
    const payload = JSON.parse(calls[0].messages[1].content);
    assert.deepEqual(payload.di_ung, ['cá', 'đậu nành']);
    assert.equal(payload.buoc_hien_tai.so, 1); assert.equal(payload.mon, 'Bún chả Hà Nội');
    assert.equal(payload.loai_cau_hoi, 'substitute');
    assert.doesNotMatch(calls[0].messages[1].content, /0912345678/, 'PII redacted');
    assert.match(calls[0].messages[0].content, /Không bao giờ gợi ý nguyên liệu thuộc nhóm trong "di_ung"/);
    const session = await store.moduleStore?.get?.('M3-CHAT-' + g.user.id.replace(/[^A-Za-z0-9_-]/g, '_'));
    if (session) assert.equal(session.llm_calls.length, 1, 'counted in the Măm chat hourly budget');
    assert.equal(r.data.llm.rate_limit.per_hour, 20); assert.equal(r.data.llm.rate_limit.remaining, 19);
  });
});

test('POST /recipe/ask: every sentence unsafe → code answer from the recipe (not the LLM text)', async () => {
  const store = createInitialStore(); const g = await guest(store);
  await api(store, g, 'PUT', '/api/v1/me/profile', { hard_allergies: ['fish'] });
  await withLlm(() => completion('Dùng nước mắm cá cơm. Mua ở quán Bà Tư.'), async () => {
    const r = await api(store, g, 'POST', ASK, { question: 'thay nước mắm bằng gì', step: 1 });
    assert.equal(r.data.ai_source, 'local'); assert.equal(r.data.ai_label, 'Dữ liệu công thức'); assert.equal(r.data.llm.error, 'rejected_all');
    assert.match(r.data.answer, /Nước mắm: thay bằng muối \+ chút đường/);
    assert.doesNotMatch(r.data.reply, /cá cơm|quán/);
    assert.ok(r.data.warnings.length >= 1);
  });
});

test('POST /recipe/ask: offline (LLM off) → code answers from the recipe, says offline, no provider call', async () => {
  const store = createInitialStore(); const g = await guest(store);
  await withLlm(() => completion('x'), async calls => {
    const t = await api(store, g, 'POST', ASK, { quick: 'time', step: 2 });
    assert.equal(t.status, 200); assert.equal(t.data.offline, true); assert.equal(t.data.offline_reason, 'not_configured');
    assert.equal(t.data.ai_label, 'chế độ offline'); assert.equal(t.data.question_kind, 'time');
    assert.match(t.data.answer, /^Bước 2 \(Ướp thịt\) khoảng 2 giờ chờ/);
    assert.match(t.data.reply, /Chế độ offline: Măm trả lời từ dữ liệu công thức/);
    const h = await api(store, g, 'POST', ASK, { question: 'Lửa to hay nhỏ?', step: 1 });
    assert.equal(h.data.question_kind, 'heat'); assert.match(h.data.answer, /sơ chế, chưa cần bật bếp/);
    const n = await api(store, g, 'POST', ASK, { quick: 'heat', step: 3 });
    assert.match(n.data.answer, /bước 3/i);
    const all = await api(store, g, 'POST', ASK, { question: 'món này nấu sao' });
    assert.equal(all.data.step, null); assert.match(all.data.answer, /3 bước/);
    assert.equal(calls.length, 0);
  }, { LLM_API_KEY: undefined, LLM_DISABLED: '1' });
});

test('POST /recipe/ask: shares the Măm hourly budget — over it the answer is offline (rate_limited)', async () => {
  const store = createInitialStore(); const g = await guest(store);
  await withLlm(() => completion('Lửa vừa, đảo đều tay.'), async calls => {
    const a = await api(store, g, 'POST', ASK, { quick: 'heat', step: 3 });
    assert.equal(a.data.ai_source, 'llm');
    const b = await api(store, g, 'POST', ASK, { quick: 'heat', step: 3 });
    assert.equal(b.data.offline, true); assert.equal(b.data.offline_reason, 'rate_limited');
    assert.match(b.data.reply, /đợi ít phút/);
    const chat = await api(store, g, 'POST', '/api/v1/chat', { query: 'trưa nay ăn gì 2 người 100k' });
    assert.equal(chat.data.ai_source, 'local', 'the chat sees the same used budget');
    assert.equal(calls.length, 1);
  }, { LLM_RATE_PER_HOUR: '1' });
});

test('POST /recipe/ask: validation, anonymous allowed (public like /chat), alias path, no recipe → 409', async () => {
  const store = createInitialStore(); const g = await guest(store);
  await withLlm(() => completion('x'), async () => {
    assert.equal((await api(store, g, 'POST', ASK, {})).status, 400);
    assert.equal((await api(store, g, 'POST', ASK, { question: 'x'.repeat(301) })).status, 400);
    assert.equal((await api(store, g, 'POST', ASK, { question: 'a', servings: 11 })).status, 400);
    assert.equal((await api(store, g, 'POST', ASK, { question: 'a', step: 0 })).status, 400);
    assert.equal((await api(store, g, 'POST', ASK, { quick: 'nope' })).status, 400);
    assert.equal((await api(store, g, 'POST', '/api/v1/dishes/NOPE/recipe/ask', { question: 'a' })).status, 404);
    assert.equal((await api(store, g, 'POST', '/api/v1/dishes/DISH-D043/recipe/ask', { question: 'a' })).status, 409);
    const anon = await api(store, null, 'POST', '/api/v1/recipes/DISH-D001/ask', { quick: 'time', step: 1 });
    assert.equal(anon.status, 200); assert.equal(anon.data.kind, 'cook_answer');
    assert.equal((await api(store, null, 'POST', '/api/v1/dishes/DISH-D001/cooked', {})).status, 401, 'other writes stay closed');
  }, { LLM_API_KEY: undefined, LLM_DISABLED: '1' });
});

// ── UI (ui-design/src/recipes_cooking.js) ────────────────────────────────────
const src = fs.readFileSync(new URL('../ui-design/src/recipes_cooking.js', import.meta.url), 'utf8');
function loadUi() {
  const window = {};
  const ctx = { window, navigator: {}, setInterval, clearInterval, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: { addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, visibilityState: 'visible' } };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  return window.TOV_COOK;
}
const H = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

test('UI: "💬 Hỏi Măm" box — collapsed by default, chips + input + answer when open, escaped, offline label', () => {
  const C = loadUi();
  C.askState('DISH-D001');
  const closed = C.askHtml(H);
  assert.match(closed, /data-cook-ask /); assert.match(closed, /💬 Hỏi Măm/); assert.match(closed, /aria-expanded="false"/);
  assert.doesNotMatch(closed, /data-cook-ask-chip/);
  C.ask.open = true;
  C.ask.answer = { kind: 'cook_answer', answer: '<b>Lửa nhỏ</b>', warnings: ['⚠️ bỏ một ý'], ai_label: 'chế độ offline', offline: true };
  const open = C.askHtml(H);
  for (const k of ['substitute', 'heat', 'time', 'done']) assert.match(open, new RegExp(`data-cook-ask-chip="${k}"`));
  assert.match(open, /Thay nguyên liệu này bằng gì\?/); assert.match(open, /Lửa to hay nhỏ\?/);
  assert.match(open, /data-cook-ask-input maxlength="300"/);
  assert.match(open, /&lt;b&gt;Lửa nhỏ&lt;\/b&gt;/); assert.doesNotMatch(open, /<b>Lửa nhỏ/);
  assert.match(open, /data-cook-ask-warn/); assert.match(open, /Đang offline: trả lời từ dữ liệu công thức/);
  C.askState('DISH-OTHER');
  assert.equal(C.ask.open, false, 'state resets for another dish');
});

test('UI: request body follows the chosen / active step; wiring on M2-S06 and M2-S07 (+ 💬 per step)', () => {
  const C = loadUi();
  C.askState('DISH-D001');
  assert.deepEqual(JSON.parse(JSON.stringify(C.askBody('Lửa?', 'heat'))), { question: 'Lửa?', quick: 'heat' });
  C.ask.step = 2;
  assert.equal(C.askBody('a').step, 2);
  C.ask.step = '';
  assert.equal(C.askBody('a').step, undefined, '"Cả món" = no step');
  assert.match(src, /"\/dishes\/" \+ encodeURIComponent\(dishId\) \+ "\/recipe\/ask", "POST", C\.askBody\(q, quick\)/);
  assert.match(src, /screen: "M2-S06", active: null/);
  assert.match(src, /screen: "M2-S07", active: active \? active\.step : null/);
  assert.match(src, /data-cook-ask-step-btn="\$\{a\.step\}" onclick="TOV_COOK\.askAt\(\$\{a\.step\}\)"/);
  const html = fs.readFileSync('ui-design/index.html', 'utf8');
  assert.ok(html.includes('TOV_COOK.askToggle()'), 'built bundle carries the box');
});
