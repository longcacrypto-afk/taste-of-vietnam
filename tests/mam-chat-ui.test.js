// Măm chat thread (ui-design/src/mam_chat.js): pure core + the send / retry / persist / clear
// flow in a VM with a fake document, localStorage and fetch (no browser).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(new URL('../ui-design/src/mam_chat.js', import.meta.url), 'utf8');
const jwt = sub => `h.${Buffer.from(JSON.stringify({ sub, role: 'guest' })).toString('base64url')}.s`;
const plain = v => JSON.parse(JSON.stringify(v));

function loadCore() {
  const ctx = vm.createContext({ module: { exports: {} }, Intl, Date, JSON, Buffer, atob });
  vm.runInContext(SRC, ctx);
  return ctx.module.exports;
}
function fakeStorage(init = {}) {
  const m = { ...init };
  return { m, getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } };
}
/** Browser-ish VM: the runtime part runs; querySelectorAll finds nothing (state is checked directly). */
function loadRuntime({ storage = fakeStorage({ tov_token: jwt('gst-1') }), fetchImpl }) {
  const calls = [];
  const doc = { readyState: 'complete', listeners: {}, addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
    querySelectorAll: () => [], querySelector: () => null, createElement: () => ({}), head: { appendChild() {} }, body: {}, activeElement: null };
  const ctx = vm.createContext({ document: doc, localStorage: storage, Intl, Date, JSON, Promise, atob, console, URL,
    MutationObserver: class { observe() {} }, getComputedStyle: () => ({}), requestAnimationFrame: () => 0, matchMedia: () => ({ matches: false }),
    fetch: async (url, init = {}) => { calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null }); return fetchImpl(url, init, calls.length); } });
  ctx.window = ctx;
  vm.runInContext(SRC, ctx);
  return { w: ctx, chat: ctx.MAM_CHAT, calls, storage };
}
const res = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
const answer = (q) => ({ reply: `Măm trả lời: ${q}`, kind: 'food_request', ai_label: 'Măm AI', ai_source: 'llm',
  options: [{ dish_id: 'DISH-101', dish_name: 'Phở Bò', img_key: '298', price_per_person_vnd: 45000, estimated_group_cost_vnd: 90000, is_sponsored: true,
    place: { place_id: 'PLACE-401', place_name: 'Phở Hà Nội', distance_m: 512.4 } }],
  quick_replies: [{ label: 'Rẻ hơn chút', query: 'Rẻ hơn chút' }] });
// Guest server: conversations are device-only (list is empty + local), /chat answers with a local id.
let localSeq = 0;
const chatServer = (url, init) => {
  if (url.startsWith('/api/v1/chat/conversations') && (init.method || 'GET') === 'GET') return res({ items: [], next_cursor: null, local: true, idle_hours: 6 });
  if (url.startsWith('/api/v1/chat/conversations')) return res({ deleted: true });
  if (url === '/api/v1/chat/session' && (init.method || 'GET') === 'GET') return res({ turns: [] });
  if (url === '/api/v1/chat/session') return res({ cleared: true });
  const body = JSON.parse(init.body);
  return res({ ...answer(body.query), conversation: { id: body.conversation_id || `L-test${String(++localSeq).padStart(3, '0')}`, local: true, created: !body.conversation_id } });
};
const threadKeys = (storage, sub) => Object.keys(storage.m).filter(k => k.startsWith(`tov_mam_thread_v2:${sub}:`));

test('core: reply text → escaped lines and lists', () => {
  const c = loadCore();
  const html = c.formatReply('Măm gợi ý:\n1) Phở <b>bò</b>\n2) Bún\n- ghi chú\n<img src=x onerror=alert(1)>');
  assert.match(html, /^<p>Măm gợi ý:<\/p><ol[^>]*><li>Phở &lt;b&gt;bò&lt;\/b&gt;<\/li><li>Bún<\/li><\/ol><ul[^>]*><li>ghi chú<\/li><\/ul><p>&lt;img/);
  assert.doesNotMatch(html, /<img|<b>/);
  assert.equal(c.formatReply(''), '');
});

