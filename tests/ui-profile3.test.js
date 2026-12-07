// Hồ sơ đợt 3 UI wiring (profile_ui.js, app_shell.html). Browser behaviour: work/profile3/flow.cjs
// (đặt 1800 kcal → "Hôm nay 620 / 1.800 kcal · 1/1 món có kcal", 2 thiết bị → đăng xuất một,
// gõ XÓA → hẹn xóa + đăng xuất, đăng nhập lại → thông báo + hủy).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const pu = fs.readFileSync('ui-design/src/profile_ui.js', 'utf8');
const shell = fs.readFileSync('ui-design/src/app_shell.html', 'utf8');
const html = fs.readFileSync('ui-design/index.html', 'utf8');

test('bundle carries the đợt 3 blocks', () => {
  for (const m of ['data-prof-kcal', 'data-prof-streak', 'data-prof-session-list', 'data-prof-deletion-pending', 'data-prof-del-grace', 'data-kcal-disclaimer'])
    assert.ok(html.includes(m), m);
});

test('kcal: optional, disclaimer "không phải tư vấn y khoa", progress says x/y món có kcal, only from /me/stats', () => {
  assert.match(pu, /Không phải tư vấn y khoa hay dinh dưỡng/);
  assert.match(pu, /\$\{k\.meals_with_kcal\}\/\$\{k\.meals_today\} món có kcal/);
  assert.match(pu, /S\.stats\.kcal_today/);
  assert.match(pu, /PROFILE_UI\.patch\(\{ kcal_goal: n \}/);
  assert.match(pu, /n < 1000 \|\| v > 4000|v < 1000 \|\| v > 4000/);
});

test('streak card is empty-state honest and links to M12-S02 badges', () => {
  assert.match(pu, /Chưa có chuỗi/);
  assert.match(pu, /goScreen\('M12-S02'\)/);
});

test('sessions: GET /me/sessions list, DELETE per session, current one not removable', () => {
  assert.match(pu, /req\("\/me\/sessions"\)/);
  assert.match(pu, /req\("\/me\/sessions\/" \+ encodeURIComponent\(id\), "DELETE"\)/);
  assert.match(pu, /x\.current \? '<span[^']*Đang dùng/);
});

test('deletion: POST /me/deletion after typing XÓA, logs out; banner cancels with DELETE; login shows notice', () => {
  assert.match(pu, /req\("\/me\/deletion", "POST", \{ confirm: typed \}\)/);
  assert.match(pu, /req\("\/me\/deletion", "DELETE"\)/);
  assert.match(pu, /Hẹn xóa sau 14 ngày/);
  assert.match(shell, /deletion_pending\) setTimeout\(\(\) => window\.PROFILE_UI\?\.deletionNotice/);
});
