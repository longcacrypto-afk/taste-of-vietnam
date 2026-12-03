// M2-S08 un-save (screen map PR 5). The M2-S07 step timers of this PR were dropped when
// main f508a17 shipped cooking mode with several timers (ui-design/src/recipes_cooking.js).
// Owner rule 26/11: no new screens, original elements stay, no invented data.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { handleApiRequest } from '../src/api/router.js';
import { createInitialStore } from '../src/data/seed.js';
import { guest } from './helpers/auth.js';

const runtime = fs.readFileSync('ui-design/src/product_runtime.js', 'utf8');
const helpers = runtime.slice(runtime.indexOf('  // <m2-real-data>'), runtime.indexOf('  // </m2-real-data>'));
const configSrc = runtime.slice(runtime.indexOf('  function config(id)'), runtime.indexOf('  let originalStage'));
const between = (a, b) => runtime.slice(runtime.indexOf(a), runtime.indexOf(b, runtime.indexOf(a)));
const plain = (v) => JSON.parse(JSON.stringify(v));
function load(extra = {}) {
  const ctx = vm.createContext({ window: {}, money: (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ', ...extra });
  vm.runInContext(helpers + '\n' + configSrc, ctx);
  return ctx;
}
// The page's api(): JSON body, throws on non-2xx (the product fetch wrapper does the same).
function apiFor(store, headers) {
  return async (path, method = 'GET', body) => {
    const url = new URL('/api/v1' + path, 'http://local');
    const r = await handleApiRequest(store, method, url.pathname, url.searchParams, body || {}, headers);
    if (r.status < 200 || r.status >= 300) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    return r.data;
  };
}

test('M2-S08 un-save: DELETE removes the dish from every own collection; after reload it is gone', async () => {
  const store = createInitialStore();
  const { headers } = await guest(store);
  const api = apiFor(store, headers);
  await api('/me/collections', 'POST', { dish_id: 'DISH-101' });
  await api('/me/collections', 'POST', { dish_id: 'DISH-102' });
  const extra = (await api('/me/collections', 'POST', { name: 'Món ấm' })).collection;
  await api('/me/collections/' + extra.id + '/dishes', 'POST', { dish_id: 'DISH-101' });

  const ctx = load({ state: { cache: {} }, appState: {}, api, selected: () => 'DISH-101' });
  const [key, fetchSaved] = ctx.config('M2-S08');
  assert.equal(key, 'saved');
  const before = await fetchSaved();
  assert.deepEqual(plain(before.items.map((d) => d.id).sort()), ['DISH-101', 'DISH-102']);
  assert.equal(before.collections.length, 2, 'the screen keeps which collections hold each dish');

  const paths = plain(ctx.savedRemovals(before.collections, 'DISH-101'));
  assert.deepEqual(paths, before.collections.map((c) => '/me/collections/' + c.id + '/dishes/DISH-101'));
  for (const p of paths) await api(p, 'DELETE');

  const after = await fetchSaved(); // what P2.unsave → load("M2-S08", true) shows after reload
  assert.deepEqual(plain(after.items.map((d) => d.id)), ['DISH-102']);
  assert.equal(after.collections.length, 2, 'un-save removes the dish, never a whole collection');
  assert.ok(after.collections.every((c) => !c.dish_ids.includes('DISH-101')));
  assert.deepEqual(plain(ctx.savedRemovals(after.collections, 'DISH-101')), [], 'nothing left to remove');
  // Another user's saved list is untouched.
  const other = await guest(store);
  await apiFor(store, other.headers)('/me/collections', 'POST', { dish_id: 'DISH-101' });
  assert.deepEqual(plain((await fetchSaved()).items.map((d) => d.id)), ['DISH-102']);
});

test('M2-S08 card: main\'s collection chip stays, un-save button inside the card, list reloads', () => {
  const s08 = between('      if (id === "M2-S08") {', '    if (id === "M2-S03") {');
  assert.match(s08, /FEATURES\.collections/);
  assert.match(s08, /collectionChip\(d\.collections, a\.id\)/, 'main chip "<bộ> · N món" kept');
  assert.match(s08, /off\.textContent = "Bỏ lưu";/);
  assert.match(s08, /event\.stopPropagation\(\);P2\.unsave\('\$\{J\(a\.id\)\}'\)/, 'button does not also open the dish');
  assert.match(s08, /n\.append\(off\)/);
  assert.doesNotMatch(s08, /\.remove\(\)/);
  const unsave = between('    unsave(id) {', '    feedback(type');
  assert.match(unsave, /savedRemovals\(state\.cache\.saved\?\.data\?\.collections, id\)/);
  assert.match(unsave, /api\(path, "DELETE"\)/);
  assert.match(unsave, /delete state\.cache\.saved;\s*load\("M2-S08", true\);/, 'list is re-read from the server');
});