test('core: append, resolve, latest reply, serialize (pending → retryable), deserialize, server-session restore', () => {
  const c = loadCore();
  const th = c.createThread();
  c.appendUser(th, { text: 'Tối nay 2 người 200k' });
  const p1 = c.appendPending(th);
  c.resolve(th, p1.id, answer('x'));
  assert.equal(th.msgs[1].status, 'ok');
  assert.equal(th.msgs[1].options[0].place_name, 'Phở Hà Nội'); assert.equal(th.msgs[1].options[0].distance_m, 512);
  assert.equal(th.msgs[1].options[0].is_sponsored, true);
  assert.equal(c.latestReply(th).id, p1.id);
  c.appendUser(th, { text: 'Rẻ hơn chút', images: ['data:image/jpeg;base64,AAAA'] });
  c.appendPending(th);
  assert.equal(c.latestReply(th), null, 'no chips while Măm is typing');
  const back = c.deserialize(c.serialize(th));
  assert.equal(back.msgs.length, 4);
  assert.equal(back.msgs[3].status, 'error');
  assert.deepEqual(plain(back.msgs[3].retry), { text: 'Rẻ hơn chút', had_images: true });
  assert.equal(back.msgs[2].images.length, 1, 'device keeps the thumbnail');
  const failed = c.fail(th, th.msgs[3].id, 'x', { text: 'Rẻ hơn chút', fulls: ['data:image/jpeg;base64,FULL'] });
  assert.equal(failed.status, 'error');
  assert.doesNotMatch(c.serialize(th), /FULL/, 'the full photo is never written to storage');
  assert.equal(c.deserialize('{"v":2}'), null); assert.equal(c.deserialize('garbage'), null);
  const many = c.createThread();
  for (let i = 0; i < 80; i++) c.appendUser(many, { text: String(i) });
  assert.equal(c.deserialize(c.serialize(many)).msgs.length, c.MAX_MSGS);
  const r = c.fromSessionTurns([{ query: 'phở', reply: 'Măm gợi ý phở', options: [{ dish_id: 'DISH-101', dish_name: 'Phở' }], at: '2026-11-29T05:00:00Z' },
    { query: '[ảnh]', images: 2, reply: 'Măm thấy 3 thứ', kind: 'vision' }, { query: 'cũ', reply: null }]);
  assert.deepEqual(plain(r.msgs.map(m => m.role)), ['user', 'mam', 'user', 'mam']);
  assert.equal(r.msgs[2].text, ''); assert.equal(r.msgs[2].image_count, 2);
  assert.equal(c.storageKey(jwt('usr-9')), 'tov_mam_thread_v1:usr-9');
  assert.equal(c.storageKey(null), 'tov_mam_thread_v1:anon');
  assert.deepEqual(plain(c.fitSize(4032, 3024)), { w: 1024, h: 768 });
  assert.deepEqual(plain(c.fitSize(800, 600)), { w: 800, h: 600 }, 'never upscales');
});

