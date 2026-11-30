// M18-S01 "Chụp tủ lạnh / ảnh nguyên liệu": POST /api/v1/fridge/photo (≤4 images, shared daily
// cap with the chat) → editable rows; nothing (no image, no item) is stored until the user confirms
// and the UI posts each row to /fridge/inventory. Mocked vision provider, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest } from './helpers/auth.js';
import { resetLlmStatus } from '../src/services/llmClient.js';
import { parseVisionJson, validateVision, fridgeItemsFromVision, mapFridgeItem, lookupIngredient } from '../src/services/mamVision.js';

const q = (s = '') => new URLSearchParams(s);
const ENV = ['LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_VISION_MODEL', 'LLM_TIMEOUT_MS', 'LLM_VISION_TIMEOUT_MS', 'LLM_DISABLED', 'GEMINI_API_KEY', 'LLM_RATE_PER_HOUR', 'MAM_IMAGE_DAILY_LIMIT', 'LLM_BREAKER_MS'];
const realFetch = globalThis.fetch;
const JPEG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46]), Buffer.alloc(200, 7)]).toString('base64');
// Raw newline inside a string value + code fence: must survive the parse.
const FRIDGE = '```json\n{"type":"fridge","items":[{"name_vi":"Cà\nchua","qty_estimate":4,"unit":"quả"},{"name_vi":"Tôm sú","qty_estimate":300,"unit":"g"},{"name_vi":"Trứng gà","qty_estimate":6,"unit":"quả"},{"name_vi":"Rau lạ"}],"dish_guess":null,"summary_vi":"Tủ lạnh"}\n```';
const completion = content => ({ ok: true, status: 200, text: async () => JSON.stringify({ model: 'gemini-2.5-flash-lite', choices: [{ message: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 1500, completion_tokens: 80, total_tokens: 1580 } }) });

async function withVision(handler, fn, env = {}) {
  const saved = Object.fromEntries(ENV.map(k => [k, process.env[k]]));
  for (const k of ENV) delete process.env[k];
  Object.assign(process.env, { LLM_API_KEY: 'sk-test-SECRET', LLM_BASE_URL: 'https://llm.test/v1', LLM_VISION_TIMEOUT_MS: '2000', ...env });
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
  resetLlmStatus();
  const calls = [], log = console.log;
  console.log = () => {};
  globalThis.fetch = async (url, init) => { calls.push(JSON.parse(init.body)); return handler(); };
  try { await fn(calls); }
  finally {
    console.log = log; globalThis.fetch = realFetch;
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    resetLlmStatus();
  }
}
const api = (store, u, m, p, body) => handleApiRequest(store, m, p.split('?')[0], q(p.split('?')[1] || ''), body, u?.headers || {});
const noImageData = store => !/base64|data:image|\/9j\/|iVBOR/.test(JSON.stringify(store, (k, v) => (k === 'dishes' || k === 'places' ? undefined : v)));

test('fridge photo parse + map: raw newlines, dictionary names, default days by kind, allergy ⚠️ kept', () => {
  const v = validateVision(parseVisionJson(FRIDGE));
  const rows = fridgeItemsFromVision(v, { allergies: ['shrimp', 'egg'], catalogue: ['Cà chua', 'Trứng gà ta'] });
  assert.deepEqual(rows.map(r => r.name), ['Cà chua', 'Tôm', 'Trứng gà', 'Rau lạ']);
  const [ca, tom, trung, la] = rows;
  assert.equal(ca.quantity, 4); assert.equal(ca.unit, 'quả'); assert.equal(ca.compartment, 'vegetable'); assert.equal(ca.expires_in_days, 7); assert.equal(ca.in_catalogue, true);
  assert.equal(tom.detected_name, 'Tôm sú'); assert.deepEqual(tom.allergy, ['shrimp']); assert.equal(tom.expires_in_days, 1);
  assert.deepEqual(trung.allergy, ['egg']); assert.equal(trung.compartment, 'door');
  assert.equal(la.expires_in_days, null, 'unknown kind: no invented expiry'); assert.equal(la.quantity_estimated, false);
  assert.ok(rows.every(r => r.selected));
  assert.equal(lookupIngredient('Cà chua bi').entry.name, 'Cà chua');
  assert.equal(lookupIngredient('thit lon').entry.name, 'Thịt heo', 'tone-insensitive alias');
  assert.equal(mapFridgeItem({ name_vi: 'Thịt bò đông lạnh' }).compartment, 'freeze');
  assert.deepEqual(fridgeItemsFromVision({ type: 'dish', items: [] }), [], 'non-food / dish photo → nothing to add');
});

test('POST /fridge/photo: token required, ≤4 images, offline → 503 without a call', async () => {
  const store = createInitialStore();
  assert.equal((await api(store, null, 'POST', '/api/v1/fridge/photo', { images: [JPEG] })).status, 401);
  const g = await guest(store);
  await withVision(() => completion(FRIDGE), async calls => {
    assert.equal((await api(store, g, 'POST', '/api/v1/fridge/photo', { images: [JPEG, JPEG, JPEG, JPEG, JPEG] })).status, 400);
    assert.equal((await api(store, g, 'POST', '/api/v1/fridge/photo', { images: [] })).status, 400);
    assert.equal((await api(store, g, 'POST', '/api/v1/fridge/photo', { images: ['https://x/y.jpg'] })).status, 415);
    assert.equal(calls.length, 0);
  });
  await withVision(() => completion(FRIDGE), async calls => {
    const inv = await api(store, g, 'GET', '/api/v1/fridge/inventory');
    assert.equal(inv.data.photo_ai.available, false, 'UI hides the button');
    const r = await api(store, g, 'POST', '/api/v1/fridge/photo', { images: [JPEG] });
    assert.equal(r.status, 503); assert.equal(r.data.kind, 'vision_unavailable'); assert.deepEqual(r.data.items, []);
    assert.equal(calls.length, 0);
  }, { LLM_API_KEY: undefined, LLM_DISABLED: '1' });
});

test('POST /fridge/photo: 4 images → editable rows, nothing saved, no image stored; confirm saves only chosen rows and refreshes suggestions', async () => {
  const store = createInitialStore(); const g = await guest(store);
  await api(store, g, 'PUT', '/api/v1/me/profile', { hard_allergies: ['shrimp'] });
  await withVision(() => completion(FRIDGE), async calls => {
    const before = await api(store, g, 'GET', '/api/v1/fridge/inventory');
    assert.equal(before.data.photo_ai.available, true); assert.equal(before.data.photo_ai.max_images, 4);
    const r = await api(store, g, 'POST', '/api/v1/fridge/photo', { images: [JPEG, JPEG, JPEG, JPEG] });
    assert.equal(r.status, 200); assert.equal(r.data.kind, 'vision'); assert.equal(r.data.saved, false);
    assert.equal(calls.length, 1); assert.equal(calls[0].messages[1].content.filter(p => p.type === 'image_url').length, 4);
    assert.equal(calls[0].model, 'gemini-2.5-flash-lite');
    assert.ok(r.data.items.find(i => i.name === 'Tôm').allergy_labels.includes('tôm'));
    assert.match(r.data.message, /⚠️ Tôm/);
    assert.deepEqual(r.data.images_today, { used: 4, limit: 10 });
    const after = await api(store, g, 'GET', '/api/v1/fridge/inventory');
    assert.equal(after.data.total_items, before.data.total_items, 'nothing saved before confirmation');
    assert.equal(after.data.photo_ai.used_today, 4);
    assert.ok(noImageData(store), 'no image data anywhere in the store');
    // Confirm: the user unticks "Tôm" and edits a name; the UI posts the rest to the M18 contract.
    const chosen = r.data.items.filter(i => i.name !== 'Tôm').map(i => (i.name === 'Rau lạ' ? { ...i, name: 'Rau mồng tơi' } : i));
    for (const it of chosen) {
      const s = await api(store, g, 'POST', '/api/v1/fridge/inventory', { name: it.name, quantity: it.quantity, unit: it.unit, compartment: it.compartment, ...(it.expires_in_days !== null ? { expires_in_days: it.expires_in_days } : {}) });
      assert.equal(s.status, 201);
    }
    const inv = await api(store, g, 'GET', '/api/v1/fridge/inventory');
    assert.equal(inv.data.total_items, before.data.total_items + 3);
    assert.ok(inv.data.items.some(i => i.name === 'Rau mồng tơi' && i.expires_in_days === 3), 'unknown kind → M18 default 3 days');
    assert.ok(!inv.data.items.some(i => i.name === 'Tôm'));
    const sugg = await api(store, g, 'GET', '/api/v1/fridge/suggestions');
    assert.equal(sugg.status, 200);
    assert.ok(noImageData(store));
  });
});

test('POST /fridge/photo: shares the daily image cap with the chat; bad JSON → vision_failed, nothing saved', async () => {
  const store = createInitialStore(); const g = await guest(store);
  await withVision(() => completion(FRIDGE), async calls => {
    assert.equal((await api(store, g, 'POST', '/api/v1/chat', { images: [JPEG, JPEG] })).status, 200);
    const r = await api(store, g, 'POST', '/api/v1/fridge/photo', { images: [JPEG, JPEG] });
    assert.equal(r.status, 429); assert.equal(r.data.kind, 'vision_limit'); assert.match(r.data.error, /2\/3/);
    assert.equal(calls.length, 1);
  }, { MAM_IMAGE_DAILY_LIMIT: '3' });
  const g2 = await guest(store);
  await withVision(() => completion('xin lỗi, không phải JSON'), async () => {
    const before = (await api(store, g2, 'GET', '/api/v1/fridge/inventory')).data.total_items;
    const r = await api(store, g2, 'POST', '/api/v1/fridge/photo', { images: [JPEG] });
    assert.equal(r.status, 200); assert.equal(r.data.kind, 'vision_failed'); assert.deepEqual(r.data.items, []);
    assert.equal((await api(store, g2, 'GET', '/api/v1/fridge/inventory')).data.total_items, before);
  });
});

test('UI M18-S01: 📸 button wired, ≤4 photos, confirm bodies skip unticked rows, offline note, image never kept', async () => {
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const window = {};
  const ctx = vm.createContext({ window, document: {}, console });
  vm.runInContext(fs.readFileSync('ui-design/src/live_modules.js', 'utf8'), ctx);
  vm.runInContext(fs.readFileSync('ui-design/src/live/m18.js', 'utf8'), ctx);
  const M = window.TOV_LIVE.modules.M18;
  assert.equal(M.photo.PHOTO_MAX, 4);
  for (const k of ['photoPick', 'photoToggle', 'photoSave', 'photoCancel']) assert.equal(typeof M.actions[k], 'function');
  const bodies = M.photo.photoBodies([
    { name: ' Cà chua ', quantity: '4', unit: 'quả', compartment: 'vegetable', expires_in_days: '7', selected: true },
    { name: 'Tôm', quantity: 300, unit: 'g', compartment: 'chill', expires_in_days: 1, selected: false },
    { name: 'Rau lạ', quantity: '', unit: 'phần', compartment: 'nope', expires_in_days: null },
    { name: 'x', quantity: 1 }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(bodies)), [
    { name: 'Cà chua', quantity: 4, unit: 'quả', compartment: 'vegetable', expires_in_days: 7 },
    { name: 'Rau lạ', quantity: 1, unit: 'phần', compartment: 'chill' }]);
  assert.match(M.photo.photoErrorText(503), /Măm AI trực tuyến/);
  assert.match(M.photo.photoErrorText(429), /hết lượt/);
  const src = fs.readFileSync('ui-design/src/live/m18.js', 'utf8');
  assert.match(src, /Chụp tủ lạnh \/ ảnh nguyên liệu/);
  assert.match(src, /\/api\/v1\/fridge\/photo/);
  assert.doesNotMatch(src, /localStorage\.setItem\([^)]*full|sessionStorage/, 'photos are not kept on the device either');
});

test('fridge photo: non-food dropped server-side (empty bottles, boxes, bags, trays, fridge parts, plain water); real drinks and food in containers kept', async () => {
  const { isNonFoodItem, VISION_SYSTEM } = await import('../src/services/mamVision.js');
  for (const n of ['Chai nước rỗng', 'Vỏ chai', 'Hộp nhựa', 'Hộp', 'Túi nilon', 'Khay', 'Khay đá', 'Ngăn tủ lạnh', 'Hộp đựng thức ăn', 'Nước lọc', 'Chai nước', 'Lọ rỗng'])
    assert.equal(isNonFoodItem(n), true, n);
  for (const n of ['Sữa tươi', 'Hộp sữa', 'Nước ngọt', 'Lon nước ngọt', 'Chai nước mắm', 'Khay trứng', 'Túi rau', 'Bia', 'Sữa chua uống', 'Rong biển', 'Dưa hấu', 'Giò lụa', 'Cải ngọt', 'Thịt ngan', 'Nước dừa', 'Bơ'])
    assert.equal(isNonFoodItem(n), false, n);
  assert.match(VISION_SYSTEM, /KHÔNG ghi bao bì hay vật chứa rỗng/);
  assert.match(VISION_SYSTEM, /Đồ uống thật \(sữa/);
  const v = validateVision('{"type":"fridge","items":[{"name_vi":"Chai nước rỗng"},{"name_vi":"Hộp nhựa"},{"name_vi":"Sữa tươi","qty_estimate":1,"unit":"hộp"},{"name_vi":"Nước ngọt","qty_estimate":2,"unit":"lon"},{"name_vi":"Khay"},{"name_vi":"Trứng gà","qty_estimate":6,"unit":"quả"}]}');
  assert.deepEqual(v.items.map(i => i.name_vi), ['Sữa tươi', 'Nước ngọt', 'Trứng gà']);
  assert.deepEqual(v.dropped_non_food, ['Chai nước rỗng', 'Hộp nhựa', 'Khay']);
  // menus/receipts are not filtered (item names there are dish names)
  assert.equal(validateVision('{"type":"menu","items":["Hộp cơm gà"]}').items.length, 1);
  const store = createInitialStore();
  const g = await guest(store);
  await withVision(() => completion('{"type":"fridge","items":[{"name_vi":"Chai nước rỗng"},{"name_vi":"Túi nilon"},{"name_vi":"Cà chua","qty_estimate":3,"unit":"quả"},{"name_vi":"Sữa tươi"}],"summary_vi":"Tủ lạnh"}'), async calls => {
    const r = await api(store, g, 'POST', '/api/v1/fridge/photo', { images: [JPEG] });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.items.map(i => i.name), ['Cà chua', 'Sữa tươi']);
    assert.deepEqual(r.data.dropped_non_food, ['Chai nước rỗng', 'Túi nilon']);
    assert.match(r.data.message, /Đã bỏ 2 thứ không phải nguyên liệu/);
    assert.match(calls[0].messages[0].content, /KHÔNG ghi bao bì/);
  });
  await withVision(() => completion('{"type":"fridge","items":[{"name_vi":"Chai rỗng"},{"name_vi":"Hộp"}]}'), async () => {
    const r = await api(store, g, 'POST', '/api/v1/fridge/photo', { images: [JPEG] });
    assert.equal(r.data.items.length, 0);
    assert.match(r.data.message, /chỉ thấy bao bì/);
  });
});

test('UI M18-S01: detected list in 2 columns on wide screens (phone UI ≥1024px = lg, desktop tab md), labels over both columns', async () => {
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const window = {};
  const ctx = vm.createContext({ window, document: {}, console });
  vm.runInContext(fs.readFileSync('ui-design/src/live_modules.js', 'utf8'), ctx);
  vm.runInContext(fs.readFileSync('ui-design/src/live/m18.js', 'utf8'), ctx);
  const P = window.TOV_LIVE.modules.M18.photo;
  assert.match(P.photoColsCls('m'), /lg:grid lg:grid-cols-2/);
  assert.doesNotMatch(P.photoColsCls('m'), /(^|\s)grid-cols-2/, 'one column below 1024px');
  assert.match(P.photoColsCls('d'), /md:grid md:grid-cols-2/);
  const head = P.photoColsHead('m');
  assert.equal((head.match(/Số lượng/g) || []).length, 2);
  assert.match(head, /max-lg:hidden/);
  assert.match(fs.readFileSync('ui-design/src/live/m18.js', 'utf8'), /data-photo-rows class="\$\{photoColsCls\(scope\)\}"/);
});
