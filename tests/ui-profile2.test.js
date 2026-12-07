// Hồ sơ đợt 2 UI wiring (profile_ui.js, product_runtime.js, app_shell.html). Browser behaviour is
// checked with Playwright (work/profile2/flow.cjs: thêm thành viên → lọc cứng, GPS hỏi đồng ý…).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync('ui-design/src/' + f, 'utf8');
const rt = read('product_runtime.js');
const pu = read('profile_ui.js');
const html = fs.readFileSync('ui-design/index.html', 'utf8');

test('bundle carries the new Hồ sơ blocks', () => {
  for (const marker of ['data-prof-household', 'data-prof-dislikes', 'data-prof-kitchen', 'data-prof-places', 'data-prof-comp', 'data-prof-privacy', 'data-prof-linked', 'data-prof-sessions'])
    assert.ok(html.includes(marker), marker);
  assert.ok(html.includes('adopt(d)'), 'TOV_AUTH.adopt keeps this device signed in after revoke-others');
});

test('M1-S05 edits the user\'s own allergies (self_allergies), names household additions and says it is sensitive data', () => {
  const block = rt.slice(rt.indexOf('if (id === "M1-S05") {'), rt.indexOf('if (id === "M1-S06")'));
  assert.match(block, /"self_allergies",/);
  assert.match(block, /if \(!Array\.isArray\(p\.self_allergies\)\) p\.self_allergies = \[\.\.\.\(p\.hard_allergies \|\| \[\]\)\];/);
  assert.match(block, /dữ liệu cá nhân nhạy cảm/);
  assert.match(block, /data-prof-hh-note/);
  // the design's two pink sample cards no longer look chosen when they are not
  assert.match(block, /n\.style\.background = on \? "#FFE4E6" : "#F8FAFC"/);
  assert.match(rt, /appState\.activeScreenId === "M1-S05" && state\.cache\.profile\?\.data\) state\.cache\.profile\.data\.allergies_reviewed = true/);
});

test('GPS asks for consent first (never pre-ticked) and records the source; area picks record "area"', () => {
  const loc = rt.slice(rt.indexOf('locate() {'), rt.indexOf('save(id = selected()) {'));
  assert.match(loc, /gps_consent !== true && window\.PROFILE_UI\?\.askGps\)\s*return window\.PROFILE_UI\.askGps\(\(\) => P2\.locate\(\)\);/);
  assert.match(loc, /location_source: "gps"/);
  assert.match(rt, /area_name: String\(a\.name \|\| ""\)\.slice\(0, 80\) \|\| null, location_source: "area"/);
  assert.match(pu, /askGps\(proceed\) \{/);
  assert.match(pu, /PROFILE_UI\.patch\(\{ gps_consent: true \}\)/);
});

test('member form refuses allergies without the person\'s consent and sends only known fields', () => {
  const save = pu.slice(pu.indexOf('async saveMember() {'), pu.indexOf('async removeMember(id) {'));
  assert.match(save, /if \(m\.allergies\.length && !m\.allergy_consent\) return note\(/);
  assert.match(save, /const \{ _new, \.\.\.clean \}/);
  assert.match(pu, /dữ liệu sức khỏe — dữ liệu cá nhân nhạy cảm/);
});

test('Cài đặt: per-purpose consent, consent history, linked accounts (Zalo/Apple "Sắp có"), revoke other sessions', () => {
  assert.match(pu, /Luật Bảo vệ dữ liệu cá nhân 91\/2025\/QH15 và Nghị định 356\/2025/);
  assert.match(pu, /data-consent-log/);
  assert.match(pu, /r\("💬 Zalo", null, "Sắp có"\)/);
  assert.match(pu, /req\("\/me\/sessions\/revoke-others", "POST", \{\}\)/);
  assert.match(pu, /window\.TOV_AUTH\?\.adopt\?\.\(d\)/);
  // the masked phone handles +84 numbers
  assert.match(pu, /\/\^\(\\\+\?\\d\{3\}\)\\d\+\(\\d\{3\}\)\$\//);
});

test('desktop: kitchen + saved places sit after the stats block (right column split at data-profile-side)', () => {
  assert.match(pu, /\+ statsHtml\(\) \+ kcalHtml\(p\) \+ kitchenHtml\(p\) \+ placesHtml\(p\)/); // profile3: mục tiêu kcal cùng cột phải
});
