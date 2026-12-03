// Hồ sơ UI (M1-S03…S10): wiring of profile_ui.js and the fixes in product_runtime.js.
// Behaviour in a browser is checked with Playwright (work/profile-shots); these guard the wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync('ui-design/src/' + f, 'utf8');
const rt = read('product_runtime.js');
const pu = read('profile_ui.js');

test('bundle: profile_ui.js is built into index.html', () => {
  assert.match(fs.readFileSync('ui-design/build.js', 'utf8'), /'profile_ui\.js'/);
  const html = fs.readFileSync('ui-design/index.html', 'utf8');
  assert.ok(html.includes('window.PROFILE_UI'));
  assert.ok(html.includes('data-prof-stats'));
});

test('M1-S05: tiles send server tags (dairy, not milk) and cover shellfish / fish / shrimp_paste', () => {
  const block = rt.slice(rt.indexOf('if (id === "M1-S05") {'), rt.indexOf('"self_allergies",', rt.indexOf('if (id === "M1-S05") {')));
  assert.match(block, /\[\["shrimp", "shellfish"\], "peanut", "dairy", "gluten", "egg", "soy", "shellfish", "fish", "shrimp_paste"\]/);
  assert.doesNotMatch(block, /"milk",/);
  // choose() toggles an array value as one tile
  assert.match(rt, /const vals = Array\.isArray\(value\) \? value : \[value\];/);
});

test('M1-S06 note says which diets filter; M1-S03 back goes to Hồ sơ; every step has "Lưu & về Hồ sơ"', () => {
  assert.match(rt, /Ăn chay: chỉ gợi ý món chay\. Eat Clean \/ Ít dầu mỡ: ưu tiên món ≤ 500 kcal/);
  assert.match(rt, /if \(id === "M1-S03"\) \{ const b = \$\('\[onclick\*="M1-S02"\]', root\); if \(b\) b\.setAttribute\("onclick", "goScreen\('M1-S09'\)"\); \}/);
  assert.match(rt, /data-prof-save-back onclick="P2\.saveProfile\(\\'M1-S09\\'\)"/);
});

test('a saved profile drops every cached list built from the old one', () => {
  const fn = rt.slice(rt.indexOf('profileSaved(p) {'), rt.indexOf('area(id) {'));
  assert.match(fn, /for \(const k of Object\.keys\(state\.cache\)\) if \(!\["areas", "mealSchedule"\]\.includes\(k\)\) delete state\.cache\[k\];/);
  const save = rt.slice(rt.indexOf('saveProfile(next) {'), rt.indexOf('profileSaved(p) {'));
  assert.match(save, /P2\.profileSaved\(p\);/);
});

test('M1-S09 / M1-S10 call profile_ui; delete goes through the typed confirmation', () => {
  assert.match(rt, /window\.PROFILE_UI\?\.s09\(root, p\);/);
  assert.match(rt, /window\.PROFILE_UI\?\.s10\(root, p\);/);
  assert.match(rt, /click\(root\.lastElementChild, "PROFILE_UI\.askDelete\(\)"\);/);
  assert.match(rt, /deleteAccount\(confirmed = false\) \{/);
  assert.match(pu, /if \(v !== "XÓA" && v !== "XOÁ" && v !== "XOA"\) return note\("Gõ XÓA để xác nhận xóa tài khoản\."\);/);
  assert.match(pu, /req\(\"\/me\/deletion\", \"POST\", \{ confirm: typed \}\)/); // profile3: hạn chờ 14 ngày (DELETE /me vẫn ở P2.deleteAccount)
});

test('profile_ui: every number from the API, empty / loading / error states, logout only when signed in', () => {
  assert.match(pu, /req\("\/me\/stats"\)/);
  assert.match(pu, /req\("\/me\/avatar"\)/);
  assert.match(pu, /Đang tải thống kê…/);
  assert.match(pu, /Chưa tải được thống kê\./);
  assert.match(pu, /Chưa có bữa nào được ghi\./);
  assert.match(pu, /st\.spend_estimate_vnd == null \? "Chưa rõ giá"/);
  assert.match(pu, /if \(signedIn\(\) && settings\)/);
  assert.match(pu, /if \(signedIn\(\) && del\)/);
  // no sample figures in the template
  assert.doesNotMatch(pu, /94%|Anh Long|35k–60k/);
  // upload: resized in the browser, server cap repeated
  assert.match(pu, /const MAX_UPLOAD = 200 \* 1024;/);
  assert.match(pu, /c\.width = c\.height = 256;/);
});

test('wide screens: Hồ sơ splits before the stats card (identity + taste left, stats + settings right)', () => {
  const ws = read('web_shell.js');
  assert.match(ws, /const side = root\.querySelector\(":scope > \[data-profile-side\]"\);\n\s+columns\(root, side \|\| settings\);/);
  assert.match(pu, /<div data-prof-stats data-profile-side /);
});

test('M1-S08 opened from Hồ sơ returns to Hồ sơ after a location pick', () => {
  assert.match(rt, /if \(\/\^M1-S0\[3-8\]\$\/\.test\(id\)\) \{ if \(appState\.activeScreenId === "M1-S09"\) state\.fromProfile = true; \}/);
  assert.equal((rt.match(/P2\.saveProfile\(state\.fromProfile \? "M1-S09" : "M3-S01"\)/g) || []).length, 2);
});
