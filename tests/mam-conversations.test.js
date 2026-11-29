// Măm multi-conversation chat (docs/MAM_AI.md "Nhiều cuộc trò chuyện"): storage per account,
// list / paginate / rename / delete, 6 h auto-new, 50 / 90-day prune, isolation, export /
// account deletion, no images stored, LLM context limited to the active conversation, guests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest, login } from './helpers/auth.js';
import { resetLlmStatus } from '../src/services/llmClient.js';
import { autoTitle, pruneList, paginate, messagesPage, sanitizeMessage, MAX_CONVERSATIONS } from '../src/services/mamConversations.js';

const q = (o = {}) => new URLSearchParams(o);
const ENV_KEYS = ['LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_TIMEOUT_MS', 'LLM_DISABLED', 'GEMINI_API_KEY', 'LLM_RATE_PER_HOUR', 'LLM_BREAKER_MS', 'MAM_CONVERSATION_IDLE_HOURS', 'MAM_IMAGE_DAILY_LIMIT', 'LLM_VISION_MODEL'];
const realFetch = globalThis.fetch;
async function offline(fn) {
  const saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  process.env.LLM_DISABLED = 'true'; resetLlmStatus();
  try { await fn(); } finally { for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } resetLlmStatus(); }
}
const api = (store, s, method, path, body = {}, params = {}) => handleApiRequest(store, method, path, q(params), body, s.headers);
const chat = (store, s, query, extra = {}) => api(store, s, 'POST', '/api/v1/chat', { query, ...extra });
const convRows = (store, ownerId) => (store.moduleRecords || []).filter(r => r.module === 'M3' && r.kind === 'conversation' && (!ownerId || r.owner_id === ownerId));
const sessionRow = (store, ownerId) => (store.moduleRecords || []).find(r => r.module === 'M3' && r.kind === 'chat_session' && r.owner_id === ownerId);
const JPEG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(300, 9)]).toString('base64');

