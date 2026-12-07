// Phone navigation reachability by role (APP_NAV_PLAN Phần 1).
// BFS over goScreen(...) from Home (M3-S01): the original screen templates, the phone bottom bar,
// the live-module wiring, and the entries app_nav.js adds (Home "Tiện ích" row, sub-screen links,
// role rows in Profile M1-S09). Edges the runtime switches off are removed first.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = 'ui-design/src/';
const read = (f) => fs.readFileSync(SRC + f, 'utf8');

function loadRegistry() {
  const win = { appState: { m3State: 'success', servings: 2, searchQuery: '' } };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(`window.escHtml=v=>v==null?'':String(v);window.escJs=window.escHtml;window.safeUrl=v=>String(v||'');
    window.toTodayCard=x=>x||null;var escHtml=window.escHtml,escJs=window.escJs;`, ctx);
  for (const f of ['ui_kit.js', 'screens_m1_m2.js', 'screens_m3_m4_m5_m8.js', 'screens_web_m6_m7.js', 'screens_m9_m10_expansion.js', 'app_nav.js'])
    vm.runInContext(read(f), ctx);
  const ALL = Object.assign({}, win.SCREENS_M1_M2, win.SCREENS_M3_M4_M5_M8, win.SCREENS_WEB_M6_M7, win.SCREENS_M9_M10_EXP);
  return { ALL, NAV: win.APP_NAV };
}
const { ALL, NAV: NAV_VM } = loadRegistry();
// Plain copies (arrays from the vm realm fail deepEqual's prototype check).
const NAV = { ...NAV_VM, UTILITIES: JSON.parse(JSON.stringify(NAV_VM.UTILITIES)), SUBLINKS: JSON.parse(JSON.stringify(NAV_VM.SUBLINKS)),
  profileEntries: (r) => JSON.parse(JSON.stringify(NAV_VM.profileEntries(r))) };
