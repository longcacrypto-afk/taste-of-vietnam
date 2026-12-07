// ui-cook: M11-S01 Thực đơn tuần on wide screens (web-app ≥1024px) — one mâm-cơm card per day in a
// 2-column grid, wider than the 960px column; phones (430px) unchanged. CSS + markers only, no M11 logic.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync('ui-design/src/' + f, 'utf8');

test('M11-S01: each day = one wrapper [data-m11-daycard] (day card + mâm rows) inside [data-m11-week]', () => {
  const src = read('live/m11.js');
  assert.match(src, /list\.setAttribute\("data-m11-week", ""\)/);
  assert.match(src, /w\.setAttribute\("data-m11-daycard", day\.date\)/);
  assert.match(src, /w\.className = "space-y-2"/, 'phone spacing inside a day unchanged');
  assert.match(src, /w\.append\(dayCard\(ctx, t0, t1, t2, day, i\), slotRows\(ctx, day\)\)/);
  assert.match(src, /if \(day\.is_today\) w\.setAttribute\("data-m11-today", ""\)/);
});

test('M11-S01: web-app layout "week" → 2-column grid, frame wider than 960px, only under body.web-app-mode', () => {
  const ws = read('web_shell.js');
  assert.match(ws, /if \(id === "M11-S01"\) return "week";/);
  assert.match(ws, /kind === "week"\) return;/, 'CSS only: applyWide does not move nodes');
  const css = read('app_shell.html').split('\n').filter((l) => /data-web-layout="week"/.test(l));
  assert.ok(css.length >= 4, 'week rules present');
  for (const l of css) assert.match(l.trim(), /^body\.web-app-mode\[data-web-layout="week"\]/, l);
  assert.ok(css.some((l) => /\.phone-frame \{ max-width: 1180px/.test(l)));
  assert.ok(css.some((l) => /\[data-m11-week\] \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/.test(l)));
  // Phones: no media rule touches the M11 markers outside web-app-mode.
  assert.doesNotMatch(read('app_shell.html').replace(/body\.web-app-mode\[data-web-layout="week"\][^\n]*/g, ''), /data-m11-(week|daycard)/);
});

test('M11-S01: the built index.html carries the grid rules and markers', () => {
  const html = fs.readFileSync('ui-design/index.html', 'utf8');
  assert.ok(html.includes('[data-web-layout="week"] [data-m11-week]'));
  assert.ok(html.includes('data-m11-daycard'));
});
