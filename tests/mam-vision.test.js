// Măm photo recognition (POST /api/v1/chat with images, POST /api/v1/chat/ingredients) with a
// mocked OpenAI-compatible vision provider. No network. Images are never stored or logged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest } from './helpers/auth.js';
import { resetLlmStatus } from '../src/services/llmClient.js';
import { parseVisionJson, validateVision, validateImages, matchCatalogueDish, suggestFromIngredients, MAX_IMAGE_BYTES } from '../src/services/mamVision.js';
import { allergensForIngredient } from '../src/services/allergenLexicon.js';

const q = () => new URLSearchParams();
const ENV = ['LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_VISION_MODEL', 'LLM_TIMEOUT_MS', 'LLM_VISION_TIMEOUT_MS', 'LLM_DISABLED', 'GEMINI_API_KEY', 'LLM_RATE_PER_HOUR', 'MAM_IMAGE_DAILY_LIMIT', 'LLM_BREAKER_MS'];
const realFetch = globalThis.fetch;
const JPEG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46]), Buffer.alloc(200, 7)]).toString('base64');
const PNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.alloc(200, 1)]).toString('base64');
const completion = (content, usage = { prompt_tokens: 1290, completion_tokens: 110, total_tokens: 1400 }) => ({ ok: true, status: 200,
  text: async () => JSON.stringify({ model: 'gemini-2.5-flash-lite', choices: [{ message: { content }, finish_reason: 'stop' }], usage }) });
const INGREDIENTS = JSON.stringify({ type: 'ingredients', items: [{ name_vi: 'Cà chua', qty_estimate: 4, unit: 'quả' }, { name_vi: 'Thịt bò', qty_estimate: 300, unit: 'g' },
  { name_vi: 'Cá lóc', qty_estimate: 1, unit: 'con' }, { name_vi: 'Trứng gà', qty_estimate: 6, unit: 'quả', confidence: 0.2 }], dish_guess: null, summary_vi: 'Nguyên liệu trên bàn', confidence: 0.99 });

/** Configured fake provider; calls[] = request bodies. Captures console.log lines too. */
async function withVision(handler, fn, env = {}) {
  const saved = Object.fromEntries(ENV.map(k => [k, process.env[k]]));
  for (const k of ENV) delete process.env[k];
  Object.assign(process.env, { LLM_API_KEY: 'sk-test-SECRET', LLM_BASE_URL: 'https://llm.test/v1', LLM_TIMEOUT_MS: '600', LLM_VISION_TIMEOUT_MS: '2000', ...env });
  resetLlmStatus();
  const calls = [], logs = [];
  const log = console.log;
  console.log = (...a) => { logs.push(a.join(' ')); };
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    const vision = Array.isArray(body.messages[1].content);
    calls.push({ url, body, vision });
    return handler({ body, vision, n: calls.length });
  };
  try { await fn(calls, logs); }
  finally {
    console.log = log;
    globalThis.fetch = realFetch;
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    resetLlmStatus();
  }
}
const chat = (store, g, body) => handleApiRequest(store, 'POST', '/api/v1/chat', q(), body, g?.headers || {});
const setAllergies = (store, g, hard_allergies) => handleApiRequest(store, 'PUT', '/api/v1/me/profile', q(), { hard_allergies }, g.headers);
const noImageData = (store) => { const s = JSON.stringify(store, (k, v) => (k === 'dishes' || k === 'places' ? undefined : v)); return !/base64|data:image|\/9j\/|iVBOR/.test(s); };