const IDS = Object.keys(ALL);
const lit = (s) => [...s.matchAll(/goScreen\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
const mod = (id) => id.split('-')[0];

// Edges from the original templates.
const edges = {};
for (const id of IDS) edges[id] = new Set(lit(ALL[id].render()));

// Runtime switches these off (product_runtime.js): the "Tráng miệng" chip has no meal slot
// ("sắp có"), and Cooking Mode's finish button records the meal (P2.feedback) instead of M3-S06.
const runtime = read('product_runtime.js');
assert.match(runtime, /"Tráng miệng":\s*null/);
for (const id of IDS) if (edges[id].has('M2-S03') && /categoryRow|Tráng miệng/.test(ALL[id].render())) edges[id].delete('M2-S03');
edges['M2-S07'].delete('M3-S06');

// Runtime adds: the profile card opens taste setup (M1-S03); M1-S02 is folded into M1-S01.
assert.match(runtime, /click\(card,"goScreen\('M1-S03'\)"\)/);
edges['M1-S09'].add('M1-S03');
assert.match(runtime, /if\(id==="M1-S02"\) id="M1-S01"/);

// Live-module wiring (ui-design/src/live/*.js): in-module goScreen()/go(ctx, ...) targets.
for (const f of fs.readdirSync(SRC + 'live')) {
  const s = read('live/' + f);
  const targets = [...lit(s), ...[...s.matchAll(/go\(ctx,\s*"([^"]+)"\)/g)].map((m) => m[1])];
  for (const t of targets) for (const id of IDS) if (mod(id) === mod(t) && id !== t) edges[id].add(t);
}

// Phone bottom bar (app_shell.html), on every mobile screen.
const shell = read('app_shell.html');
const bar = shell.slice(shell.indexOf('5-Tab Bottom Bar'), shell.indexOf('</nav>', shell.indexOf('5-Tab Bottom Bar')));
const BOTTOM = lit(bar);
assert.deepEqual(BOTTOM, ['M3-S01', 'M2-S01', 'M3-S04', 'M2-S08', 'M1-S09']);

function reach(role, nav = NAV) {
  const NAV = nav;
  const out = (id) => {
    // A plain account on the claim screen (M6-S01) sees only the claim form: the server answers 403
    // to every other merchant page, so the static links of the M6 template lead nowhere for it.
    if (role === 'user' && id === 'M6-S01') return [...BOTTOM];
    const e = new Set(edges[id]);
    if (ALL[id].platform === 'mobile') BOTTOM.forEach((b) => e.add(b));
    if (id === 'M3-S01') NAV.UTILITIES.forEach((u) => e.add(u.id));
    if (NAV.SUBLINKS[id]) e.add(NAV.SUBLINKS[id].id);
    if (id === 'M1-S09') NAV.profileEntries(role).forEach((p) => e.add(p.id));
    return [...e].map((t) => (t === 'M1-S02' ? 'M1-S01' : t)).filter((t) => ALL[t]);
  };
  const seen = new Set(['M3-S01']), q = ['M3-S01'];
  while (q.length) for (const n of out(q.shift())) if (!seen.has(n)) { seen.add(n); q.push(n); }
  return seen;
}

const CONSUMER = IDS.filter((id) => /^(M[1-5]|M8|M1[1-6]|M1[89]|M20|W)-/.test(id) && id !== 'M1-S02');
const MERCHANT = IDS.filter((id) => /^M[67]-/.test(id));
const ADMIN = IDS.filter((id) => /^(M9|M10|M17)-/.test(id));
const missing = (set, want) => want.filter((id) => !set.has(id));

test('Home "Tiện ích" row: the 12 planned screens, friendly Vietnamese labels, no screen codes', () => {
  assert.deepEqual(NAV.UTILITIES.map((u) => u.id),
    ['M3-S03', 'M4-S01', 'M11-S01', 'M12-S01', 'M13-S01', 'M14-S01', 'M15-S01', 'M16-S01', 'M18-S01', 'M19-S01', 'M20-S01', 'W-S01']);
  for (const u of NAV.UTILITIES) {
    assert.ok(ALL[u.id], u.id + ' exists');
    assert.doesNotMatch(u.label, /(M\d{1,2}|W)-S\d/);
    assert.ok(u.label.length >= 3);
  }
  for (const [from, l] of Object.entries(NAV.SUBLINKS)) {
    assert.ok(ALL[from] && ALL[l.id], from + ' → ' + l.id);
    assert.doesNotMatch(l.label, /(M\d{1,2}|W)-S\d/);
  }
});

test('Profile role rows: merchant → M6/M7, admin → M9 (+M10/M17 for super_admin), a customer only "Nhận quán" (M6-S01)', () => {
  const ids = (r) => NAV.profileEntries(r).map((e) => e.id);
  assert.deepEqual(ids('guest'), ['M1-S01']);
  assert.deepEqual(ids('user'), ['M6-S01'], 'sweep ops: a plain account can claim its place');
  for (const r of ['merchant', 'merchant_owner', 'merchant_staff']) assert.deepEqual(ids(r), ['M6-S02', 'M6-S01', 'M7-S01']);
  assert.deepEqual(ids('super_admin'), ['M9-S01', 'M10-S01', 'M17-S01']);
  assert.deepEqual(ids('content_moderator'), ['M9-S01']);
  assert.deepEqual(ids('ops_admin'), ['M9-S01']);
  for (const r of ['guest', 'user', 'merchant'])
    assert.ok(!ids(r).some((id) => /^(M9|M10|M17)-/.test(id)), r + ' sees no admin row');
  for (const r of ['guest', 'super_admin'])
    assert.ok(!ids(r).some((id) => /^M[67]-/.test(id)), r + ' sees no merchant row');
  assert.ok(!ids('user').some((id) => /^M7-|^M6-S0[2-9]/.test(id)), 'user: only the claim screen');
});

test('BFS from Home: a guest / customer reaches every customer screen and nothing else', () => {
  for (const role of ['guest', 'user']) {
    const r = reach(role);
    assert.deepEqual(missing(r, CONSUMER), [], role + ' unreachable');
    // a signed-in customer reaches only the claim screen (M6-S01) of the merchant area
    assert.deepEqual([...r].filter((id) => /^(M6|M7|M9|M10|M17)-/.test(id) && !(role === 'user' && id === 'M6-S01')), [], role + ' must not reach merchant/admin');
  }
});

test('BFS from Home: a merchant also reaches every M6 and M7 screen, no admin screen', () => {
  const r = reach('merchant');
  assert.deepEqual(missing(r, [...CONSUMER, ...MERCHANT]), []);
  assert.deepEqual([...r].filter((id) => /^(M9|M10|M17)-/.test(id)), []);
});

test('BFS from Home: super_admin also reaches every M9, M10 and M17 screen, no merchant screen', () => {
  const r = reach('super_admin');
  assert.deepEqual(missing(r, [...CONSUMER, ...ADMIN]), []);
  assert.deepEqual([...r].filter((id) => /^M[67]-/.test(id)), []);
});

test('the BFS is not vacuous: without the app_nav.js entries the module screens are unreachable', () => {
  const r = reach('super_admin', { UTILITIES: [], SUBLINKS: {}, profileEntries: () => [] });
  for (const id of ['M3-S03', 'M11-S01', 'M20-S01', 'W-S01', 'M2-S03', 'M3-S06', 'M12-S03', 'M19-S02', 'M9-S01'])
    assert.ok(!r.has(id), id + ' should need an app_nav entry');
});

test('app_nav.js is bundled after the runtime and mounted on every phone paint', () => {
  const build = fs.readFileSync('ui-design/build.js', 'utf8');
  assert.match(build, /'mam_ui\.js', 'app_nav\.js', 'web_shell\.js', 'consumer_mode\.js'/);
  assert.match(runtime, /window\.APP_NAV\?\.mount\?\.\(root, appState\.activeScreenId\)/);
  const html = fs.readFileSync('ui-design/index.html', 'utf8');
  assert.ok(html.includes(read('app_nav.js')), 'index.html rebuilt with app_nav.js');
  // Role is the server's answer, not a client guess.
  assert.match(read('app_nav.js'), /fetch\("\/api\/v1\/auth\/me"\)/);
});
