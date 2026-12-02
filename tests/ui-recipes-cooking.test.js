// UI side of Recipes & Cooking Mode (ui-design/src/recipes_cooking.js, docs/RECIPES_COOKING.md):
// pure timer/persistence helpers run in a vm with a fake browser; wiring checked statically.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { kitchenRound } from '../src/services/recipeScaler.js';

const src = fs.readFileSync(new URL('../ui-design/src/recipes_cooking.js', import.meta.url), 'utf8');
const runtime = fs.readFileSync(new URL('../ui-design/src/product_runtime.js', import.meta.url), 'utf8');
const build = fs.readFileSync(new URL('../ui-design/build.js', import.meta.url), 'utf8');

function load() {
  const store = new Map();
  const window = {};
  const ctx = {
    window, navigator: {}, setInterval, clearInterval,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    document: { addEventListener() {}, querySelectorAll: () => [], visibilityState: 'visible' }
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return { C: window.TOV_COOK, store };
}

test('recipes_cooking: clock / duration formatting', () => {
  const { C } = load();
  assert.equal(C.fmt(5 * 60000), '05:00');
  assert.equal(C.fmt(7200000), '2:00:00');
  assert.equal(C.fmt(-5), '00:00');
  assert.equal(C.fmt(1500), '00:02'); // rounds up: never shows 00:00 while time is left
  assert.equal(C.minutes(138), '2 giờ 18 phút');
  assert.equal(C.minutes(45), '45 phút');
  assert.equal(C.clockText({ time: '00:10', day_offset: 1 }), '00:10 (hôm sau)');
  assert.equal(C.nowClock(new Date(2026, 10, 29, 7, 5)), '07:05');
});

test('recipes_cooking: several timers at once, pause/resume, expiry', () => {
  const { C } = load();
  const s = C.blank('DISH-D001', 3);
  C.toggleTimer(s, 1, 5, 0);
  C.toggleTimer(s, 2, 120, 0);
  assert.equal(C.left(s.timers[1], 60000), 4 * 60000);
  C.toggleTimer(s, 1, 5, 60000); // pause step 1 with 4 min left
  assert.equal(s.timers[1].running, false);
  assert.equal(C.left(s.timers[1], 10 * 60000), 4 * 60000); // paused: does not move
  C.toggleTimer(s, 1, 5, 10 * 60000); // resume
  assert.deepEqual([...C.expire(s, 13 * 60000)], []);
  assert.deepEqual([...C.expire(s, 14 * 60000)], [1]);
  assert.equal(s.timers[1].fin, true);
  assert.equal(s.timers[2].running, true); // the other one keeps going
  C.toggleTimer(s, 1, 5, 20 * 60000); // finished timer → counts again from the full time
  assert.equal(C.left(s.timers[1], 20 * 60000), 5 * 60000);
});

test('recipes_cooking: done steps and localStorage resume (tov_cook_<dishId>)', () => {
  const { C, store } = load();
  const s = C.blank('DISH-D001', 3);
  C.toggleTimer(s, 3, 18, 0);
  C.toggleDone(s, 3);
  assert.deepEqual([...s.done], [3]);
  assert.equal(s.timers[3], undefined); // a done step drops its timer
  C.write(s);
  assert.ok(store.has('tov_cook_DISH-D001'));
  assert.deepEqual([...C.read("DISH-D001").done], [3]);
  assert.equal(C.servingsFor('DISH-D001', 2), 3); // unfinished cook resumes at its servings
  assert.equal(C.servingsFor('DISH-OTHER', 2), 2);
  C.toggleDone(s, 3);
  C.write(s);
  assert.equal(C.servingsFor('DISH-D001', 2), 2); // no progress → the current stepper value
  store.set('tov_cook_BAD', '{not json');
  assert.equal(C.read('BAD'), null);
  C.clear('DISH-D001');
  assert.equal(C.read('DISH-D001'), null);
});

test('recipes_cooking: eat-at query only for a HH:MM value', () => {
  const { C } = load();
  assert.match(C.query(4), /^\?servings=4&start=\d\d%3A\d\d$/);
  C.eat = '19:30';
  assert.match(C.query(4), /&eat_at=19%3A30$/);
  assert.equal(C.key(), '19:30');
});

test('recipes_cooking: wiring — bundle order, loader, delegation, finish POSTs /cooked', () => {
  assert.match(build, /\.\.\.liveFiles, 'recipes_cooking\.js', 'product_runtime\.js'[\],]/);
  assert.match(runtime, /"cook:" \+ selected\(\)/);
  assert.match(runtime, /"\/recipe" \+ window\.TOV_COOK\.query\(sv\)/);
  assert.match(runtime, /window\.TOV_COOK\.bind\(id, root, d, cookHelpers\(\)\)/);
  assert.match(runtime, /const qty = \(a\) => \{ if \(a\.display\) return a\.display;/);
  assert.match(runtime, /Chưa có công thức cho món này\./);
  assert.match(src, /"\/dishes\/" \+ encodeURIComponent\(dishId\) \+ "\/cooked", "POST", \{ servings \}/);
  assert.match(src, /navigator\.wakeLock/);
  assert.match(src, /navigator\.vibrate/);
  // ui-cook (2026-12-02): "💬 Hỏi Măm" is one small box per cooking screen (tests/cook-ask.test.js).
  assert.equal((src.match(/C\.askHtml\(H\)\)/g) || []).length, 2);
});

test('recipeScaler: drops ("giọt") are whole numbers', () => {
  assert.deepEqual(kitchenRound(0.75, 'giọt'), { amount: 1, unit: 'giọt' });
  assert.deepEqual(kitchenRound(2.4, 'giọt'), { amount: 2, unit: 'giọt' });
});
