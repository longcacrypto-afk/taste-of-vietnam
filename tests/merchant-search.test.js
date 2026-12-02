// Sweep ops 12/2026: the search box in the Cổng Quán frame (MERCHANT_SEARCH) strips Vietnamese
// tones on both sides ("pho" finds "Phở"), filters the M6-S05 menu cards and M6-S09 staff rows,
// never hides an input form (Thêm món / Thêm nhân viên carry data-m6-keep) and says when nothing matches.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync('ui-design/src/live/m6.js', 'utf8');
const normSrc = src.match(/const searchNorm = (\(v\) => [^\n]+);/)[1];
const norm = vm.runInNewContext(normSrc);

test('MERCHANT_SEARCH normalises tones and đ on both sides', () => {
  assert.equal(norm('Phở bò tái'), 'pho bo tai');
  assert.ok(norm('Bún  Đặng  Văn').includes('bun dang van'));
  assert.ok(norm('Phở Bò Tái Nạm').includes(norm('pho')));
  assert.ok(norm('Phở Bò').includes(norm('phở')));
  assert.ok(norm('Đồng Nai').includes(norm('dong')));
});

test('MERCHANT_SEARCH marks menu/staff rows, keeps input forms and reports no match', () => {
  const s05 = src.slice(src.indexOf('"M6-S05": {'), src.indexOf('"M6-S06": {'));
  assert.match(s05, /n\.setAttribute\("data-m6-row", ""\)/, 'menu cards are search rows');
  assert.match(s05, /data-m6-keep[^`]*\+ Thêm món mới/, 'add-dish form never hidden');
  const s09 = src.slice(src.indexOf('"M6-S09": {'), src.indexOf('actions: {', src.indexOf('"M6-S09": {')));
  assert.match(s09, /n\.setAttribute\("data-m6-row", ""\)/, 'staff rows are search rows');
  assert.match(s09, /data-m6-keep[^`]*Thêm nhân viên/, 'add-staff form never hidden');
  const fn = src.slice(src.indexOf('window.MERCHANT_SEARCH = function'));
  assert.match(fn, /\[data-m6-keep\]/);
  assert.match(fn, /Không tìm thấy/);
  assert.match(fn, /data-m6-search-empty/);
  assert.doesNotMatch(fn, /toLowerCase\(\)\.includes\(q\)/, 'no raw (toned) comparison');
});

test('M6-S04 (Chi nhánh) is gated like the other portal screens', () => {
  const s04 = src.slice(src.indexOf('"M6-S04": {'), src.indexOf('"M6-S05": {'));
  assert.match(s04, /withShell\(ctx, \(\) => ctx\.api\("\/merchant\/branches"\)\)/, '401/403 → needLogin card, not an empty portal');
  assert.match(s04, /if \(d\.needLogin\) return needLogin/);
});

test('M7 screens: 401/403 shows the invite card (sign-in or claim), not the generic error card', () => {
  const m7 = fs.readFileSync('ui-design/src/live/m7.js', 'utf8');
  assert.match(m7, /e\.status === 401 \|\| e\.status === 403\)\) return \{ m7_denied: true/);
  assert.match(m7, /d\.m7_denied \|\| \(d\.account && d\.account\.no_place === true\)\) \? gate\(ctx, d\)/);
  assert.match(m7, /Đăng nhập \/ Nhận quán/);
});