test('validateImages: data URL only, jpeg/png/webp with matching magic bytes, ≤3, ≤1.5 MB', () => {
  assert.equal(validateImages([JPEG, PNG]).ok, true);
  assert.equal(validateImages([]).ok, true);
  assert.equal(validateImages('x').status, 400);
  assert.equal(validateImages([JPEG, JPEG, JPEG, JPEG]).status, 400);
  assert.equal(validateImages(['data:image/gif;base64,R0lGODlhAQABAAAAACw=']).status, 415);
  assert.equal(validateImages(['https://example.com/a.jpg']).status, 415);
  assert.equal(validateImages(['data:image/jpeg;base64,' + Buffer.alloc(200, 1).toString('base64')]).status, 415, 'mime must match the bytes');
  assert.equal(validateImages([PNG.replace('image/png', 'image/jpeg')]).status, 415);
  const big = 'data:image/jpeg;base64,/9j/4AAQ' + 'A'.repeat(Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 8);
  assert.equal(validateImages([big]).status, 413);
});

test('parseVisionJson/validateVision: fences + raw newlines inside strings survive; schema enforced; confidence ignored', () => {
  const raw = '```json\n{"type":"fridge","items":[{"name_vi":"Cà\nchua","qty_estimate":"4","unit":"quả","confidence":0.1},{"name_vi":"Phở 45k"},{"name_vi":"cà chua"},{"name_vi":"<b>Hành</b>","qty_estimate":true,"unit":"rổ"}],"dish_guess":"x","summary_vi":"Tủ\tlạnh có rau","confidence":0.99}\n```';
  const v = validateVision(parseVisionJson(raw));
  assert.equal(v.type, 'fridge');
  assert.deepEqual(v.items.map(i => i.name_vi), ['Cà chua', 'Hành'], 'deduped, tags stripped');
  assert.equal(v.items[0].qty_estimate, 4); assert.equal(v.items[0].unit, 'quả');
  assert.equal(v.items[1].qty_estimate, null); assert.equal(v.items[1].unit, null, 'unknown unit dropped');
  assert.ok(!v.items.some(i => /45k/.test(i.name_vi)), 'no prices in item names');
  assert.equal(v.dish_guess, null, 'dish_guess only for dish photos');
  assert.ok(!('confidence' in v) && !('confidence' in v.items[0]));
  assert.equal(validateVision({ type: 'selfie', items: [] }).type, 'other');
  assert.equal(validateVision('not json at all'), null);
  assert.equal(validateVision({ hello: 1 }), null);
  assert.equal(validateVision({ type: 'other', summary_vi: 'Hóa đơn 120.000đ ở 12 Lê Lợi' }).summary, null, 'money in the summary is dropped');
});

