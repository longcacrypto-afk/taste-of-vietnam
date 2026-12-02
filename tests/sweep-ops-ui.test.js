// Sweep ops 12/2026 (crawl findings): demo labels where the data starts, readable dark header.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('M18-S01 sample fridge labelled above the list; M18-S02 header readable on black', () => {
  const m18 = fs.readFileSync('ui-design/src/live/m18.js', 'utf8');
  assert.match(m18, /if \(d\.is_demo\) list\.insertAdjacentHTML\("beforebegin", `<div data-fridge-demo/);
  const s02 = m18.slice(m18.indexOf('"M18-S02": {'));
  assert.match(s02, /t\.classList\.add\("text-white"\)/);
});

test('M17-S01 KPIs say they include demo cells, at the top', () => {
  const m17 = fs.readFileSync('ui-design/src/live/m17.js', 'utf8');
  assert.match(m17, /d\.is_demo && kpi[^\n]*data-m17-demo-top[^\n]*demoPill\(\)/);
});

test('no module codes in visible portal / admin copy', () => {
  const m6 = fs.readFileSync('ui-design/src/live/m6.js', 'utf8');
  assert.doesNotMatch(m6, /"Đang chạy M7"|"Thay đổi chờ M9 duyệt"/);
  const exp = fs.readFileSync('ui-design/src/screens_m9_m10_expansion.js', 'utf8');
  assert.doesNotMatch(exp, /dùng M16 Menu AI/);
});
