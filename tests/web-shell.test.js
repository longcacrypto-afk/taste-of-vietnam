// APP_NAV_PLAN Phần 3: web-app shell on wide screens — real URLs (/app/*), Back, sidebar by role.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import http from 'node:http';
import { once } from 'node:events';
import { serveUiPage } from '../ui-design/servePages.js';

const SRC = 'ui-design/src/';
const read = (f) => fs.readFileSync(SRC + f, 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

// Boot app_nav.js + web_shell.js in a tiny fake browser on a product route.
function boot({ path = '/', width = 1400, role } = {}) {
  const pushed = [];
  const listeners = {};
  const nav = { innerHTML: '', setAttribute() {} };
  const classes = new Set(['pwa-mobile-mode', ...(width >= 1024 ? ['web-app-mode'] : [])]);
  const win = {
    innerWidth: width,
    location: { pathname: path, search: '' },
    history: {
      pushState: (s, _t, u) => { pushed.push(['push', u, s]); win.location.pathname = u; },
      replaceState: (s, _t, u) => { pushed.push(['replace', u, s]); win.location.pathname = u; },
    },
    document: { body: { classList: { contains: (c) => classes.has(c), toggle() {}, add: (c) => classes.add(c) }, prepend() {} },
      createElement: () => nav, querySelector: () => null },
    addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(role ? { role } : { guest: true }) }),
    appState: { activeScreenId: 'M3-S01' },
    P2: { state: { dish: null, place: null } },
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(`var location=window.location,history=window.history,document=window.document;
    var screensOpened=[]; function goScreen(id){ screensOpened.push(id); appState.activeScreenId=id; }`, ctx);
  vm.runInContext(read('app_nav.js'), ctx);
  vm.runInContext(read('web_shell.js'), ctx);
  return { win, ctx, nav, pushed, listeners, opened: () => vm.runInContext('screensOpened', ctx) };
}

test('routes: pathFor/parse round-trip for named, dish, place and generic module screens', () => {
  const { win } = boot({ width: 430 });
  const W = win.WEB_SHELL;
  assert.equal(W.pathFor('M3-S01'), '/app');
  assert.equal(W.pathFor('M3-S04'), '/app/mam');
  assert.equal(W.pathFor('M4-S01'), '/app/quan');
  assert.equal(W.pathFor('M2-S04', { dish: 'DISH-D001' }), '/app/mon/DISH-D001');
  assert.equal(W.pathFor('M2-S07', { dish: 'DISH-101' }), '/app/mon/DISH-101/nau');
  assert.equal(W.pathFor('M4-S04', { place: 'PLACE-1' }), '/app/quan/PLACE-1/thuc-don');
  assert.equal(W.pathFor('M11-S01'), '/app/thuc-don-tuan');
  assert.equal(W.pathFor('M9-S03'), '/app/quan-tri/3');
  assert.deepEqual(plain(W.parse('/app/mon/DISH-D001')), { id: 'M2-S04', dish: 'DISH-D001' });
  assert.deepEqual(plain(W.parse('/app/quan/PLACE-1/thuc-don')), { id: 'M4-S04', place: 'PLACE-1' });
  assert.deepEqual(plain(W.parse('/app/mam/')), { id: 'M3-S04' });
  assert.deepEqual(plain(W.parse('/')), { id: 'M3-S01' });
  assert.equal(W.parse('/app/tu-lanh').id, 'M18-S01');
  assert.equal(W.parse('/app/quan-tri/3').id, 'M9-S03');
  assert.equal(W.parse('/app/khong-co').unknown, true);
  assert.equal(W.parse('/app/mon/<script>').unknown, true, 'bad ids are not opened');
  // Every screen id maps to a path that parses back to itself.
  const ids = ['M1-S09', 'M2-S01', 'M2-S08', 'M3-S03', 'M5-S02', 'M6-S02', 'M10-S01', 'M17-S02', 'M20-S02', 'W-S01', 'W-S05'];
  for (const id of ids) assert.equal(W.parse(W.pathFor(id)).id, id, id);
});

