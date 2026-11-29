// M3-S03 spin wheel: phone (/app) and desktop (/ "Vòng quay") use the same GET /suggestions/spin pool,
// the pointer stops on the announced dish, and the result is only shown once the wheel has stopped.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { handleApiRequest } from '../src/api/router.js';
import { createInitialStore } from '../src/data/seed.js';

const runtime = fs.readFileSync('ui-design/src/product_runtime.js', 'utf8');
const shell = fs.readFileSync('ui-design/src/app_shell.html', 'utf8');
const helpers = runtime.slice(runtime.indexOf('  // <m2-real-data>'), runtime.indexOf('  // </m2-real-data>'));

test('desktop wheel uses /suggestions/spin and real pool labels with the pick on slice 0 (under its pointer)', () => {
  const start = shell.slice(shell.indexOf('async function startLiveSpin'), shell.indexOf('// GAME 2'));
  assert.match(start, /P2\.gamePick\('spin'\)/);
  assert.doesNotMatch(start, /gamePick\('game'\)/);
  assert.match(start, /LIVE_APP\.wheelLabels/);
  assert.match(start, /targetIndex = picked \? 0/);
  assert.doesNotMatch(start, /Món trưa nay/, 'not every spin is lunch');
  assert.match(runtime, /LIVE_APP\.wheelLabels = \(names, picked\) => wheelLabels\(names, picked, 8, 0\)/);
  const ctx = vm.createContext({ window: {}, money: (n) => String(n) });
  vm.runInContext(helpers, ctx);
  const l = ctx.wheelLabels(['Phở Bò', 'Cơm Tấm', 'Bún chả'], 'Bún chả', 8, 0);
  assert.equal(l[0], 'Bún chả');
  assert.deepEqual(JSON.parse(JSON.stringify(l.slice(0, 3))), ['Bún chả', 'Phở Bò', 'Cơm Tấm']);
});

test('phone wheel: result hidden while spinning (1.8 s wheelSpin), then Xem quán / Xem món / Xem công thức open the picked dish', () => {
  const block = runtime.slice(runtime.indexOf('// <spin-result>'), runtime.indexOf('// </spin-result>'));
  assert.match(block, /Đang quay…/);
  assert.match(block, /P2\.dish\('\$\{id\}','M4-S01'\)/, 'Xem quán → places selling the dish (not an empty M4-S03)');
  assert.match(block, /P2\.dish\('\$\{id\}'\)/);
  assert.match(block, /P2\.dish\('\$\{id\}','M2-S06'\)/);
  assert.match(block, /QUAY LẠI MÓN KHÁC/);
  assert.match(block, /near \? `P2\.dish/, 'Xem quán only when a nearby place sells the dish');
  assert.match(shell, /window\.P2\?\.state\?\.spinPlace/, 'desktop hides Xem quán gần without a nearby place');
  assert.match(runtime, /state\.spinUntil = d\.picked_dish \? Date\.now\(\) \+ 1800 : 0/);
  assert.match(shell, /wheelSpin 1\.8s/);
  assert.ok(fs.readFileSync('ui-design/index.html', 'utf8').includes(block), 'rebuild ui-design/index.html');
});

test('spin pool: real dishes only, never a drink, never a declared allergen', async () => {
  const store = createInitialStore();
  store.userProfile = { ...(store.userProfile || {}), hard_allergies: ['peanut', 'shrimp'] };
  let picks = 0;
  for (let i = 0; i < 8; i++) {
    const r = await handleApiRequest(store, 'GET', '/api/v1/suggestions/spin', new URLSearchParams());
    if (r.status !== 200 || !r.data.picked_dish) continue;
    picks++;
    const d = r.data.picked_dish;
    assert.notEqual(d.category, 'drink');
    assert.ok(!(d.allergen_tags || []).some(t => ['peanut', 'shrimp'].includes(t)), d.name);
    assert.ok(r.data.candidates.some(c => c.dish_id === d.dish_id), 'pick is in the pool the wheel shows');
    for (const c of r.data.candidates) {
      const full = store.dishes.find(x => x.id === c.dish_id);
      assert.ok(full && full.category !== 'drink' && !(full.allergen_tags || []).some(t => ['peanut', 'shrimp'].includes(t)), c.name);
    }
  }
  assert.ok(picks > 0, 'the spin returned dishes');
});
