// M3-S04 "🧊 Dùng đồ trong tủ": /chat reads the user's M18 fridge → catalogue dishes through the
// shared gate (allergy hard filter, no drinks), expiring items first; LLM only explains (offline:
// code text); no token / empty fridge: clear note + open-fridge chip.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest } from './helpers/auth.js';
import { isFridgeIntent, validateFridgeExplain, fridgeChatAnswer, FRIDGE_CHIP } from '../src/services/fridgeChat.js';

const q = (s = '') => new URLSearchParams(s);
const chat = (store, u, body) => handleApiRequest(store, 'POST', '/api/v1/chat', q(), body, u?.headers);
const noLlm = () => { const k = process.env.LLM_API_KEY; delete process.env.LLM_API_KEY; return () => { if (k !== undefined) process.env.LLM_API_KEY = k; }; };

test('fridge intent: chip text / intent flag yes; ordinary food asks no', () => {
  for (const t of [FRIDGE_CHIP.query, 'dùng đồ trong tủ', 'Nấu bằng đồ trong tủ lạnh', 'tủ lạnh còn gì nấu được không']) assert.equal(isFridgeIntent({ query: t }), true, t);
  assert.equal(isFridgeIntent({ intent: 'use_fridge' }), true);
  for (const t of ['Hôm nay ăn gì?', 'phở bò gần đây', 'Tối nay 4 người ngân sách 300k', 'mua tủ lạnh mới']) assert.equal(isFridgeIntent({ query: t }), false, t);
});

test('/chat use_fridge: catalogue dishes from the fridge, expiring first, allergy-safe, no LLM offline', async () => {
  const restore = noLlm();
  const realFetch = globalThis.fetch; let calls = 0;
  globalThis.fetch = async (...a) => { calls++; return realFetch(...a); };
  try {
    const store = createInitialStore();
    const a = await guest(store);
    const inv = await handleApiRequest(store, 'GET', '/api/v1/fridge/inventory', q(), undefined, a.headers);
    const r = await chat(store, a, { query: FRIDGE_CHIP.query });
    assert.equal(r.status, 200);
    assert.equal(r.data.kind, 'fridge_dishes');
    assert.equal(r.data.ai_source, 'local');
    assert.ok(r.data.suggestions.length > 0 && r.data.suggestions.length <= 3);
    for (const s of r.data.suggestions) {
      const d = store.dishes.find(x => x.id === s.dish_id);
      assert.ok(d, 'catalogue only'); assert.notEqual(d.category, 'drink'); assert.ok(d.steps.length > 0);
      assert.ok(s.matched.length > 0);
      assert.ok(r.data.reply.includes(d.name));
    }
    // Expiring-first ranking matches the M18 "Sắp hết hạn" block.
    if (inv.data.use_soon.items.length) assert.equal(r.data.suggestions[0].dish_id, inv.data.use_soon.items[0].dish_id);
    assert.ok(r.data.quick_replies.some(c => c.action === 'open_fridge'));
    assert.match(r.data.reply, /dữ liệu demo/, 'starter fridge is demo → said so');
    // Allergy hard filter.
    await handleApiRequest(store, 'PUT', '/api/v1/me/profile', q(), { hard_allergies: ['egg', 'fish'] }, a.headers);
    const safe = await chat(store, a, { intent: 'use_fridge', query: 'x' });
    for (const s of safe.data.suggestions) { const d = store.dishes.find(x => x.id === s.dish_id); assert.ok(!d.allergen_tags.some(t => ['egg', 'fish'].includes(t)), s.dish_id); }
    assert.equal(calls, 0, 'no network call offline');
  } finally { globalThis.fetch = realFetch; restore(); }
});