test('runtime: unlimited back-and-forth — every message kept, input cleared, persisted per account', async () => {
  const { chat, calls, storage } = loadRuntime({ fetchImpl: chatServer });
  await chat.load();
  for (const q of ['Tối nay 2 người 200k', 'Rẻ hơn chút', 'cảm ơn Măm', 'Măm là ai?', 'Đổi món khác']) {
    chat.state.drafts.mobile = q;
    await chat.send('mobile');
    assert.equal(chat.state.drafts.mobile, '', 'input cleared after send');
  }
  const msgs = chat.state.th.msgs;
  assert.equal(msgs.length, 10);
  assert.deepEqual(plain(msgs.filter(m => m.role === 'user').map(m => m.text)), ['Tối nay 2 người 200k', 'Rẻ hơn chút', 'cảm ơn Măm', 'Măm là ai?', 'Đổi món khác']);
  assert.ok(msgs.filter(m => m.role === 'mam').every(m => m.status === 'ok'));
  const posts = calls.filter(c => c.url === '/api/v1/chat');
  assert.deepEqual(plain(posts.map(c => Object.keys(c.body).sort())), [['new_conversation', 'query'], ...Array(4).fill(['conversation_id', 'query'])], 'API field is query; first message opens a conversation');
  assert.equal(new Set(posts.slice(1).map(c => c.body.conversation_id)).size, 1, 'every follow-up goes to the same conversation');
  assert.equal(threadKeys(storage, 'gst-1').length, 1);
  const saved = JSON.parse(storage.m[threadKeys(storage, 'gst-1')[0]]);
  assert.equal(saved.msgs.length, 10);
  const idx = JSON.parse(storage.m['tov_mam_convs_v1:gst-1']);
  assert.equal(idx.convs.length, 1); assert.equal(idx.convs[0].title, 'Tối nay 2 người 200k'); assert.equal(idx.active_id, posts[1].body.conversation_id);
  // quick-reply chips only under the latest answer
  const html = chat.threadHtml('mobile');
  assert.equal((html.match(/data-mam-qr/g) || []).length, 1);
  assert.match(html, /Tài trợ/); assert.match(html, /45\.000đ\/người · tổng ~90\.000đ/);
  assert.match(html, /♡ Thích/); assert.match(html, /↻ Đổi món/); assert.match(html, /✓ Đã ăn/);
  assert.match(chat.threadHtml('desktop'), /w-9 h-9[^"]*text-\[10px\] leading-none/, 'desktop avatar "Măm" fits');
});

test('runtime: send disabled while in flight (no duplicate), empty text never sent', async () => {
  let release;
  const { chat, calls } = loadRuntime({ fetchImpl: (url, init) => url === '/api/v1/chat' ? new Promise(r => { release = () => r(res(answer('a'))); }) : chatServer(url, init) });
  await chat.load();
  chat.state.drafts.mobile = '   ';
  await chat.send('mobile');
  assert.equal(calls.filter(c => c.url === '/api/v1/chat').length, 0);
  chat.state.drafts.mobile = 'một';
  const first = chat.send('mobile');
  await new Promise(r => setTimeout(r, 0));
  assert.equal(chat.state.busy, true);
  assert.match(chat.threadHtml('mobile'), /Măm đang soạn…/);
  chat.state.drafts.mobile = 'hai';
  await chat.send('mobile');
  assert.equal(calls.filter(c => c.url === '/api/v1/chat').length, 1);
  assert.match(chat.composerHtml('mobile'), /data-mam-act="send"[^>]*disabled/);
  release(); await first;
  assert.equal(chat.state.busy, false);
  assert.equal(chat.state.drafts.mobile, 'hai', 'the draft typed meanwhile is kept');
});

test('runtime: error → bubble with "Thử lại" (thread kept), retry fills the same bubble; 413 has no retry', async () => {
  let fail = true;
  const { chat, calls } = loadRuntime({ fetchImpl: (url, init) => {
    if (url === '/api/v1/chat' && fail) return res({ error: 'Máy chủ lỗi' }, 500);
    return chatServer(url, init);
  } });
  await chat.load();
  chat.state.drafts.mobile = 'Tối nay ăn gì';
  await chat.send('mobile');
  const err = chat.state.th.msgs[1];
  assert.equal(err.status, 'error'); assert.match(err.error, /Máy chủ lỗi/);
  assert.match(chat.threadHtml('mobile'), /data-mam-act="retry"[^>]*>↻ Thử lại/);
  assert.equal(chat.state.th.msgs[0].text, 'Tối nay ăn gì', 'the question stays in the thread');
  fail = false;
  await chat.retry(err.id);
  assert.equal(chat.state.th.msgs.length, 2);
  assert.equal(chat.state.th.msgs[1].status, 'ok');
  assert.equal(calls.filter(c => c.url === '/api/v1/chat').at(-1).body.query, 'Tối nay ăn gì');
  const big = loadRuntime({ fetchImpl: (url, init) => url === '/api/v1/chat' ? res({ error: 'Ảnh quá lớn' }, 413) : chatServer(url, init) });
  await big.chat.load();
  big.chat.state.att.mobile = [{ id: 'a1', full: 'data:image/jpeg;base64,FULL', thumb: 'data:image/jpeg;base64,THUMB' }];
  await big.chat.send('mobile');
  assert.equal(big.chat.state.th.msgs[1].retry, null);
  assert.doesNotMatch(big.chat.threadHtml('mobile'), /data-mam-act="retry"/);
});

test('runtime: photos — full image sent once, thumbnail kept on the device, ≤3; consent markup is inline', async () => {
  const { chat, calls, storage } = loadRuntime({ fetchImpl: (url, init) => url === '/api/v1/chat'
    ? res({ conversation: { id: 'L-photo01', local: true, created: true }, reply: 'Măm thấy 2 thứ', kind: 'vision', ai_label: 'Măm AI', ai_source: 'llm', vision: { type: 'ingredients', needs_confirm: true, items: [{ name_vi: 'Cà chua', qty_estimate: 4, unit: 'quả', allergy: [] }, { name_vi: 'Tôm', allergy: ['tôm'] }] } })
    : chatServer(url, init) });
  await chat.load();
  chat.state.att.mobile = [{ id: 'a1', full: 'data:image/jpeg;base64,FULLA', thumb: 'data:image/jpeg;base64,THUMBA' }];
  chat.state.drafts.mobile = 'nấu gì?';
  await chat.send('mobile');
  const post = calls.find(c => c.url === '/api/v1/chat');
  assert.deepEqual(post.body, { new_conversation: true, query: 'nấu gì?', images: ['data:image/jpeg;base64,FULLA'] });
  assert.equal(chat.state.att.mobile.length, 0, 'previews cleared after send');
  const user = chat.state.th.msgs[0];
  assert.deepEqual(plain(user.images), ['data:image/jpeg;base64,THUMBA']);
  const stored = storage.m[threadKeys(storage, 'gst-1')[0]];
  assert.match(stored, /THUMBA/); assert.doesNotMatch(stored, /FULLA/);
  const html = chat.threadHtml('mobile');
  assert.match(html, /<img src="data:image\/jpeg;base64,THUMBA" alt="Ảnh đã gửi"/);
  assert.match(html, /data-mam-act="edit-rm"/); assert.match(html, /Xác nhận \(2\)/); assert.match(html, /⚠️/);
  chat.state.consent.mobile = true;
  assert.match(chat.composerHtml('mobile'), /không lưu trên máy chủ/);
  assert.match(chat.composerHtml('mobile'), /accept="image\/\*" capture="environment"/);
  assert.match(chat.composerHtml('mobile'), /accept="image\/\*" multiple/);
});

test('runtime (guest): "+ Cuộc trò chuyện mới" keeps the old one in the history; reload restores the active one; other accounts see nothing', async () => {
  const storage = fakeStorage({ tov_token: jwt('gst-7') });
  const a = loadRuntime({ storage, fetchImpl: chatServer });
  await a.chat.load();
  a.chat.state.drafts.desktop = 'phở'; await a.chat.send('desktop');
  const first = a.chat.state.activeId;
  assert.match(first, /^L-/);
  // reload (new page) with the same device storage: active conversation restored from the device
  const b = loadRuntime({ storage, fetchImpl: chatServer });
  await b.chat.load();
  assert.equal(b.chat.state.mode, 'guest');
  assert.equal(b.chat.state.activeId, first);
  assert.equal(b.chat.state.th.msgs.length, 2);
  await b.chat.newChat();
  assert.equal(b.calls.some(c => c.url === '/api/v1/chat/session' && c.method === 'DELETE'), false, 'no server wipe: memory stays global');
  assert.equal(b.chat.state.th.msgs.length, 0); assert.equal(b.chat.state.activeId, null);
  b.chat.state.drafts.mobile = 'bún bò'; await b.chat.send('mobile');
  assert.equal(b.calls.filter(c => c.url === '/api/v1/chat').at(-1).body.new_conversation, true);
  const second = b.chat.state.activeId;
  assert.notEqual(second, first);
  assert.deepEqual(plain(b.chat.state.convs.map(c => c.id)), [second, first]);
  // open the older one again: its own thread
  await b.chat.openConversation(first);
  assert.deepEqual(plain(b.chat.state.th.msgs.map(m => m.text)), ['phở', 'Măm trả lời: phở']);
  b.chat.state.drawer.mobile = true;
  const dh = b.chat.drawerHtml('mobile');
  assert.match(dh, /Hôm nay/); assert.match(dh, /aria-current="true"/); assert.match(dh, /Phở/); assert.match(dh, /Bún bò/);
  assert.match(dh, /\+ Cuộc trò chuyện mới/); assert.match(dh, /chỉ lưu trên máy này \(tối đa 10/);
  // rename + delete (thread copy removed from the device)
  b.chat.state.renameDraft = 'Phở sáng'; await b.chat.renameConv(first);
  assert.equal(JSON.parse(storage.m['tov_mam_convs_v1:gst-7']).convs.find(c => c.id === first).title, 'Phở sáng');
  await b.chat.deleteConv(first);
  assert.equal(storage.m[`tov_mam_thread_v2:gst-7:${first}`], undefined);
  assert.equal(b.chat.state.activeId, null, 'deleting the open conversation starts an empty one');
  assert.ok(b.calls.some(c => c.url === `/api/v1/chat/conversations/${first}` && c.method === 'DELETE'), 'server forgets its LLM context');
  // another account on the same device does not see it
  const d = loadRuntime({ storage: fakeStorage({ ...storage.m, tov_token: jwt('usr-2') }), fetchImpl: chatServer });
  await d.chat.load();
  assert.equal(d.chat.state.th.msgs.length, 0); assert.equal(d.chat.state.convs.length, 0);
});

test('runtime (guest): max 10 conversations on the device, 6 h idle → a new empty one, old single thread migrated', async () => {
  const storage = fakeStorage({ tov_token: jwt('gst-8') });
  const a = loadRuntime({ storage, fetchImpl: chatServer });
  await a.chat.load();
  for (let i = 0; i < 12; i++) { await a.chat.newChat(); a.chat.state.drafts.mobile = `câu ${i}`; await a.chat.send('mobile'); }
  const idx = JSON.parse(storage.m['tov_mam_convs_v1:gst-8']);
  assert.equal(idx.convs.length, 10);
  assert.equal(threadKeys(storage, 'gst-8').length, 10, 'threads of dropped conversations removed too');
  // 6 h idle
  idx.convs[0].updated_at = Date.now() - 7 * 3600000; storage.m['tov_mam_convs_v1:gst-8'] = JSON.stringify(idx);
  const b = loadRuntime({ storage, fetchImpl: chatServer });
  await b.chat.load();
  assert.equal(b.chat.state.activeId, null); assert.equal(b.chat.state.th.msgs.length, 0); assert.equal(b.chat.state.convs.length, 10);
  // the previous version's single thread becomes one conversation
  const c = loadCore();
  const th = c.createThread(); c.appendUser(th, { text: 'gọi tôi 0901234567, lẩu thái' }); const p = c.appendPending(th); c.resolve(th, p.id, answer('x'));
  const st = fakeStorage({ tov_token: jwt('gst-9'), 'tov_mam_thread_v1:gst-9': c.serialize(th) });
  const m = loadRuntime({ storage: st, fetchImpl: chatServer });
  await m.chat.load();
  assert.equal(m.chat.state.th.msgs.length, 2); assert.equal(st.m['tov_mam_thread_v1:gst-9'], undefined);
  assert.equal(m.chat.state.convs[0].title, 'Gọi tôi, lẩu thái');
});

// Account server: conversations + 70 messages on the "server", lazy pages of 30.
function accountServer({ activeAge = 60000 } = {}) {
  const now = Date.now();
  const msgs = Array.from({ length: 70 }, (_, i) => ({ seq: i + 1, role: i % 2 ? 'assistant' : 'user', text: `tin ${i + 1}`, images: i === 0 ? 1 : 0, at: new Date(now - activeAge - (70 - i) * 1000).toISOString(),
    ...(i % 2 ? { kind: 'food_request', ai_label: 'Măm AI', ai_source: 'llm', options: [{ dish_id: 'DISH-101', dish_name: 'Phở Bò', img_key: '298' }], quick_replies: [] } : {}) }));
  const convs = [
    { id: 'M3-CONV-AAAAAAAAAAAA', title: 'Tối nay 2 người 200k', updated_at: new Date(now - activeAge).toISOString(), created_at: new Date(now - activeAge - 70000).toISOString(), message_count: 70 },
    { id: 'M3-CONV-BBBBBBBBBBBB', title: 'Ảnh nguyên liệu', updated_at: new Date(new Date(now).setHours(12, 0, 0, 0) - 86400000).toISOString(), created_at: new Date(new Date(now).setHours(12, 0, 0, 0) - 86400000).toISOString(), message_count: 4 },
    { id: 'M3-CONV-CCCCCCCCCCCC', title: 'Món chay thanh đạm', updated_at: new Date(now - 20 * 86400000).toISOString(), created_at: new Date(now - 20 * 86400000).toISOString(), message_count: 6 }];
  return (url, init) => {
    const [path, qs] = url.split('?'); const p = new URLSearchParams(qs || ''); const method = init.method || 'GET';
    if (path === '/api/v1/chat/conversations' && method === 'GET') return res({ items: convs, next_cursor: null, local: false, active_conversation_id: convs[0].id, idle_hours: 6 });
    const m = path.match(/^\/api\/v1\/chat\/conversations\/([^/]+)(\/messages)?$/);
    if (m && m[2]) {
      const before = p.has('before') ? Number(p.get('before')) : Infinity; const limit = Number(p.get('limit') || 30);
      const list = m[1] === convs[0].id ? msgs.filter(x => x.seq < before) : [];
      const page = list.slice(-limit);
      return res({ conversation: convs.find(c => c.id === m[1]), items: page, has_more: list.length > page.length, next_before: list.length > page.length ? page[0].seq : null });
    }
    if (m && method === 'PATCH') { const c = convs.find(x => x.id === m[1]); c.title = JSON.parse(init.body).title; return res({ conversation: c }); }
    if (m && method === 'DELETE') { convs.splice(convs.findIndex(x => x.id === m[1]), 1); return res({ deleted: true }); }
    if (path === '/api/v1/chat') { const body = JSON.parse(init.body); return res({ ...answer(body.query), conversation: { id: body.conversation_id || 'M3-CONV-NEWNEWNEWNEW', title: body.query, updated_at: new Date().toISOString(), message_count: 2, created: !body.conversation_id, user_message_id: '71' } }); }
    return res({});
  };
}

test('runtime (account): opens the active conversation (latest 30), older 30 on scroll-to-top, drawer groups, thumbnails per conversation', async () => {
  const storage = fakeStorage({ tov_token: jwt('usr-5'), 'tov_mam_thumbs_v1:usr-5:M3-CONV-AAAAAAAAAAAA': JSON.stringify({ 1: ['data:image/jpeg;base64,THUMB1'] }) });
  const { chat, calls } = loadRuntime({ storage, fetchImpl: accountServer() });
  await chat.load();
  assert.equal(chat.state.mode, 'account');
  assert.equal(chat.state.activeId, 'M3-CONV-AAAAAAAAAAAA');
  assert.equal(chat.state.th.msgs.length, 30); assert.equal(chat.state.th.msgs[0].text, 'tin 41');
  assert.equal(chat.state.hasMore, true);
  let html = chat.threadHtml('mobile');
  assert.match(html, /Xem tin cũ hơn/); assert.doesNotMatch(html, /data-mam-welcome/, 'welcome only at the very beginning');
  assert.match(html, /💬 Tối nay 2 người 200k/);
  await chat.loadOlder();
  assert.equal(chat.state.th.msgs.length, 60); assert.equal(chat.state.th.msgs[0].text, 'tin 11');
  await chat.loadOlder();
  assert.equal(chat.state.th.msgs.length, 70); assert.equal(chat.state.hasMore, false);
  assert.deepEqual(plain(chat.state.th.msgs[0].images), ['data:image/jpeg;base64,THUMB1'], 'thumbnail from the device');
  assert.match(chat.threadHtml('mobile'), /data-mam-welcome/);
  assert.deepEqual(plain(calls.filter(c => c.url.includes('/messages')).map(c => c.url.split('?')[1])), ['limit=30', 'limit=30&before=41', 'limit=30&before=11']);
  // drawer: Hôm nay / Hôm qua / Cũ hơn, active highlighted
  chat.state.drawer.desktop = true;
  const dh = chat.drawerHtml('desktop');
  assert.ok(dh.indexOf('Hôm nay') < dh.indexOf('Hôm qua') && dh.indexOf('Hôm qua') < dh.indexOf('Cũ hơn'));
  assert.match(dh, /aria-current="true"[^>]*>\s*<div[^>]*>Tối nay 2 người 200k/);
  assert.match(dh, /Lưu tối đa 50 cuộc trò chuyện trong 90 ngày/);
  // a message with a photo goes to the open conversation; its thumbnail is kept under the conversation
  chat.state.att.mobile = [{ id: 'a1', full: 'data:image/jpeg;base64,FULLX', thumb: 'data:image/jpeg;base64,THUMBX' }];
  await chat.send('mobile');
  const post = calls.filter(c => c.url === '/api/v1/chat').at(-1);
  assert.equal(post.body.conversation_id, 'M3-CONV-AAAAAAAAAAAA');
  assert.deepEqual(JSON.parse(storage.m['tov_mam_thumbs_v1:usr-5:M3-CONV-AAAAAAAAAAAA'])['71'], ['data:image/jpeg;base64,THUMBX']);
  assert.doesNotMatch(JSON.stringify(storage.m), /FULLX/);
  // delete → its thumbnails go, an empty conversation is open
  await chat.deleteConv('M3-CONV-AAAAAAAAAAAA');
  assert.equal(storage.m['tov_mam_thumbs_v1:usr-5:M3-CONV-AAAAAAAAAAAA'], undefined);
  assert.equal(chat.state.activeId, null); assert.equal(chat.state.convs.length, 2);
  // opening another one switches the thread
  await chat.openConversation('M3-CONV-BBBBBBBBBBBB');
  assert.equal(chat.state.activeId, 'M3-CONV-BBBBBBBBBBBB');
  await chat.newChat();
  chat.state.drafts.mobile = 'xin chào'; await chat.send('mobile');
  assert.equal(calls.filter(c => c.url === '/api/v1/chat').at(-1).body.new_conversation, true);
  assert.equal(chat.state.activeId, 'M3-CONV-NEWNEWNEWNEW'); assert.equal(chat.state.convs[0].id, 'M3-CONV-NEWNEWNEWNEW');
});

test('runtime (account): active conversation idle > 6 h → a new empty one (the old stays in the list)', async () => {
  const { chat, calls } = loadRuntime({ storage: fakeStorage({ tov_token: jwt('usr-6') }), fetchImpl: accountServer({ activeAge: 7 * 3600000 }) });
  await chat.load();
  assert.equal(chat.state.activeId, null); assert.equal(chat.state.th.msgs.length, 0);
  assert.equal(chat.state.convs.length, 3);
  assert.equal(calls.filter(c => c.url.includes('/messages')).length, 0);
});

test('core: conversation grouping, time labels, titles, server messages → thread', () => {
  const c = loadCore();
  const now = Date.parse('2026-11-29T15:00:00+07:00');
  const g = c.groupConversations([{ id: 'a', updated_at: '2026-11-29T08:00:00+07:00' }, { id: 'b', updated_at: '2026-11-28T23:00:00+07:00' },
    { id: 'c', updated_at: '2026-11-25T10:00:00+07:00' }, { id: 'd', updated_at: '2026-10-01T10:00:00+07:00' }, { id: 'e', updated_at: '2026-11-29T14:00:00+07:00' }], now);
  assert.deepEqual(plain(g.map(x => [x.label, x.items.map(i => i.id)])), [['Hôm nay', ['e', 'a']], ['Hôm qua', ['b']], ['7 ngày trước', ['c']], ['Cũ hơn', ['d']]]);
  assert.equal(c.timeLabel('2026-11-29T08:05:00+07:00', now), '08:05');
  assert.equal(c.timeLabel('2026-10-01T10:00:00+07:00', now), '01/10');
  assert.equal(c.timeLabel('2025-10-01T10:00:00+07:00', now), '01/10/2025');
  assert.equal(c.localTitle('', 'fridge', 1), 'Ảnh tủ lạnh');
  assert.equal(c.localTitle('tôi tên Long, cho 3 người ăn tối nay ở gần chợ Biên Hòa nhé'), 'Tôi, cho 3 người ăn tối nay ở gần chợ…');
  assert.equal(c.shouldStartNew(now - 6.1 * 3600000, now), true); assert.equal(c.shouldStartNew(now - 5 * 3600000, now), false);
  const th = c.fromServerMessages([{ seq: 1, role: 'user', text: '', images: 2, at: '2026-11-29T08:00:00+07:00' },
    { seq: 2, role: 'assistant', text: 'Măm thấy', kind: 'vision', vision: { type: 'ingredients', needs_confirm: true, items: [{ name_vi: 'Cà chua' }] } },
    { seq: 3, role: 'assistant', text: 'Món nấu được', kind: 'ingredient_dishes', suggestions: [{ dish_id: 'DISH-1', dish_name: 'Canh', matched: ['cà chua'], missing: [], missing_count: 0 }] }]);
  assert.equal(th.msgs[0].image_count, 2);
  assert.equal(th.msgs[1].edit.confirmed, true, 'already confirmed earlier');
  assert.equal(th.msgs[2].suggestions[0].matched, 1);
  const idx = { convs: [], active_id: null };
  for (let i = 0; i < 12; i++) c.guestUpsert(idx, { id: 'L-' + i, updated_at: now + i });
  assert.equal(idx.convs.length, 10); assert.equal(idx.convs[0].id, 'L-11');
});

test('screen template + shell wiring: M3-S04 renders the thread and composer, desktop panel mounts the same thread', () => {
  const screens = fs.readFileSync(new URL('../ui-design/src/screens_m3_m4_m5_m8.js', import.meta.url), 'utf8');
  const s04 = screens.slice(screens.indexOf("'M3-S04': {"), screens.indexOf("'M3-S05': {"));
  assert.match(s04, /c\.threadHtml\('mobile'\)/); assert.match(s04, /c\.composerHtml\('mobile'\)/);
  assert.match(s04, /data-mam-act="new"/); assert.match(s04, /data-mam-act="history"/); assert.match(s04, /c\.drawerHtml\('mobile'\)/);
  assert.doesNotMatch(s04, /anh Long|liveChatReply/);
  const shell = fs.readFileSync(new URL('../ui-design/src/app_shell.html', import.meta.url), 'utf8');
  assert.match(shell, /id="live-chat-messages" data-mam-thread="desktop"/);
  assert.match(shell, /data-mam-composer-slot="desktop"/);
  assert.match(shell, /data-mam-drawer="desktop"/); assert.match(shell, /☰ Lịch sử/); assert.match(shell, /\+ Cuộc trò chuyện mới/);
  const build = fs.readFileSync(new URL('../ui-design/build.js', import.meta.url), 'utf8');
  assert.match(build, /'mam_chat\.js', 'admin_dish_forms\.js'/, 'bundled before product_runtime');
  // Enter sends, Shift+Enter is a newline, IME composition never sends
  assert.match(SRC, /e\.key === "Enter" && !e\.shiftKey && !e\.isComposing && e\.keyCode !== 229/);
});
