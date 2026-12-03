// Cleanup 03/12 (docs/plan/CLEANUP_0312.md): leftovers of the 02/12 screen sweep.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = f => fs.readFileSync(new URL(`../ui-design/src/${f}`, import.meta.url), 'utf8');
const BARE = /(?:^|[^\w.-])M(?:[1-9]|1\d|20)(?![\w-])/;
const SCREEN = /(?:M\d{1,2}|W)-S\d{2}/;

function orderedIds() {
  const shell = src('app_shell.html');
  const block = shell.slice(shell.indexOf('const ORDERED_IDS = ['), shell.indexOf('];', shell.indexOf('const ORDERED_IDS = [')));
  return [...block.matchAll(/'((?:M\d{1,2}|W)-S\d{2})'/g)].map(m => m[1]);
}
function moduleNames() {
  const rt = src('product_runtime.js');
  const m = /const MODULE_NAMES = \(window\.TOV_MODULE_NAMES = Object\.freeze\((\{[\s\S]*?\})\)\);/.exec(rt);
  assert.ok(m, 'MODULE_NAMES map in product_runtime.js');
  return vm.runInNewContext('(' + m[1] + ')');
}
function loadConsumer(names) {
  const w = { location: { pathname: '/app', search: '' }, URLSearchParams, NodeFilter: { SHOW_TEXT: 4 }, TOV_MODULE_NAMES: names,
    MutationObserver: class { observe() {} disconnect() {} } };
  w.document = { title: '', documentElement: { setAttribute() {} }, body: {}, querySelector: () => null,
    createTreeWalker: () => ({ nextNode: () => null }) };
  w.window = w;
  vm.createContext(w);
  vm.runInContext(src('consumer_mode.js'), w);
  return w.TOV_CONSUMER;
}

test('1a. generic loading/error card: title from a code-free module name, never ALL_SCREENS[id].module/title/id', () => {
  const rt = src('product_runtime.js');
  const fn = rt.slice(rt.indexOf('function stateHtml('), rt.indexOf('function scrollSpot('));
  assert.doesNotMatch(fn, /ALL_SCREENS\[id\]\?\.(module|title)/, 'no studio label in the card header');
  assert.match(fn, /K\.mobileHeader\(screenLabel\(id\)/);
  const names = moduleNames();
  const prefixes = [...new Set(orderedIds().map(id => id.split('-')[0]))];
  assert.equal(prefixes.length, 21, 'W + M1..M20');
  for (const p of prefixes) {
    assert.ok(names[p], `name for ${p}`);
    assert.doesNotMatch(names[p], BARE, `${p}: ${names[p]}`);
    assert.doesNotMatch(names[p], SCREEN, `${p}: ${names[p]}`);
    assert.doesNotMatch(names[p], /Merchant|Portal|Admin|CMS|Analytics|Wearables|Gamification/, `${p} Vietnamese: ${names[p]}`);
  }
  assert.match(rt, /const screenLabel = \(id\) => MODULE_NAMES\[String\(id \|\| ""\)\.split\("-"\)\[0\]\] \|\| "Hôm nay ăn gì";/);
});

test('1b. consumer_mode strips bare module codes ("M7 · …", "(M6–M7)", "chờ M9 duyệt"), keeps ids and words', () => {
  const names = moduleNames();
  const C = loadConsumer(names);
  const samples = {
    'M7 · Quảng bá & Chiến dịch': 'Quảng bá & Chiến dịch',
    'M18: Tủ Lạnh AI & IoT': 'Tủ Lạnh AI & IoT',
    '17 Merchant & Ads (M6–M7)': '17 Merchant & Ads',
    'Thay đổi chờ M9 duyệt': 'Thay đổi chờ Quản trị nội dung duyệt',
    'Đang chạy M7': 'Đang chạy Quảng bá & chiến dịch',
    'M3-S02 · Gợi ý hôm nay': 'Gợi ý hôm nay',
    'Phở 480 kcal · 2 người': 'Phở 480 kcal · 2 người',
  };
  for (const [a, b] of Object.entries(samples)) assert.equal(C.clean(a).trim(), b, a);
  for (const keep of ['P2.live.M11', 'Phòng M12A', 'Size M', 'DISH-M2']) {
    assert.equal(C.hasCode(keep), false, keep);
    assert.equal(C.clean(keep), keep, keep);
  }
  // Every studio module label, as a product screen could still show it, comes out code-free.
  const files = ['screens_m1_m2.js', 'screens_m3_m4_m5_m8.js', 'screens_web_m6_m7.js', 'screens_m9_m10_expansion.js'];
  let n = 0;
  for (const f of files) for (const m of src(f).matchAll(/module: *'([^']+)'/g)) {
    n++;
    assert.doesNotMatch(C.clean(m[1]), BARE, m[1]);
  }
  assert.ok(n >= 99, `checked ${n} module labels`);
});