test('/chat use_fridge: empty fridge and no token → clear note + open fridge chip', async () => {
  const store = createInitialStore();
  const a = await guest(store);
  const inv = await handleApiRequest(store, 'GET', '/api/v1/fridge/inventory', q(), undefined, a.headers);
  for (const it of inv.data.items) await handleApiRequest(store, 'DELETE', `/api/v1/fridge/inventory/${it.id}`, q(), undefined, a.headers);
  const r = await chat(store, a, { query: 'Dùng đồ trong tủ lạnh' });
  assert.equal(r.data.kind, 'fridge_empty');
  assert.match(r.data.reply, /Tủ lạnh .* đang trống/);
  assert.deepEqual(r.data.suggestions, []);
  assert.ok(r.data.quick_replies.some(c => c.action === 'open_fridge'));
  const anon = await chat(store, null, { query: 'Dùng đồ trong tủ lạnh' });
  assert.equal(anon.status, 200);
  assert.equal(anon.data.kind, 'fridge_empty');
  assert.match(anon.data.reply, /đăng nhập/);
});

test('LLM explanation: valid reply kept; other dish / price / link rejected → code text', async () => {
  const picks = { live: [{ name: 'Đậu hũ non', is_demo: false }], soon: [{ name: 'Đậu hũ non' }], is_demo: false,
    dishes: [{ dish_id: 'DISH-106', name: 'Bún Riêu Cua', matched: ['Đậu hũ non'], uses_expiring: ['Đậu hũ non'], missing: ['Cua'], missing_count: 3, prep_minutes: 30, img_key: null }] };
  assert.equal(validateFridgeExplain('Bún Riêu Cua giúp bạn dùng hết đậu hũ non sắp hết hạn.', picks, ['Bún Riêu Cua', 'Phở Bò Tái Nạm Hà Nội']).ok, true);
  assert.equal(validateFridgeExplain('Bún Riêu Cua chỉ 30.000đ thôi.', picks).reason, 'money');
  assert.equal(validateFridgeExplain('Bún Riêu Cua hoặc Phở Bò Tái Nạm Hà Nội đều ngon.', picks, ['Phở Bò Tái Nạm Hà Nội']).reason, 'other_dish');
  assert.equal(validateFridgeExplain('Xem https://x.vn Bún Riêu Cua', picks).reason, 'link');
  const env = { ...process.env };
  process.env.LLM_API_KEY = 'test-key'; process.env.LLM_BASE_URL = 'https://llm.test/v1';
  try {
    const ok = async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"Bún Riêu Cua dùng ngay đậu hũ non sắp hết hạn, nấu là vừa."}' } }], usage: { total_tokens: 50 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    const r1 = await fridgeChatAnswer(picks, { signedIn: true, fetchImpl: ok });
    if (r1.ai_source === 'llm') { assert.match(r1.reply, /nấu là vừa/); assert.match(r1.reply, /1\) Bún Riêu Cua/); }
    const bad = async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"Bún Riêu Cua giá 25.000đ"}' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    const r2 = await fridgeChatAnswer(picks, { signedIn: true, fetchImpl: bad });
    assert.equal(r2.ai_source, 'local');
    assert.match(r2.reply, /Ưu tiên Bún Riêu Cua vì dùng Đậu hũ non sắp hết hạn/);
    assert.doesNotMatch(r2.reply, /25\.000/);
  } finally { process.env = env; }
});

test('UI M3-S04: "🧊 Dùng đồ trong tủ" chip in starters and after replies; fridge cards show expiring + open fridge', () => {
  const src = fs.readFileSync(new URL('../ui-design/src/mam_chat.js', import.meta.url), 'utf8');
  assert.match(src, /data-mam-fridge data-arg="Dùng đồ trong tủ lạnh"/);
  assert.match(src, /🧊 Dùng đồ trong tủ/);
  assert.match(src, /\$\{fridgeChip\(v\)\}\n\s*<button type="button" data-mam-act="attach"/);
  assert.match(src, /c\.action === "open_fridge"/);
  assert.match(src, /m\.kind === "fridge_dishes"/);
  assert.match(src, /sắp hết hạn<\/div>/);
  const html = fs.readFileSync(new URL('../ui-design/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('data-mam-fridge'), 'index.html rebuilt');
});
