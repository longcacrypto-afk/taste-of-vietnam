// Măm chat voice (ui-design/src/mam_chat.js): browser Web Speech API only — mic (SpeechRecognition,
// vi-VN, interim text in the input, auto-send on the final result) and "Đọc trả lời" (speechSynthesis
// with a vi voice). Pure helpers + the runtime in a VM with fake speech objects.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(new URL('../ui-design/src/mam_chat.js', import.meta.url), 'utf8');
const plain = v => JSON.parse(JSON.stringify(v));
const jwt = sub => `h.${Buffer.from(JSON.stringify({ sub, role: 'guest' })).toString('base64url')}.s`;
function loadCore() {
  const ctx = vm.createContext({ module: { exports: {} }, Intl, Date, JSON, Buffer, atob });
  vm.runInContext(SRC, ctx);
  return ctx.module.exports;
}
function fakeStorage(init = {}) {
  const m = { ...init };
  return { m, getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } };
}
const res = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
function loadRuntime({ stt = true, voices = [{ lang: 'vi-VN', name: 'Linh' }], storage = fakeStorage({ tov_token: jwt('gst-v') }) } = {}) {
  const calls = [], recs = [], spoken = [];
  let cancels = 0;
  class FakeRec { constructor() { recs.push(this); this.started = false; } start() { this.started = true; } stop() { this.stopped = true; this.onend?.(); } }
  const doc = { readyState: 'complete', listeners: {}, addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
    querySelectorAll: () => [], querySelector: () => null, createElement: () => ({}), head: { appendChild() {} }, body: {}, activeElement: null };
  const ctx = vm.createContext({ document: doc, localStorage: storage, Intl, Date, JSON, Promise, atob, console, URL,
    MutationObserver: class { observe() {} }, getComputedStyle: () => ({}), requestAnimationFrame: () => 0, matchMedia: () => ({ matches: false }),
    speechSynthesis: { getVoices: () => voices, speak: u => spoken.push(u), cancel: () => { cancels++; }, addEventListener() {} },
    SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } },
    fetch: async (url, init = {}) => {
      calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
      if (url.startsWith('/api/v1/chat/conversations')) return res({ items: [], next_cursor: null, local: true, idle_hours: 6 });
      if (url === '/api/v1/chat/session') return res({ turns: [] });
      const b = JSON.parse(init.body);
      return res({ reply: '🍜 **Phở bò** hợp với bạn nè! 👍\n- Bún chả', kind: 'food_request', conversation: { id: 'L-v1', local: true, created: true }, echo: b.query });
    } });
  if (stt) ctx.webkitSpeechRecognition = FakeRec;
  ctx.window = ctx;
  vm.runInContext(SRC, ctx);
  return { chat: ctx.MAM_CHAT, calls, recs, spoken, cancels: () => cancels, storage };
}
const tick = () => new Promise(r => setTimeout(r, 0));
const result = (items, resultIndex = 0) => ({ resultIndex, results: items.map(([t, fin]) => Object.assign([{ transcript: t }], { isFinal: fin })) });

test('speechText: strips emoji, markdown, links; keeps Vietnamese words', () => {
  const c = loadCore();
  assert.equal(c.speechText('🍜 **Phở bò** nè! 👍\n- Món 1: _Bún chả_\n[xem quán](https://x.y/z) 🇻🇳'), 'Phở bò nè! Món 1: Bún chả. xem quán');
  assert.equal(c.speechText('### Gợi ý\n1) Cơm tấm ❤️\n2) Bánh mì'), 'Gợi ý. Cơm tấm. Bánh mì');
  assert.equal(c.speechText(''), '');
  assert.equal(c.speechText(null), '');
  const long = c.speechText('Câu một. '.repeat(200), 100);
  assert.ok(long.length <= 101 && long.endsWith('.'), long);
});

test('support detection + Vietnamese voice pick (none → toggle hidden)', () => {
  const c = loadCore();
  assert.deepEqual(plain({ ...c.voiceSupport({}), SR: undefined }), { stt: false, tts: false });
  assert.equal(c.voiceSupport({ webkitSpeechRecognition: function () {} }).stt, true);
  assert.equal(c.voiceSupport({ SpeechRecognition: function () {} }).stt, true);
  assert.equal(c.voiceSupport({ speechSynthesis: {}, SpeechSynthesisUtterance: function () {} }).tts, true);
  assert.equal(c.voiceSupport(null).stt, false);
  assert.equal(c.pickViVoice([{ lang: 'en-US' }, { lang: 'vi' }, { lang: 'vi-VN', name: 'A' }]).name, 'A');
  assert.equal(c.pickViVoice([{ lang: 'en-US' }, { lang: 'vi_VN', name: 'B' }]).name, 'B');
  assert.equal(c.pickViVoice([{ lang: 'en-US' }, { lang: 'fr-FR' }]), null);
  assert.equal(c.pickViVoice(undefined), null);
});