test('2. /studio header counts come from ALL_SCREENS (99 màn, 20 module), no hand-written 93/17', () => {
  const shell = src('app_shell.html');
  assert.doesNotMatch(shell, /93 Màn|17 Module|93-Screen|\b99 Màn|\b99 Screens|\(20 Modules\)/);
  const fn = /function studioCounts\(screens\) \{[\s\S]*?\n    \}\n/.exec(shell);
  assert.ok(fn, 'studioCounts in app_shell.html');
  const studioCounts = vm.runInNewContext(fn[0] + '; studioCounts');
  const screens = Object.fromEntries(orderedIds().map(id => [id, { id }]));
  const c = studioCounts(screens);
  assert.deepEqual({ ...c }, { screens: 99, modules: 20, lastModule: 'M20', mobile: 40, web: 5, merchant: 17, admin: 15, expansion: 22 });
  assert.equal(c.mobile + c.web + c.merchant + c.admin + c.expansion, c.screens);
  // One screen more → the header follows.
  assert.equal(studioCounts({ ...screens, 'M21-S01': {} }).modules, 21);
  for (const k of ['pill', 'screens', 'modules', 'groups']) assert.match(shell, new RegExp(`data-studio-count="${k}"`));
});

test('3. no private-use glyph (Apple logo U+F8FF shows as a box on Android/Chromium) in UI sources or the bundle', () => {
  const PUA = /[\uE000-\uF8FF]/;
  const dir = new URL('../ui-design/src/', import.meta.url);
  const files = [...fs.readdirSync(dir).filter(f => /\.(js|html)$/.test(f)), ...fs.readdirSync(new URL('live/', dir)).map(f => `live/${f}`)];
  for (const f of files) assert.doesNotMatch(src(f), PUA, f);
  assert.doesNotMatch(fs.readFileSync(new URL('../ui-design/index.html', import.meta.url), 'utf8'), PUA, 'index.html');
  assert.match(src('screens_m3_m4_m5_m8.js'), /🧭 Apple Maps<\/button>/);
});

test('4. Măm chat bubble: option on a demo dish or one of the 8 demo places carries is_demo → "Dữ liệu demo" pill', () => {
  const ctx = vm.createContext({ module: { exports: {} }, Intl, Date, JSON, Buffer, atob });
  vm.runInContext(src('mam_chat.js'), ctx);
  const core = ctx.module.exports;
  assert.equal(core.slimOption({ dish_id: 'DISH-101', place: { place_id: 'PLACE-402' } }).is_demo, true, 'demo place');
  assert.equal(core.slimOption({ dish_id: 'DISH-D001', is_demo: true }).is_demo, true, 'demo dish, cook at home');
  assert.equal(core.slimOption({ dish_id: 'DISH-101', place_id: 'PLACE-9001' }).is_demo, undefined, 'a real place, real dish → no pill');
  assert.equal(core.slimOption({ dish_id: 'DISH-101' }).is_demo, undefined);
  // Restored from the server (fromServerMessages → slimOption) keeps it.
  assert.equal(core.DEMO_PLACES.size, 8);
  const chat = src('mam_chat.js');
  assert.match(chat, /\$\{o\.is_demo \? DEMO_PILL_HTML : ""\}/, 'pill in optionCard');
  // M3-S05 uses the same rule (no longer "any option with a place").
  assert.match(src('product_runtime.js'), /MAM_CHAT_CORE\.isDemoOption\(o\)/);
});

test('5. copy the crawl caught with a bare module code (TOV_CONSUMER.caught, 03/12) is fixed at the source', () => {
  const files = { 'live/m10.js': src('live/m10.js'), 'live/m6.js': src('live/m6.js'), 'screens_web_m6_m7.js': src('screens_web_m6_m7.js'),
    'screens_m9_m10_expansion.js': src('screens_m9_m10_expansion.js'), 'src/modules/m6.js': fs.readFileSync(new URL('../src/modules/m6.js', import.meta.url), 'utf8') };
  const gone = ['câu bộ M10', 'Siêu Ứng Dụng (M5)', 'Quốc tế (M16)', 'bộ máy gợi ý AI M3', 'món chuẩn M2', '· M2 #', 'quảng bá M7',
    'Chiến dịch Ads M7', '(M7 Moderation)', 'M2 Dish Library'];
  for (const [f, s] of Object.entries(files)) for (const g of gone) assert.ok(!s.includes(g), `${f}: "${g}"`);
});