test('history: goScreen pushes a real URL, popstate (Back) reopens the screen, direct visit opens it', () => {
  const b = boot({ path: '/' });
  vm.runInContext("goScreen('M3-S04')", b.ctx);
  assert.equal(b.win.location.pathname, '/app/mam');
  assert.ok(b.pushed.some(([k, u]) => k === 'push' && u === '/app/mam'));
  vm.runInContext("goScreen('M2-S01')", b.ctx);
  assert.equal(b.win.location.pathname, '/app/kham-pha');
  // Back: the browser restores the earlier state and fires popstate.
  b.win.location.pathname = '/app/mam';
  const pushes = b.pushed.filter(([k]) => k === 'push').length;
  b.listeners.popstate.forEach((fn) => fn({ state: { tovScreen: 'M3-S04' } }));
  assert.equal(b.win.appState.activeScreenId, 'M3-S04');
  assert.equal(b.pushed.filter(([k]) => k === 'push').length, pushes, 'Back does not push a new entry');
  // Direct visit / reload on a dish URL.
  const d = boot({ path: '/app/mon/DISH-D001' });
  assert.equal(d.win.appState.activeScreenId, 'M2-S04');
  assert.equal(d.win.P2.state.dish, 'DISH-D001');
  // Unknown path falls back to Home and rewrites the URL.
  const u = boot({ path: '/app/khong-co' });
  assert.equal(u.win.appState.activeScreenId, 'M3-S01');
  assert.equal(u.win.location.pathname, '/app');
});

async function sidebarFor(role) {
  const b = boot({ role });
  await new Promise((r) => setTimeout(r, 10));
  b.win.WEB_SHELL.renderNav();
  return b.nav.innerHTML;
}
const navIds = (html) => [...html.matchAll(/data-web-nav="([^"]+)"/g)].map((m) => m[1]);

test('sidebar (>=1024px): main entries + role rows from GET /auth/me', async () => {
  const guest = await sidebarFor(undefined);
  for (const label of ['Trang chủ', 'Khám phá', 'Măm', 'Quán gần', 'Đã lưu', 'Tiện ích', 'Profile']) assert.ok(guest.includes(label), label);
  assert.deepEqual(navIds(guest).slice(0, 5), ['M3-S01', 'M2-S01', 'M3-S04', 'M4-S01', 'M2-S08']);
  assert.ok(navIds(guest).includes('M1-S09'));
  assert.ok(navIds(guest).includes('M1-S01'), 'guest gets Đăng nhập');
  assert.doesNotMatch(guest, /data-web-nav-role/);
  assert.doesNotMatch(guest, /M\d{1,2}-S\d{2}<|>\s*M\d{1,2}-S\d{2}/, 'no screen codes as visible text');

  const user = await sidebarFor('user');
  // sweep ops: a plain account sees only "Nhận quán" (M6-S01) under Quản lý quán, no admin group
  assert.match(user, /data-web-nav-role="merchant"/);
  assert.doesNotMatch(user, /data-web-nav-role="admin"/);
  assert.ok(navIds(user).includes('M6-S01') && !navIds(user).some((i) => /^M7-|^M6-S0[2-9]/.test(i)));
  assert.ok(!navIds(user).includes('M1-S01'));

  const merchant = await sidebarFor('merchant_owner');
  assert.match(merchant, /data-web-nav-role="merchant"/);
  assert.doesNotMatch(merchant, /data-web-nav-role="admin"/);
  for (const id of ['M6-S02', 'M6-S01', 'M7-S01']) assert.ok(navIds(merchant).includes(id), id);
  assert.ok(merchant.includes('Quản lý quán'));

  const admin = await sidebarFor('super_admin');
  assert.match(admin, /data-web-nav-role="admin"/);
  for (const id of ['M9-S01', 'M10-S01', 'M17-S01']) assert.ok(navIds(admin).includes(id), id);
  assert.ok(!navIds(admin).includes('M6-S02'));

  const mod = await sidebarFor('content_moderator');
  assert.ok(navIds(mod).includes('M9-S01'));
  assert.ok(!navIds(mod).includes('M10-S01'));
});