test('voiceStep: start → interim → final → sending; no speech → error text; aborted → idle', () => {
  const c = loadCore();
  let s = c.voiceStep(null, { type: 'start', base: 'cho 2 người' });
  assert.equal(s.status, 'listening');
  s = c.voiceStep(s, { type: 'result', final: '', interim: 'món ít' });
  assert.equal(c.voiceInputText(s), 'cho 2 người món ít');
  s = c.voiceStep(s, { type: 'result', final: 'món ít cay', interim: '' });
  s = c.voiceStep(s, { type: 'end' });
  assert.equal(s.status, 'sending');
  assert.equal(s.text, 'cho 2 người món ít cay');
  let e = c.voiceStep(c.voiceStep(null, { type: 'start' }), { type: 'error', code: 'not-allowed' });
  assert.equal(e.status, 'error');
  assert.match(e.error, /quyền dùng micro/);
  assert.equal(c.voiceStep(e, { type: 'end' }).status, 'error', 'end after an error keeps the message');
  assert.match(c.voiceErrorText('no-speech'), /chưa nghe thấy/);
  assert.equal(c.voiceStep(c.voiceStep(null, { type: 'start' }), { type: 'error', code: 'aborted' }).status, 'idle');
  const none = c.voiceStep(c.voiceStep(null, { type: 'start', base: 'a' }), { type: 'end' });
  assert.equal(none.status, 'idle', 'nothing final → nothing sent');
  assert.equal(c.voiceStep(null, { type: 'result', final: 'x' }).status, 'idle', 'results outside listening are ignored');
});

test('runtime: mic uses vi-VN with interim results, final result goes through POST /chat; tap again stops', async () => {
  const { chat, calls, recs } = loadRuntime();
  await chat.load();
  chat.toggleMic('mobile');
  assert.equal(recs.length, 1);
  const r = recs[0];
  assert.equal(r.lang, 'vi-VN'); assert.equal(r.interimResults, true); assert.equal(r.started, true);
  assert.equal(chat.state.voice.st.status, 'listening');
  r.onresult(result([['gợi ý món', false]]));
  assert.equal(chat.state.drafts.mobile, 'gợi ý món', 'interim text is shown in the input');
  r.onresult(result([['gợi ý món ít cay', true]]));
  r.onend();
  await tick(); await tick();
  const post = calls.filter(x => x.url === '/api/v1/chat' && x.method === 'POST');
  assert.equal(post.length, 1);
  assert.equal(post[0].body.query, 'gợi ý món ít cay', 'same /chat body as typed text');
  assert.equal(chat.state.voice.rec, null);
  // tap again while listening → stop(); nothing final → nothing sent
  chat.toggleMic('mobile'); chat.toggleMic('mobile');
  assert.equal(recs[1].stopped, true);
  await tick();
  assert.equal(calls.filter(x => x.url === '/api/v1/chat' && x.method === 'POST').length, 1);
});

test('runtime: permission denied → clear text in the composer note, nothing sent', async () => {
  const { chat, calls, recs } = loadRuntime();
  await chat.load();
  chat.toggleMic('desktop');
  recs[0].onerror({ error: 'not-allowed' });
  recs[0].onend();
  assert.match(chat.state.note.desktop, /quyền dùng micro/);
  assert.equal(calls.filter(x => x.url === '/api/v1/chat').length, 0);
});

test('runtime: no SpeechRecognition (Firefox) → mic does nothing; "Đọc trả lời" reads cleaned reply with vi voice, saved, stops on new message', async () => {
  const st = fakeStorage({ tov_token: jwt('gst-v') });
  const { chat, recs, spoken, cancels, storage } = loadRuntime({ stt: false, storage: st });
  chat.toggleMic('mobile');
  assert.equal(recs.length, 0);
  assert.equal(chat.state.speakOn, false);
  await chat.send('mobile', { text: 'phở' });
  assert.equal(spoken.length, 0, 'off by default');
  chat.toggleSpeak();
  assert.equal(storage.m.tov_mam_speak, '1');
  const before = cancels();
  await chat.send('mobile', { text: 'bún' });
  assert.ok(cancels() > before, 'a new message stops the current reading');
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].text, 'Phở bò hợp với bạn nè! Bún chả');
  assert.equal(spoken[0].voice.lang, 'vi-VN');
  chat.toggleSpeak();
  assert.equal(storage.m.tov_mam_speak, '0');
  // preference restored on reload
  const again = loadRuntime({ storage: fakeStorage({ tov_token: jwt('gst-v'), tov_mam_speak: '1' }) });
  assert.equal(again.chat.state.speakOn, true);
  // no vi voice → never speaks
  const nv = loadRuntime({ voices: [{ lang: 'en-US' }], storage: fakeStorage({ tov_token: jwt('gst-v'), tov_mam_speak: '1' }) });
  assert.equal(nv.chat.state.viVoice, null);
  await nv.chat.send('mobile', { text: 'phở' });
  assert.equal(nv.spoken.length, 0);
});

test('composer markup: mic + "Đọc trả lời" buttons start hidden (shown only when supported)', () => {
  const { chat } = loadRuntime();
  const h = chat.composerHtml('mobile');
  assert.match(h, /data-mam-act="mic"[^>]*class="hidden/);
  assert.match(h, /data-mam-act="speak"[^>]*aria-label="Đọc trả lời"[^>]*class="hidden/);
  assert.doesNotMatch(SRC, /\/api\/v1\/(stt|tts|speech)/, 'no server speech endpoint');
});