// ─── pure helpers ───────────────────────────────────────────────────────────
test('autoTitle: trimmed at a word ≤40 chars, PII and name stripped, photo-only titles from the vision type', () => {
  assert.equal(autoTitle('tối nay 4 người ngân sách 300k có trẻ nhỏ muốn ăn lẩu gần nhà'), 'Tối nay 4 người ngân sách 300k có trẻ…');
  assert.ok(autoTitle('x'.repeat(80)).length <= 41);
  const t = autoTitle('gọi 0901234567 hoặc a.b@mail.com, gợi ý món chay');
  assert.doesNotMatch(t, /0901234567|@|\[/); assert.match(t, /gợi ý món chay/);
  assert.doesNotMatch(autoTitle('tôi tên Long, ăn gì giờ'), /Long/);
  assert.equal(autoTitle('', { images: 1, visionType: 'ingredients' }), 'Ảnh nguyên liệu');
  assert.equal(autoTitle('', { images: 2, visionType: 'fridge' }), 'Ảnh tủ lạnh');
  assert.equal(autoTitle('', { images: 1, visionType: null }), 'Ảnh đã gửi');
  assert.equal(autoTitle(''), null);
});

test('pruneList / paginate / messagesPage / sanitizeMessage', () => {
  const now = Date.parse('2026-11-29T12:00:00Z');
  const rows = Array.from({ length: 52 }, (_, i) => ({ id: `C${String(i).padStart(2, '0')}`, created_at: new Date(now - (60 - i) * 3600000).toISOString(), last_message_at: new Date(now - (60 - i) * 3600000).toISOString() }));
  rows.push({ id: 'OLD', created_at: '2026-08-01T00:00:00Z', last_message_at: '2026-08-01T00:00:00Z' });
  const drop = pruneList(rows, { now, adding: 1 });
  assert.ok(drop.includes('OLD')); assert.ok(drop.includes('C00') && drop.includes('C01') && drop.includes('C02'));
  assert.equal(rows.length - drop.length, MAX_CONVERSATIONS - 1);
  const p1 = paginate(rows.filter(r => r.id !== 'OLD'), null, 20);
  assert.equal(p1.items.length, 20); assert.equal(p1.items[0].id, 'C51'); assert.deepEqual(Object.keys(p1.items[0]).sort(), ['created_at', 'id', 'message_count', 'title', 'title_source', 'updated_at']);
  const p3 = paginate(rows.filter(r => r.id !== 'OLD'), paginate(rows.filter(r => r.id !== 'OLD'), p1.next_cursor, 20).next_cursor, 20);
  assert.equal(p3.items.length, 12); assert.equal(p3.next_cursor, null);
  const msgs = Array.from({ length: 70 }, (_, i) => ({ seq: i + 1, role: 'user', text: `m${i + 1}` }));
  const a = messagesPage(msgs, { limit: 30 });
  assert.equal(a.items[0].text, 'm41'); assert.equal(a.items.at(-1).text, 'm70'); assert.equal(a.has_more, true); assert.equal(a.next_before, 41);
  const c = messagesPage(msgs, { before: 11, limit: 30 });
  assert.equal(c.items.length, 10); assert.equal(c.has_more, false);
  const s = sanitizeMessage({ role: 'assistant', text: 'xem data:image/jpeg;base64,/9j/AAAA', options: [{ dish_id: 'DISH-101', img_key: 'data:image/png;base64,x' }] });
  assert.equal(s.text, ''); assert.equal(s.options[0].img_key, null);
  assert.match(sanitizeMessage({ role: 'user', text: 'sđt 0901234567' }).text, /\[sđt\]/);
});

// ─── API ────────────────────────────────────────────────────────────────────
test('account: chat creates a conversation, list (no content), messages, rename, delete; GET /chat/session still works', async () => {
  await offline(async () => {
    const store = createInitialStore(); const a = await login(store, '0911000001');
    const r1 = await chat(store, a, 'Tối nay 2 người 200k ăn gì, gọi tôi 0901234567');
    assert.equal(r1.status, 200);
    assert.ok(r1.data.conversation?.id?.startsWith('M3-CONV-')); assert.equal(r1.data.conversation.created, true);
    const id = r1.data.conversation.id;
    const r2 = await chat(store, a, 'rẻ hơn chút');
    assert.equal(r2.data.conversation.id, id); assert.equal(r2.data.conversation.created, false);
    const list = await api(store, a, 'GET', '/api/v1/chat/conversations');
    assert.equal(list.status, 200); assert.equal(list.data.items.length, 1);
    const row = list.data.items[0];
    assert.equal(row.message_count, 4); assert.match(row.title, /^Tối nay 2 người 200k/); assert.doesNotMatch(row.title, /0901/);
    assert.equal(JSON.stringify(list.data).includes('rẻ hơn'), false, 'list has no message content');
    const msgs = await api(store, a, 'GET', `/api/v1/chat/conversations/${id}/messages`);
    assert.equal(msgs.data.items.length, 4);
    assert.deepEqual(msgs.data.items.map(m => m.role), ['user', 'assistant', 'user', 'assistant']);
    assert.doesNotMatch(msgs.data.items[0].text, /0901234567/);
    assert.ok(msgs.data.items[1].text.length > 0);
    // backward compatibility
    const sess = await api(store, a, 'GET', '/api/v1/chat/session');
    assert.equal(sess.data.turns.length, 2); assert.equal(sess.data.conversation_id, id);
    // rename
    const ren = await api(store, a, 'PATCH', `/api/v1/chat/conversations/${id}`, { title: '  Bữa tối <b>nhà</b> ' });
    assert.equal(ren.status, 200); assert.equal(ren.data.conversation.title, 'Bữa tối b nhà /b'); assert.equal(ren.data.conversation.title_source, 'user');
    assert.equal((await api(store, a, 'PATCH', `/api/v1/chat/conversations/${id}`, { title: '   ' })).status, 400);
    // rename survives more messages (no auto title over a user title)
    await chat(store, a, 'đổi món khác');
    assert.equal((await api(store, a, 'GET', `/api/v1/chat/conversations/${id}`)).data.conversation.title, 'Bữa tối b nhà /b');
    // "+ Cuộc trò chuyện mới"
    const nc = await api(store, a, 'POST', '/api/v1/chat/conversations');
    assert.equal(nc.status, 201);
    const r3 = await chat(store, a, 'Món chay thanh đạm');
    assert.equal(r3.data.conversation.id, nc.data.conversation.id);
    const l2 = await api(store, a, 'GET', '/api/v1/chat/conversations');
    assert.deepEqual(l2.data.items.map(c => c.id), [nc.data.conversation.id, id], 'newest first');
    assert.equal(l2.data.active_conversation_id, nc.data.conversation.id);
    // legacy DELETE /chat/session: next message starts a new conversation, the old one stays
    assert.equal((await api(store, a, 'DELETE', '/api/v1/chat/session')).status, 200);
    const r4 = await chat(store, a, 'xin chào');
    assert.equal(r4.data.conversation.created, true);
    assert.equal(convRows(store, a.user.id).length, 3);
    // delete
    const del = await api(store, a, 'DELETE', `/api/v1/chat/conversations/${id}`);
    assert.equal(del.status, 200);
    assert.equal((await api(store, a, 'GET', `/api/v1/chat/conversations/${id}/messages`)).status, 404);
    assert.equal(convRows(store, a.user.id).length, 2);
  });
});

test('lazy load: latest 30 messages, then 30 older with before=, paginated list of 20', async () => {
  await offline(async () => {
    const store = createInitialStore(); const a = await login(store, '0911000002');
    const r = await chat(store, a, 'xin chào');
    const id = r.data.conversation.id;
    for (let i = 0; i < 34; i++) await chat(store, a, `cảm ơn ${i}`, { conversation_id: id });
    const p1 = await api(store, a, 'GET', `/api/v1/chat/conversations/${id}/messages`);
    assert.equal(p1.data.items.length, 30); assert.equal(p1.data.has_more, true);
    assert.equal(p1.data.items.at(-1).role, 'assistant');
    const p2 = await api(store, a, 'GET', `/api/v1/chat/conversations/${id}/messages`, {}, { before: p1.data.next_before, limit: 30 });
    assert.equal(p2.data.items.length, 30); assert.equal(p2.data.items.at(-1).seq, p1.data.items[0].seq - 1);
    const p3 = await api(store, a, 'GET', `/api/v1/chat/conversations/${id}/messages`, {}, { before: p2.data.next_before });
    assert.equal(p3.data.items.length, 10); assert.equal(p3.data.has_more, false); assert.equal(p3.data.items[0].text, 'xin chào');
    // list pagination
    for (let i = 0; i < 24; i++) await api(store, a, 'POST', '/api/v1/chat/conversations');
    const l1 = await api(store, a, 'GET', '/api/v1/chat/conversations');
    assert.equal(l1.data.items.length, 20); assert.ok(l1.data.next_cursor);
    const l2 = await api(store, a, 'GET', '/api/v1/chat/conversations', {}, { cursor: l1.data.next_cursor });
    assert.equal(l2.data.items.length, 5); assert.equal(l2.data.next_cursor, null);
    assert.equal(new Set([...l1.data.items, ...l2.data.items].map(c => c.id)).size, 25);
  });
});

test('6 h idle → the next message starts a new conversation (old one kept); an explicit conversation_id reopens it', async () => {
  await offline(async () => {
    const store = createInitialStore(); const a = await login(store, '0911000003');
    const r1 = await chat(store, a, 'Trưa nay ăn gì');
    const id = r1.data.conversation.id;
    const row = convRows(store, a.user.id)[0];
    row.data.last_message_at = new Date(Date.now() - 5 * 3600000).toISOString();
    assert.equal((await chat(store, a, 'cảm ơn')).data.conversation.id, id, '5 h: same conversation');
    convRows(store, a.user.id)[0].data.last_message_at = new Date(Date.now() - 6.5 * 3600000).toISOString();
    const r3 = await chat(store, a, 'Tối nay ăn gì');
    assert.notEqual(r3.data.conversation.id, id); assert.equal(r3.data.conversation.created, true);
    assert.equal(convRows(store, a.user.id).length, 2);
    const r4 = await chat(store, a, 'cảm ơn', { conversation_id: id });
    assert.equal(r4.data.conversation.id, id);
    // configurable
    process.env.MAM_CONVERSATION_IDLE_HOURS = '1';
    convRows(store, a.user.id).find(c => c.id === id).data.last_message_at = new Date(Date.now() - 2 * 3600000).toISOString();
    assert.notEqual((await chat(store, a, 'xin chào')).data.conversation.id, id);
    delete process.env.MAM_CONVERSATION_IDLE_HOURS;
  });
});

test('prune: max 50 conversations per user, nothing older than 90 days', async () => {
  await offline(async () => {
    const store = createInitialStore(); const a = await login(store, '0911000004');
    const first = (await chat(store, a, 'xin chào')).data.conversation.id;
    for (let i = 0; i < 49; i++) await api(store, a, 'POST', '/api/v1/chat/conversations');
    assert.equal(convRows(store, a.user.id).length, 50);
    // make the first one the oldest (activity), then one more → it is pruned
    convRows(store, a.user.id).find(c => c.id === first).data.last_message_at = new Date(Date.now() - 10 * 86400000).toISOString();
    await api(store, a, 'POST', '/api/v1/chat/conversations');
    assert.equal(convRows(store, a.user.id).length, 50);
    assert.equal(convRows(store, a.user.id).some(c => c.id === first), false);
    // 90 days
    const victim = convRows(store, a.user.id)[3];
    victim.data.last_message_at = new Date(Date.now() - 91 * 86400000).toISOString();
    const list = await api(store, a, 'GET', '/api/v1/chat/conversations', {}, { limit: 50 });
    assert.equal(list.data.items.length, 49); assert.equal(list.data.items.some(c => c.id === victim.id), false);
  });
});

test('isolation: another user gets 404 for every conversation route and cannot post into it', async () => {
  await offline(async () => {
    const store = createInitialStore(); const a = await login(store, '0911000005'); const b = await login(store, '0911000006');
    const id = (await chat(store, a, 'Tối nay 2 người 200k')).data.conversation.id;
    for (const [m, p, body] of [['GET', `/api/v1/chat/conversations/${id}`], ['GET', `/api/v1/chat/conversations/${id}/messages`],
      ['PATCH', `/api/v1/chat/conversations/${id}`, { title: 'x' }], ['DELETE', `/api/v1/chat/conversations/${id}`]]) {
      assert.equal((await api(store, b, m, p, body)).status, 404, `${m} ${p}`);
    }
    assert.equal((await chat(store, b, 'rẻ hơn chút', { conversation_id: id })).status, 404);
    assert.equal((await chat(store, b, 'x', { conversation_id: 'nope' })).status, 404);
    assert.equal((await api(store, b, 'GET', '/api/v1/chat/conversations')).data.items.length, 0);
    assert.equal((await api(store, a, 'GET', '/api/v1/chat/conversations')).data.items.length, 1);
    assert.equal((await handleApiRequest(store, 'GET', '/api/v1/chat/conversations', q(), {}, {})).status, 401);
  });
});

test('LLM context = last turns of the ACTIVE conversation only; memory stays global', async () => {
  await offline(async () => {
    const store = createInitialStore(); const a = await login(store, '0911000007');
    const A = (await chat(store, a, 'Tối nay 2 người ngân sách 200k, tôi ghét hành')).data;
    assert.equal(A.follow_up, false);
    const B = (await api(store, a, 'POST', '/api/v1/chat/conversations')).data.conversation.id;
    const inB = (await chat(store, a, 'rẻ hơn chút', { conversation_id: B })).data;
    assert.equal(inB.follow_up, false, 'no context from conversation A');
    assert.equal(sessionRow(store, a.user.id).data.turns.length, 1);
    const backA = (await chat(store, a, 'rẻ hơn chút', { conversation_id: A.conversation.id })).data;
    assert.equal(backA.follow_up, true, 'conversation A context restored');
    assert.ok(backA.intent.per_person_budget_vnd < A.intent.per_person_budget_vnd);
    assert.equal(sessionRow(store, a.user.id).data.turns.length, 2);
    // global memory: the dislike learnt in A is known in B
    const mem = await api(store, a, 'GET', '/api/v1/chat/memory');
    assert.ok(mem.data.facts.some(f => /hành/.test(f.label)));
    // ≤ MAX_TURNS kept as context
    for (let i = 0; i < 8; i++) await chat(store, a, `cảm ơn ${i}`, { conversation_id: B });
    assert.equal(sessionRow(store, a.user.id).data.turns.length, 6);
    assert.equal(convRows(store, a.user.id).find(c => c.id === B).data.turns.length, 6);
  });
});

test('photo: nothing image-like stored; image-only title from the vision type; ingredients reply joins the conversation', async () => {
  const saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, { LLM_API_KEY: 'sk-test', LLM_BASE_URL: 'https://llm.test/v1', SEED_DEMO_CATALOG: process.env.SEED_DEMO_CATALOG || 'true' });
  resetLlmStatus();
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (!Array.isArray(body.messages[1].content)) return { ok: false, status: 503, text: async () => '{}' };
    return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: '{"type":"ingredients","items":[{"name_vi":"Cà chua","qty_estimate":3,"unit":"quả"},{"name_vi":"Trứng gà","qty_estimate":4,"unit":"quả"}],"summary":"Rổ rau"}' } }], usage: { total_tokens: 100 } }) };
  };
  try {
    const store = createInitialStore(); const a = await login(store, '0911000008');
    const r = await api(store, a, 'POST', '/api/v1/chat', { images: [JPEG] });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const id = r.data.conversation.id;
    const conv = (await api(store, a, 'GET', `/api/v1/chat/conversations/${id}`)).data.conversation;
    assert.equal(conv.title, 'Ảnh nguyên liệu');
    const s = await api(store, a, 'POST', '/api/v1/chat/ingredients', { items: ['Cà chua', 'Trứng gà'], conversation_id: id });
    assert.equal(s.status, 200);
    const msgs = (await api(store, a, 'GET', `/api/v1/chat/conversations/${id}/messages`)).data.items;
    assert.deepEqual(msgs.map(m => m.role), ['user', 'assistant', 'assistant']);
    assert.equal(msgs[0].images, 1); assert.equal(msgs[0].text, '');
    assert.equal(msgs[1].vision.type, 'ingredients'); assert.deepEqual(msgs[1].vision.items.map(i => i.name_vi), ['Cà chua', 'Trứng gà']);
    assert.equal(msgs[2].kind, 'ingredient_dishes');
    assert.doesNotMatch(JSON.stringify(store.moduleRecords), /base64|data:image|\/9j\//);
    const b = await login(store, '0911000009');
    assert.equal((await api(store, b, 'POST', '/api/v1/chat/ingredients', { items: ['Cà chua'], conversation_id: id })).status, 404);
  } finally {
    globalThis.fetch = realFetch;
    for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    resetLlmStatus();
  }
});