test('sidebar: Tiện ích expands to the Home utilities list; phones (<1024px) get no sidebar', async () => {
  const b = boot({});
  await new Promise((r) => setTimeout(r, 10));
  b.win.WEB_SHELL.toggleUtilities();
  const ids = navIds(b.nav.innerHTML);
  for (const id of ['M3-S03', 'M11-S01', 'M18-S01', 'M20-S01']) assert.ok(ids.includes(id), id);
  const phone = boot({ width: 430 });
  phone.win.WEB_SHELL.renderNav();
  assert.equal(phone.nav.innerHTML, '', 'no sidebar on phones');
  // CSS: sidebar only in web-app-mode, phone bottom bar hidden only there.
  const shell = read('app_shell.html');
  assert.match(shell, /#web-shell-nav \{ display: none; \}/);
  assert.match(shell, /body\.web-app-mode \.phone-frame > nav \{ display: none !important; \}/);
  assert.match(shell, /isAppRoute && window\.innerWidth >= 1024\) document\.body\.classList\.add\('web-app-mode'\)/);
});

test('server: /app/* serves the app page; files and other paths do not; /studio stays gated', async (t) => {
  const saved = process.env.STUDIO_PASSWORD;
  const server = http.createServer((req, res) => { if (!serveUiPage(req, res, new URL(req.url, 'http://x').pathname)) { res.writeHead(404); res.end(); } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { server.close(); if (saved === undefined) delete process.env.STUDIO_PASSWORD; else process.env.STUDIO_PASSWORD = saved; });
  const base = `http://127.0.0.1:${server.address().port}`;
  const code = async (p, h) => (await fetch(base + p, { method: 'HEAD', headers: h })).status;
  for (const p of ['/', '/app', '/app/mam', '/app/mon/DISH-D001', '/app/quan/PLACE-1/thuc-don']) assert.equal(await code(p), 200, p);
  for (const p of ['/app/x.js', '/apps', '/app/../etc/passwd', '/khac']) assert.equal(await code(p), 404, p);
  delete process.env.STUDIO_PASSWORD;
  assert.equal(await code('/studio'), 404);
  process.env.STUDIO_PASSWORD = 'pw';
  assert.equal(await code('/studio'), 401);
  assert.equal(await code('/studio', { Authorization: 'Basic ' + Buffer.from('x:pw').toString('base64') }), 200);
});

test('bundle: web_shell.js is in index.html; the 18-tab Live App grid is not on product routes', () => {
  const html = fs.readFileSync('ui-design/index.html', 'utf8');
  assert.ok(html.includes(read('web_shell.js')), 'index.html rebuilt with web_shell.js');
  const shell = read('app_shell.html');
  // Product routes always take the app branch (phone or web-app shell); the studio/grid branch
  // needs the dev marker (non-production) or /studio.
  assert.match(shell, /const isAppRoute = \(isProductRoute && !devStudio\)/);
});

test('Phần 4: sidebar role group lights exactly one row (M6-S02 ≠ M6-S01)', async () => {
  const b = boot({ role: 'merchant' });
  await new Promise((r) => setTimeout(r, 10));
  for (const [screen, want] of [['M6-S02', 'M6-S02'], ['M6-S01', 'M6-S01'], ['M6-S05', 'M6-S02'], ['M7-S03', 'M7-S01']]) {
    b.win.appState.activeScreenId = screen;
    b.win.WEB_SHELL.renderNav();
    const lit = [...b.nav.innerHTML.matchAll(/data-web-nav="([^"]+)"\s+aria-current="page"/g)].map((m) => m[1]).filter((x) => /^M[67]-/.test(x));
    assert.deepEqual(lit, [want], screen);
  }
});

test('Phần 4: home (M3-S01) loading shows a skeleton, no back button / "Gợi ý bữa ăn" header', () => {
  const src = read('product_runtime.js');
  const i = src.indexOf('if (id === "M3-S01") {\n      const sk');
  assert.ok(i > 0 && i < src.indexOf('// Reuse the screen\'s own original header'), 'M3-S01 branch before the generic header');
  const branch = src.slice(i, src.indexOf('// Reuse the screen\'s own original header'));
  assert.match(branch, /data-home-loading/);
  assert.doesNotMatch(branch, /mobileHeader|Gợi ý bữa ăn/);
});

test('Phần 4: wide layout per screen (grid / split / chat / profile / week / default) and CSS only under web-app-mode', () => {
  const { win } = boot({ width: 1400 });
  const L = win.WEB_SHELL.layoutFor;
  for (const id of ['M3-S01', 'M2-S01', 'M2-S02', 'M2-S03', 'M2-S08']) assert.equal(L(id), 'grid', id);
  assert.equal(L('M4-S01'), 'split');
  assert.equal(L('M4-S02'), 'split');
  assert.equal(L('M3-S04'), 'chat');
  assert.equal(L('M1-S09'), 'profile');
  assert.equal(L('M11-S01'), 'week');
  for (const id of ['M2-S04', 'M11-S02', 'M18-S01', 'M3-S03', 'M9-S01']) assert.equal(L(id), 'default', id);
  const shell = read('app_shell.html');
  const css = shell.slice(shell.indexOf('Phần 4 wide layouts'), shell.indexOf('The global .hidden fallback'));
  assert.ok(css.length > 200);
  for (const line of css.split('\n').filter((l) => /\{/.test(l))) assert.match(line, /body\.web-app-mode/, line);
  assert.match(shell, /body\.web-app-mode \.phone-frame \{\n\s*max-width: 960px/);
});

test('Phần 4: bottom bar — M4/M5 light Home, "Saved" only on M2-S08', () => {
  const shell = read('app_shell.html');
  assert.match(shell, /const isSaved = scr\.id === 'M2-S08';/);
  assert.match(shell, /\/\^M\[45\]-\/\.test\(scr\.id\)/);
});

test('Phần 4: Tiện ích is one swipe row on phones (all 12 in one row), grid on wide screens', () => {
  const src = read('app_nav.js');
  assert.match(src, /data-app-nav-grid class="flex gap-1 overflow-x-auto/);
  assert.match(read('app_shell.html'), /body\.web-app-mode \[data-app-nav-grid\] \{ display: grid !important; grid-template-columns: repeat\(6/);
});

test('Phần 4: desktop Explore has "Toàn quốc" region and the "Dữ liệu demo" pill; no PostGIS wording', () => {
  const shell = read('app_shell.html');
  assert.match(shell, /filterExploreRegion\('toan_quoc'\)" id="reg-toan_quoc"[^>]*>Toàn quốc</);
  assert.match(shell, /dish\.is_demo === true \? '<span data-demo-pill/);
  const rt = read('product_runtime.js');
  assert.match(rt, /\[\/PostGIS Geo Search\/g, "Tìm quán trên bản đồ"\]/);
});

test('Phần 4: W-S01 top nav (only way to W-S05) is shown on product routes despite the .hidden fallback', () => {
  assert.match(read('app_shell.html'), /body\.pwa-mobile-mode \.hidden\.md\\:flex \{ display: flex !important;/);
  assert.match(read('screens_web_m6_m7.js'), /<nav class="hidden md:flex[^]*?goScreen\('W-S05'\)/);
});

test('Phần 4: phones keep the desktop-design screens\' own nav (M6/M7/M9/M10/M17 sub-screens reachable)', () => {
  const shell = read('app_shell.html');
  const i = shell.indexOf('@media (max-width: 768px) {\n      body.pwa-mobile-mode #main-screens #stage-container aside:has(nav)');
  assert.ok(i > 0);
  const block = shell.slice(i, shell.indexOf('\n    }\n', i));
  assert.match(block, /aside:has\(nav\) \{ display: block !important;/);
  assert.match(block, /aside:has\(nav\) nav \{ display: flex !important; flex-wrap: nowrap !important;/);
});

test('Phần 4: first paint on product routes is an empty frame, never the design sample ("Anh Long")', () => {
  const shell = read('app_shell.html');
  assert.match(shell, /window\.appState\.bootPending = true;/);
  assert.match(shell, /const body = window\.appState\.bootPending \? '<div data-boot/);
  const rt = read('product_runtime.js');
  const at = rt.indexOf('window.appState.bootPending = false;');
  assert.ok(at > rt.indexOf('let originalStage = renderStage') && at < rt.indexOf('function paint()'), 'cleared before the first paint, outside config() (test #524 runs config() without window)');
});
