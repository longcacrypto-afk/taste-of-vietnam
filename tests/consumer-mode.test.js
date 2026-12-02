// Consumer mode: product routes show no design-studio screen codes; Studio stays gated.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import http from 'node:http';
import { once } from 'node:events';
import { serveUiPage } from '../ui-design/servePages.js';

const src = f => fs.readFileSync(new URL(`../ui-design/src/${f}`, import.meta.url), 'utf8');
const CODE = /(?:M\d{1,2}|W)-S\d{2}|\((?:M\d{1,2}|W)\)/;

function loadConsumer(pathname = '/', search = '', meta = false) {
  const nodes = [];
  const w = { location: { pathname, search }, URLSearchParams, NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { observe() {} disconnect() {} } };
  w.document = { title: 'M3-S04 · Studio', documentElement: { setAttribute(k, v) { w.mode = v; } }, body: {},
    querySelector: s => (s.startsWith('meta') && meta ? {} : null),
    createTreeWalker: () => ({ i: 0, nextNode() { return nodes[this.i++] || null; } }) };
  w.window = w;
  vm.createContext(w);
  vm.runInContext(src('consumer_mode.js'), w);
  return w;
}

test('consumer_mode.js strips every screen code the templates show, keeps the words', () => {
  const { TOV_CONSUMER: C } = loadConsumer();
  assert.ok(C, 'active on "/"');
  const samples = {
    'M3-S02 · Gợi ý hôm nay': 'Gợi ý hôm nay', 'Bảo mật (M1-S10)': 'Bảo mật', 'Món ăn (M2)': 'Món ăn',
    '✨ Đăng nhập & Vào Bảng Điều Khiển Quán (M6-S02) →': '✨ Đăng nhập & Vào Bảng Điều Khiển Quán →',
    'Cài đặt · M1-S09 · Cá nhân hóa': 'Cài đặt · Cá nhân hóa', 'M3-S04 & M3-S05 · Chat': 'Chat', 'Phở 480 kcal': 'Phở 480 kcal'
  };
  for (const [a, b] of Object.entries(samples)) assert.equal(C.clean(a).trim(), b, a);
  assert.equal(C.clean('✨ M6-S02').replace(/[^\p{L}\p{N}]/gu, ''), '', 'badge left without words (hidden)');
  // Every text fragment in the screen templates, shell and live modules that carries a code.
  const files = ['screens_m1_m2.js', 'screens_m3_m4_m5_m8.js', 'screens_web_m6_m7.js', 'screens_m9_m10_expansion.js', 'app_shell.html',
    ...fs.readdirSync(new URL('../ui-design/src/live/', import.meta.url)).map(f => `live/${f}`)];
  let checked = 0;
  for (const f of files) {
    for (const m of src(f).matchAll(/[^'"`<>{}]*(?:(?:M\d{1,2}|W)-S\d{2}|\((?:M\d{1,2}|W)\))[^'"`<>{}]*/g)) {
      const s = m[0];
      if (/goScreen|onclick|\bid:|getAttribute|includes\(|\.test\(|data-|=>|\$\{|\/\/|\/\*|^\s*\*/.test(s)) continue;
      if (!/\s/.test(s.trim())) continue; // ids / cache keys, not visible text
      checked++;
      assert.doesNotMatch(C.clean(s), CODE, `${f}: ${s.trim().slice(0, 80)}`);
    }
  }
  assert.ok(checked > 100, `checked ${checked} template strings`);
  // Studio routes are left alone.
  assert.equal(loadConsumer('/studio').TOV_CONSUMER, undefined);
  assert.equal(loadConsumer('/', '?studio=1', true).TOV_CONSUMER, undefined, 'dev studio flag');
  assert.ok(loadConsumer('/', '?studio=1', false).TOV_CONSUMER, 'no dev marker (production) → still consumer');
});

test('bundle: consumer_mode.js loads last (after product_runtime.js and mam_ui.js); navigation keeps goScreen ids', () => {
  const b = fs.readFileSync(new URL('../ui-design/build.js', import.meta.url), 'utf8');
  // app_nav.js (phone entries, APP_NAV_PLAN Phần 1) sits between mam_ui.js and consumer_mode.js.
  // admin_console.js (khu Quản trị) may sit right after product_runtime.js so its gate wraps the runtime.
  assert.match(b, /'product_runtime\.js', (?:'admin_console\.js', )?'mam_ui\.js', 'app_nav\.js', 'web_shell\.js', 'consumer_mode\.js'\]/);
  const html = fs.readFileSync(new URL('../ui-design/index.html', import.meta.url), 'utf8');
  const i = html.lastIndexOf('<consumer-mode>') >= 0 ? html.lastIndexOf('<consumer-mode>') : html.indexOf('Consumer mode (owner complaint');
  assert.ok(i > html.indexOf('<mam-ui> Măm chat') && html.indexOf('<mam-ui> Măm chat') > html.indexOf('P2 wiring for the repo'), 'order in index.html');
  const cm = src('consumer_mode.js');
  assert.doesNotMatch(cm, /removeAttribute\(["']onclick|setAttribute\(["']onclick/, 'onclick (role navigation) untouched');
});

test('servePages: "/?studio=1" shows codes only outside production; /studio needs STUDIO_PASSWORD', async t => {
  const saved = { pw: process.env.STUDIO_PASSWORD, env: process.env.NODE_ENV };
  const server = http.createServer((req, res) => { if (!serveUiPage(req, res, new URL(req.url, 'http://x').pathname)) { res.writeHead(404); res.end(); } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => {
    for (const [k, v] of [['STUDIO_PASSWORD', saved.pw], ['NODE_ENV', saved.env]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    server.closeAllConnections(); await new Promise(r => server.close(r));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  delete process.env.STUDIO_PASSWORD;
  process.env.NODE_ENV = 'production';
  assert.doesNotMatch(await (await fetch(base + '/?studio=1')).text(), /<meta name="tov-studio-dev"/);
  assert.equal((await fetch(base + '/studio')).status, 404, 'no password configured → no Studio');
  process.env.NODE_ENV = 'development';
  assert.match(await (await fetch(base + '/?studio=1')).text(), /<head[^>]*><meta name="tov-studio-dev" content="1">/);
  process.env.STUDIO_PASSWORD = 'pw-test';
  assert.equal((await fetch(base + '/studio')).status, 401);
  const ok = await fetch(base + '/studio', { headers: { authorization: 'Basic ' + Buffer.from('x:pw-test').toString('base64') } });
  assert.equal(ok.status, 200);
  assert.doesNotMatch(await ok.text(), /<meta name="tov-studio-dev"/, 'Studio is the plain bundle');
});
