// Khu Quản trị UI (ui-design/src/admin_console.js): blocked admin screens show only the sign-in
// card (no inner admin menu), every console write goes through the confirm dialog, the bundle carries it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../ui-design/src/admin_console.js', import.meta.url), 'utf8');
function load(role) {
  const window = { APP_NAV: { role }, UI_KIT: { mobileHeader: (t) => `<header>${t}</header>`, mascotSVG: () => '<svg></svg>' } };
  vm.runInNewContext(src, { window, document: {}, console });
  return window;
}

test('admin gate: M9/M10/M17 blocked screens render only a sign-in card', () => {
  const w = load('guest');
  for (const id of ['M9-S01', 'M9-S08', 'M10-S03', 'M17-S02']) assert.ok(w.ADMIN_GATE.isAdminScreen(id), id);
  for (const id of ['M6-S02', 'M3-S01', 'M1-S09']) assert.ok(!w.ADMIN_GATE.isAdminScreen(id), id);
  const html = w.ADMIN_GATE.html('M9-S01', 403);
  assert.match(html, /Mục này chỉ dành cho quản trị viên/);
  assert.match(html, /goScreen\('M1-S01'\)/);
  for (const bad of ['<aside', 'Hàng đợi Duyệt AI', 'Admin Dashboard', 'Thử lại', '7+']) assert.ok(!html.includes(bad), bad);
  assert.ok(!/chưa được cấp quyền/.test(html), 'guest session is not told it is a signed-in account');
  assert.match(load('consumer').ADMIN_GATE.html('M9-S01', 403), /chưa được cấp quyền quản trị/);
});

test('admin console: wired into the runtime, the bundle and the M17 gate', () => {
  const runtime = fs.readFileSync(new URL('../ui-design/src/product_runtime.js', import.meta.url), 'utf8');
  assert.match(runtime, /ADMIN_GATE\?\.isAdminScreen\(id\)\) return window\.ADMIN_GATE\.html/);
  assert.match(runtime, /async moderateAd[\s\S]{0,700}AdminConsole\.confirm/);
  assert.match(fs.readFileSync(new URL('../ui-design/src/live/m17.js', import.meta.url), 'utf8'), /ADMIN_GATE\.html\("M17-S01"/);
  assert.match(fs.readFileSync(new URL('../ui-design/build.js', import.meta.url), 'utf8'), /'admin_console\.js'/);
  const bundle = fs.readFileSync(new URL('../ui-design/index.html', import.meta.url), 'utf8');
  assert.ok(bundle.includes('window.ADMIN_GATE = ADMIN_GATE'));
  assert.ok(bundle.indexOf('window.ADMIN_GATE = ADMIN_GATE') > bundle.indexOf('function mountClaims'), 'admin_console.js loads after live/m6.js so its audited claim review replaces the M6 card');
});

test('admin console: every write path asks for confirmation with a reason', () => {
  // writes are only issued from confirmed()/allergenDialog/demo purge, all behind confirmDialog
  const posts = src.match(/C\.api\([^)]*"POST"/g) || [];
  assert.ok(posts.length >= 2);
  assert.ok(/async function confirmed\(C, opts, path, body, okText\) \{\s*const c = await confirmDialog\(opts\);\s*if \(!c\) return null;/.test(src));
  assert.match(src, /reasonOf|minReason/);
  assert.match(src, /typed: r\.confirm_text/); // demo purge: typed phrase (step 2)
  for (const w of ['/visibility', '/role', '"/" + act', '/allergens', '/demo-data/purge', '/admin/claims/']) assert.ok(src.includes(w), w);
});