test('ingredients photo → editable list (allergy marked, nothing auto-dropped); vision request = image_url parts, LLM_VISION_MODEL, no user data', async () => {
  await withVision(() => completion(INGREDIENTS), async (calls, logs) => {
    const store = createInitialStore(); const g = await guest(store);
    await setAllergies(store, g, ['fish']);
    const r = await chat(store, g, { query: 'Nấu gì với mấy thứ này? sđt 0912345678', images: [JPEG, PNG] });
    assert.equal(r.status, 200);
    assert.equal(r.data.kind, 'vision'); assert.equal(r.data.ai_label, 'Măm AI');
    assert.equal(r.data.vision.type, 'ingredients'); assert.equal(r.data.vision.needs_confirm, true);
    assert.deepEqual(r.data.vision.items.map(i => i.name_vi), ['Cà chua', 'Thịt bò', 'Cá lóc', 'Trứng gà']);
    assert.deepEqual(r.data.vision.items.find(i => i.name_vi === 'Cá lóc').allergy, ['cá']);
    assert.match(r.data.reply, /Xác nhận/); assert.match(r.data.reply, /Cá lóc \(cá\)/);
    assert.deepEqual(r.data.options, [], 'no dish suggested before confirmation');
    assert.equal(calls.length, 1);
    const b = calls[0].body;
    assert.equal(b.model, 'gemini-2.5-flash-lite');
    assert.deepEqual(b.response_format, { type: 'json_object' });
    const parts = b.messages[1].content;
    assert.deepEqual(parts.slice(1).map(p => p.type), ['image_url', 'image_url']);
    assert.equal(parts[1].image_url.url, JPEG);
    const meta = JSON.parse(parts[0].text);
    assert.equal(meta.image_count, 2); assert.doesNotMatch(meta.user_message, /0912345678/, 'PII redacted');
    assert.doesNotMatch(JSON.stringify(meta), new RegExp(g.user.id));
    assert.equal(r.data.images_today.used, 2);
    assert.ok(noImageData(store), 'no image bytes in the store');
    assert.ok(logs.some(l => /\[MamAI\] vision images=2 type=ingredients tokens=1400/.test(l)));
    assert.ok(logs.every(l => !/base64|\/9j\//.test(l)), 'images never logged');
    const s = await handleApiRequest(store, 'GET', '/api/v1/chat/session', q(), {}, g.headers);
    const t = s.data.turns.at(-1);
    assert.equal(t.images, 2); assert.equal(t.kind, 'vision'); assert.match(t.reply, /Xác nhận/);
    assert.doesNotMatch(JSON.stringify(s.data), /base64|data:image/);
  }, { LLM_MODEL: 'some-text-model' });
});

test('LLM_VISION_MODEL picks the vision model; broken JSON → honest "chưa đọc được"; raw newlines in JSON still parse', async () => {
  await withVision(({ n }) => completion(n === 1 ? '{"type": "ingredients", "items": [ oops' : '{"type":"dish","items":[],"dish_guess":"Phở\nbò","summary_vi":"Một tô\nphở"}'), async calls => {
    const store = createInitialStore(); const g = await guest(store);
    const bad = await chat(store, g, { images: [JPEG] });
    assert.equal(bad.status, 200); assert.equal(bad.data.kind, 'vision_failed');
    assert.match(bad.data.reply, /chưa đọc được ảnh/); assert.equal(bad.data.llm.vision_error, 'invalid_json');
    assert.equal(calls[0].body.model, 'gpt-vision-x');
    const ok = await chat(store, g, { images: [JPEG] });
    assert.equal(ok.data.kind, 'vision'); assert.equal(ok.data.vision.type, 'dish');
    assert.equal(ok.data.dish_ref.dish_id, 'DISH-101', 'matched to the catalogue');
  }, { LLM_VISION_MODEL: 'gpt-vision-x' });
});

test('dish photo: calories only from the dish record; unknown dish → not sure, no number', async () => {
  const store = createInitialStore();
  const pho = store.dishes.find(d => d.id === 'DISH-101');
  await withVision(({ n }) => completion(JSON.stringify(n === 1 ? { type: 'dish', items: [], dish_guess: 'phở bò', summary_vi: 'Tô phở', kcal: 999 } : { type: 'dish', items: [], dish_guess: 'Pizza hải sản', summary_vi: 'Bánh pizza' })), async () => {
    const g = await guest(store);
    const a = await chat(store, g, { query: 'món này bao nhiêu calo', images: [JPEG] });
    assert.equal(a.data.dish_ref.dish_id, pho.id);
    assert.match(a.data.reply, new RegExp(`${pho.calories} kcal`)); assert.doesNotMatch(a.data.reply, /999/);
    assert.ok(a.data.quick_replies.some(c => c.action === 'open_dish' && c.dish_id === pho.id));
    const b = await chat(store, g, { images: [JPEG] });
    assert.equal(b.data.dish_ref, null);
    assert.match(b.data.reply, /không chắc/); assert.doesNotMatch(b.data.reply, /kcal/);
  });
});

test('menu / receipt / other: short honest reply, no prices or places invented', async () => {
  const answers = [
    { type: 'menu', items: [{ name_vi: 'Phở bò tái' }, { name_vi: 'Bún chả 45.000đ' }], summary_vi: 'Thực đơn quán Phở Hùng 12 Lê Lợi' },
    { type: 'receipt', items: [{ name_vi: 'Sữa tươi' }], summary_vi: 'Hóa đơn siêu thị 250k' },
    { type: 'other', items: [{ name_vi: 'Xe máy' }], summary_vi: 'Một chiếc xe máy' }];
  await withVision(({ n }) => completion(JSON.stringify(answers[n - 1])), async () => {
    const store = createInitialStore(); const g = await guest(store);
    const menu = await chat(store, g, { images: [JPEG] });
    assert.match(menu.data.reply, /thực đơn/); assert.match(menu.data.reply, /không đọc giá/);
    assert.doesNotMatch(menu.data.reply, /45\.000|Lê Lợi|Phở Hùng/);
    const rec = await chat(store, g, { images: [JPEG] });
    assert.match(rec.data.reply, /hóa đơn/); assert.doesNotMatch(rec.data.reply, /250k/);
    const other = await chat(store, g, { images: [JPEG] });
    assert.match(other.data.reply, /không phải đồ ăn/);
    for (const r of [menu, rec, other]) assert.deepEqual(r.data.options, []);
  });
});

test('invalid input rejected before any LLM call: oversize 413, mime 415, >3 images 400, anonymous 401', async () => {
  await withVision(() => completion(INGREDIENTS), async calls => {
    const store = createInitialStore(); const g = await guest(store);
    const big = 'data:image/jpeg;base64,/9j/4AAQ' + 'A'.repeat(2.1e6);
    assert.equal((await chat(store, g, { images: [big] })).status, 413);
    assert.equal((await chat(store, g, { images: ['data:image/svg+xml;base64,PHN2Zz4='] })).status, 415);
    assert.equal((await chat(store, g, { images: [JPEG, JPEG, JPEG, JPEG] })).status, 400);
    assert.equal((await chat(store, g, { images: 'x' })).status, 400);
    assert.equal((await chat(store, null, { images: [JPEG] })).status, 401);
    assert.equal(calls.length, 0);
    assert.equal((await chat(store, g, { query: 'xin chào', images: [] })).data.kind === 'vision', false, 'empty images = plain text chat');
  });
});

test('daily cap MAM_IMAGE_DAILY_LIMIT per account (survives text turns) and the hourly LLM limit', async () => {
  await withVision(({ vision }) => vision ? completion(INGREDIENTS) : { ok: false, status: 503, text: async () => '{}' }, async calls => {
    const store = createInitialStore(); const g = await guest(store); const other = await guest(store);
    assert.equal((await chat(store, g, { images: [JPEG, JPEG] })).status, 200);
    await chat(store, g, { query: 'cảm ơn' });
    const over = await chat(store, g, { images: [JPEG, JPEG] });
    assert.equal(over.status, 429); assert.equal(over.data.kind, 'vision_limit');
    assert.match(over.data.reply, /2\/3 lượt/);
    assert.equal(over.data.vision.status, 'daily_limit');
    assert.equal((await chat(store, g, { images: [JPEG] })).status, 200, 'one image still fits');
    assert.equal((await chat(store, g, { images: [JPEG] })).status, 429);
    assert.equal((await chat(store, other, { images: [JPEG] })).status, 200, 'per account');
    assert.equal(calls.filter(c => c.vision).length, 3);
  }, { MAM_IMAGE_DAILY_LIMIT: '3' });
  await withVision(() => completion(INGREDIENTS), async calls => {
    const store = createInitialStore(); const g = await guest(store);
    assert.equal((await chat(store, g, { images: [JPEG] })).status, 200);
    const r = await chat(store, g, { images: [JPEG] });
    assert.equal(r.status, 429); assert.equal(r.data.vision.status, 'rate_limited');
    assert.equal(calls.length, 1, 'counts toward LLM_RATE_PER_HOUR');
  }, { LLM_RATE_PER_HOUR: '1' });
});

test('no LLM configured → honest "cần Măm AI trực tuyến", no fake detection; text with the photo still answered locally', async () => {
  await withVision(() => { throw new Error('must not call'); }, async calls => {
    const store = createInitialStore(); const g = await guest(store);
    const r = await chat(store, g, { images: [JPEG] });
    assert.equal(r.status, 200); assert.equal(r.data.kind, 'vision_unavailable');
    assert.match(r.data.reply, /cần Măm AI trực tuyến/);
    assert.equal(r.data.vision.items, undefined);
    const t = await chat(store, g, { query: 'tối nay 2 người 100k', images: [JPEG] });
    assert.match(t.data.reply, /^Nhận diện ảnh cần Măm AI trực tuyến/);
    assert.ok(t.data.options.length > 0, 'the text part still gets real options');
    assert.equal(calls.length, 0);
  }, { LLM_DISABLED: 'true' });
});

test('confirmed ingredients → catalogue dishes only, ranked by coverage with "thiếu", allergy hard filter, never drinks', async () => {
  const store = createInitialStore(); const g = await guest(store);
  store.dishes.push({ id: 'DISH-T-DRINK', name: 'Sinh tố cà chua', category: 'drink', meal_slots: ['breakfast', 'lunch', 'dinner', 'snack'], ref_price: 20000,
    calories: 100, spice_level: 0, allergen_tags: [], diet_flags: [], tags: [], ingredients: [{ name: 'Cà chua' }], steps: [{ text: 'xay' }], base_servings: 1 });
  const ids = new Set(store.dishes.map(d => d.id));
  const items = ['Cà chua', 'Thịt bò', 'Cá lóc', 'Trứng gà'];
  const r = await handleApiRequest(store, 'POST', '/api/v1/chat/ingredients', q(), { items }, g.headers);
  assert.equal(r.status, 200); assert.equal(r.data.kind, 'ingredient_dishes');
  assert.ok(r.data.suggestions.length > 0);
  for (const s of r.data.suggestions) {
    assert.ok(ids.has(s.dish_id), 'catalogue dish'); assert.notEqual(s.dish_id, 'DISH-T-DRINK');
    assert.ok(s.matched.length >= 1); assert.equal(s.coverage_pct, Math.round(s.matched.length / (s.matched.length + s.missing_count) * 100));
  }
  const pct = r.data.suggestions.map(s => s.coverage_pct);
  assert.deepEqual(pct, [...pct].sort((a, b) => b - a), 'ranked by coverage');
  assert.match(r.data.reply, /thiếu:/);
  const fishy = r.data.suggestions.find(s => store.dishes.find(d => d.id === s.dish_id).allergen_tags.includes('fish'));
  assert.ok(fishy, 'precondition: a fish dish is suggested without the allergy');
  await setAllergies(store, g, ['fish']);
  const safe = await handleApiRequest(store, 'POST', '/api/v1/chat/ingredients', q(), { items }, g.headers);
  for (const s of safe.data.suggestions) {
    const d = store.dishes.find(x => x.id === s.dish_id);
    assert.ok(!d.allergen_tags.includes('fish'), s.dish_id);
    assert.ok(!d.ingredients.some(i => allergensForIngredient(i.name.toLowerCase()).includes('fish')), `${s.dish_id} ingredient-level`);
  }
  assert.match(safe.data.reply, /Đã loại món có cá/);
  assert.deepEqual(safe.data.applied_allergies, [{ tag: 'fish', label: 'cá' }]);
  assert.equal((await handleApiRequest(store, 'POST', '/api/v1/chat/ingredients', q(), { items: [] }, g.headers)).status, 400);
  assert.equal((await handleApiRequest(store, 'POST', '/api/v1/chat/ingredients', q(), { items: 'x' }, g.headers)).status, 400);
  const none = await handleApiRequest(store, 'POST', '/api/v1/chat/ingredients', q(), { items: ['Sỏi đá'] }, g.headers);
  assert.equal(none.data.suggestions.length, 0); assert.match(none.data.reply, /chưa thấy món nào/);
});

test('matchCatalogueDish never invents: exact / contained names only', () => {
  const store = createInitialStore();
  assert.equal(matchCatalogueDish('Phở bò', store.dishes)?.id, 'DISH-101');
  assert.equal(matchCatalogueDish('Pizza', store.dishes), null);
  assert.equal(matchCatalogueDish('bò', store.dishes), null, 'a single generic word is not a dish');
  const r = suggestFromIngredients({ ...store, userProfile: {} }, ['Sỏi']);
  assert.deepEqual(r.suggestions, []);
});
