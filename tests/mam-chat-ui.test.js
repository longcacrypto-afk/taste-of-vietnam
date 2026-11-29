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
const chatServer = (url, init) => {
  if (url === '/api/v1/chat/session' && (init.method || 'GET') === 'GET') return res({ turns: [] });
  if (url === '/api/v1/chat/session') return res({ cleared: true });
  return res(answer(JSON.parse(init.body).query));
};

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
  assert.deepEqual(plain(posts.map(c => Object.keys(c.body))), Array(5).fill(['query']), 'API field is query');
  const saved = JSON.parse(storage.m['tov_mam_thread_v1:gst-1']);
  assert.equal(saved.msgs.length, 10);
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
    ? res({ reply: 'Măm thấy 2 thứ', kind: 'vision', ai_label: 'Măm AI', ai_source: 'llm', vision: { type: 'ingredients', needs_confirm: true, items: [{ name_vi: 'Cà chua', qty_estimate: 4, unit: 'quả', allergy: [] }, { name_vi: 'Tôm', allergy: ['tôm'] }] } })
    : chatServer(url, init) });
  await chat.load();
  chat.state.att.mobile = [{ id: 'a1', full: 'data:image/jpeg;base64,FULLA', thumb: 'data:image/jpeg;base64,THUMBA' }];
  chat.state.drafts.mobile = 'nấu gì?';
  await chat.send('mobile');
  const post = calls.find(c => c.url === '/api/v1/chat');
  assert.deepEqual(post.body, { query: 'nấu gì?', images: ['data:image/jpeg;base64,FULLA'] });
  assert.equal(chat.state.att.mobile.length, 0, 'previews cleared after send');
  const user = chat.state.th.msgs[0];
  assert.deepEqual(plain(user.images), ['data:image/jpeg;base64,THUMBA']);
  const stored = storage.m['tov_mam_thread_v1:gst-1'];
  assert.match(stored, /THUMBA/); assert.doesNotMatch(stored, /FULLA/);
  const html = chat.threadHtml('mobile');
  assert.match(html, /<img src="data:image\/jpeg;base64,THUMBA" alt="Ảnh đã gửi"/);
  assert.match(html, /data-mam-act="edit-rm"/); assert.match(html, /Xác nhận \(2\)/); assert.match(html, /⚠️/);
  chat.state.consent.mobile = true;
  assert.match(chat.composerHtml('mobile'), /không lưu trên máy chủ/);
  assert.match(chat.composerHtml('mobile'), /accept="image\/\*" capture="environment"/);
  assert.match(chat.composerHtml('mobile'), /accept="image\/\*" multiple/);
});

test('runtime: "Cuộc trò chuyện mới" clears server session + device copy; reload restores; server fallback', async () => {
  const storage = fakeStorage({ tov_token: jwt('gst-7') });
  const a = loadRuntime({ storage, fetchImpl: chatServer });
  await a.chat.load();
  a.chat.state.drafts.desktop = 'phở'; await a.chat.send('desktop');
  // reload (new page) with the same device storage: thread restored, no server call needed
  const b = loadRuntime({ storage, fetchImpl: chatServer });
  await b.chat.load();
  assert.equal(b.chat.state.th.msgs.length, 2);
  assert.equal(b.calls.filter(c => c.url === '/api/v1/chat/session').length, 0);
  await b.chat.newChat();
  assert.ok(b.calls.some(c => c.url === '/api/v1/chat/session' && c.method === 'DELETE'));
  assert.equal(b.chat.state.th.msgs.length, 0);
  assert.equal(storage.m['tov_mam_thread_v1:gst-7'], undefined);
  // another device: nothing local → GET /chat/session
  const c = loadRuntime({ storage: fakeStorage({ tov_token: jwt('gst-7') }), fetchImpl: (url, init) => url === '/api/v1/chat/session'
    ? res({ turns: [{ query: 'bún bò', reply: 'Măm gợi ý bún bò', options: [], at: '2026-11-29T05:00:00Z' }] }) : chatServer(url, init) });
  await c.chat.load();
  assert.deepEqual(plain(c.chat.state.th.msgs.map(m => m.text)), ['bún bò', 'Măm gợi ý bún bò']);
  // another account on the same device does not see it
  const d = loadRuntime({ storage: fakeStorage({ ...storage.m, tov_token: jwt('usr-2'), 'tov_mam_thread_v1:gst-7': a.storage.m['tov_mam_thread_v1:gst-7'] || '' }), fetchImpl: chatServer });
  await d.chat.load();
  assert.equal(d.chat.state.th.msgs.length, 0);
});

test('screen template + shell wiring: M3-S04 renders the thread and composer, desktop panel mounts the same thread', () => {
  const screens = fs.readFileSync(new URL('../ui-design/src/screens_m3_m4_m5_m8.js', import.meta.url), 'utf8');
  const s04 = screens.slice(screens.indexOf("'M3-S04': {"), screens.indexOf("'M3-S05': {"));
  assert.match(s04, /c\.threadHtml\('mobile'\)/); assert.match(s04, /c\.composerHtml\('mobile'\)/);
  assert.match(s04, /data-mam-act="new"/); assert.doesNotMatch(s04, /anh Long|liveChatReply/);
  const shell = fs.readFileSync(new URL('../ui-design/src/app_shell.html', import.meta.url), 'utf8');
  assert.match(shell, /id="live-chat-messages" data-mam-thread="desktop"/);
  assert.match(shell, /data-mam-composer-slot="desktop"/);
  const build = fs.readFileSync(new URL('../ui-design/build.js', import.meta.url), 'utf8');
  assert.match(build, /'mam_chat\.js', 'admin_dish_forms\.js'/, 'bundled before product_runtime');
  // Enter sends, Shift+Enter is a newline, IME composition never sends
  assert.match(SRC, /e\.key === "Enter" && !e\.shiftKey && !e\.isComposing && e\.keyCode !== 229/);
});