test('export includes conversations; account deletion removes them', async () => {
  await offline(async () => {
    const store = createInitialStore(); const a = await login(store, '0911000010');
    await chat(store, a, 'Tối nay 2 người 200k');
    await api(store, a, 'POST', '/api/v1/chat/conversations');
    await chat(store, a, 'Món chay');
    const exp = await api(store, a, 'GET', '/api/v1/me/export');
    const convs = exp.data.modules?.M3?.conversation || [];
    assert.equal(convs.length, 2); assert.ok(convs.every(c => Array.isArray(c.messages) && c.messages.length === 2));
    assert.equal((await api(store, a, 'DELETE', '/api/v1/me')).status, 200);
    assert.equal(convRows(store, a.user.id).length, 0);
  });
});

test('guest: conversations stay on the device (empty server list); local ids keep their own LLM context', async () => {
  await offline(async () => {
    const store = createInitialStore(); const g = await guest(store);
    const r1 = await chat(store, g, 'Tối nay 2 người 200k');
    assert.match(r1.data.conversation.id, /^L-/); assert.equal(r1.data.conversation.local, true);
    assert.equal(convRows(store).length, 0, 'no conversation rows for guests');
    const list = await api(store, g, 'GET', '/api/v1/chat/conversations');
    assert.deepEqual(list.data.items, []); assert.equal(list.data.local, true); assert.equal(list.data.max_conversations, 10);
    const other = 'L-abc123def';
    assert.equal((await chat(store, g, 'rẻ hơn chút', { conversation_id: other })).data.follow_up, false);
    assert.equal((await chat(store, g, 'rẻ hơn chút', { conversation_id: r1.data.conversation.id })).data.follow_up, true);
    assert.equal((await chat(store, g, 'x', { conversation_id: 'M3-CONV-000000000000' })).status, 400);
    assert.equal((await api(store, g, 'GET', `/api/v1/chat/conversations/${other}/messages`)).status, 404);
    assert.equal((await api(store, g, 'DELETE', `/api/v1/chat/conversations/${other}`)).status, 200);
    assert.equal(sessionRow(store, g.user.id).data.guest_ctx[other], undefined);
  });
});
