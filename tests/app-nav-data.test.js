// APP_NAV Phần 2: Quán gần scope (every place vs the dish's places), "Xem thêm" paging on
// Explore (phone + desktop), the "Toàn quốc" region card, and the desktop allergy filter.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { handleApiRequest } from '../src/api/router.js';
import { createInitialStore } from '../src/data/seed.js';

const runtime = fs.readFileSync('ui-design/src/product_runtime.js', 'utf8');
const shell = fs.readFileSync('ui-design/src/app_shell.html', 'utf8');

function runtimeContext(state) {
  const src = runtime.slice(runtime.indexOf('  function selected()'), runtime.indexOf('  let originalStage'));
  const ctx = vm.createContext({
    state, window: { appState: {} }, api: (p) => p, FEATURES: { placeFilters: true, searchFilters: true },
    PLACE_CHIPS: { 'Máy lạnh': 'has_ac=true' }, SEARCH_CHIPS: {},
    chipQuery: (map, active) => Object.keys(map).filter((k) => active.includes(k)).map((k) => '&' + map[k]).join(''),
    REGIONS: ['bac', 'trung', 'nam'], REGION_CARDS: ['bac', 'trung', 'nam', 'toan_quoc'],
    frozenMode: () => 'off', encodeURIComponent,
  });
  vm.runInContext(src + '\nthis.config = config; this.nextPlaceScope = nextPlaceScope;', ctx);
  return ctx;
}
const call = (store, path, qs = '') => handleApiRequest(store, 'GET', '/api/v1' + path, new URLSearchParams(qs));

test('Quán gần opened on its own lists every place (GET /places); from a dish keeps dish_id', async () => {
  const state = { dish: 'DISH-101', placeScope: 'all', placeChips: [], query: '', region: '', meal: '', searchChips: [] };
  const ctx = runtimeContext(state);
  const [key, get] = ctx.config('M4-S01');
  assert.equal(key, 'places:all');
  assert.equal(get(), '/places');
  state.placeChips = ['Máy lạnh'];
  assert.equal(ctx.config('M4-S01')[1](), '/places?has_ac=true');
  state.placeChips = [];
  state.placeScope = 'dish';
  assert.equal(ctx.config('M4-S02')[0], 'places:DISH-101');
  assert.equal(ctx.config('M4-S02')[1](), '/places?dish_id=DISH-101');
  // Both queries are valid for the API, and "every place" is never fewer than the dish's places.
  const store = createInitialStore();
  const all = await call(store, '/places'), one = await call(store, '/places', 'dish_id=DISH-101');
  assert.equal(all.status, 200);
  assert.equal(one.status, 200);
  assert.ok(all.data.items.length >= one.data.items.length);
  assert.ok(all.data.items.length > 1);
});

test('place scope is decided on entry to M4/M5: nav → all, dish screens → dish, inside M4/M5 kept', () => {
  const { nextPlaceScope: f } = runtimeContext({});
  assert.equal(f('M3-S01', 'M4-S01', 'dish', null), 'all'); // Tiện ích row on Home
  assert.equal(f('W-S01', 'M4-S01', 'dish', null), 'all');
  assert.equal(f('M2-S04', 'M4-S01', 'all', null), 'dish'); // dish detail ⋮
  assert.equal(f('M3-S02', 'M4-S01', 'all', null), 'dish'); // Vì sao Măm gợi ý
  assert.equal(f('M3-S01', 'M4-S01', 'all', 'dish'), 'dish'); // P2.dish(id, 'M4-S01') on a Home card
  assert.equal(f('M4-S01', 'M4-S03', 'all', null), 'all');
  assert.equal(f('M4-S04', 'M5-S01', 'all', null), 'all');
  assert.equal(f('M2-S04', 'M5-S01', 'all', null), 'dish');
  assert.equal(f('M3-S01', 'M2-S01', 'all', null), 'all'); // not a places screen: unchanged
  // Entry points stay wired: P2.dish asks for the dish scope, "Xem tất cả quán" switches to all.
  assert.match(runtime, /if \(\/\^M4-\/\.test\(target\)\) state\.placeScopeNext = "dish";/);
  assert.match(runtime, /allPlaces\(\) \{\s*state\.placeScope = "all";/);
  assert.doesNotMatch(runtime, /state\.cache\["places:" \+ selected\(\)\]/, 'every place lookup uses placesKey()');
});

test('Explore "Xem thêm": phone loader asks page 2.. of the same query and the API pages to the end', async () => {
  const state = { query: 'cơm', region: 'nam', meal: '', searchChips: [], placeChips: [] };
  const ctx = runtimeContext(state);
  const get = ctx.config('M2-S01')[1];
  assert.doesNotMatch(get(), /page=/);
  assert.match(get(2), /&page=2$/);
  assert.match(get(2), /q=c%C6%A1m&region=nam/);
  assert.match(runtime, /P2\.more\('\$\{id\}'\)/);
  const store = createInitialStore();
  const first = await call(store, '/dishes', 'safe_only=false');
  const ids = new Set(first.data.items.map((d) => d.id));
  for (let p = 2; p <= first.data.total_pages; p++) {
    const r = await call(store, '/dishes', 'safe_only=false&page=' + p);
    assert.equal(r.status, 200);
    r.data.items.forEach((d) => ids.add(d.id));
  }
  assert.equal(ids.size, first.data.total);
});

test('M2-S03 keeps the 3 region cards and adds "Toàn quốc" (region=toan_quoc accepted by the API)', async () => {
  const ctx = runtimeContext({ placeChips: [] });
  const [key, get] = ctx.config('M2-S03');
  assert.equal(key, 'regions');
  const asked = [];
  ctx.api = (p) => { asked.push(p); return { total: 1, items: [{ img_key: 'x' }] }; };
  const d = await get();
  assert.deepEqual(asked, ['bac', 'trung', 'nam'].map((g) => '/dishes?limit=1&region=' + g).concat('/dishes?limit=10&region=toan_quoc'));
  assert.equal(d.counts.toan_quoc, 1);
  const store = createInitialStore();
  const r = await call(store, '/dishes', 'region=toan_quoc&safe_only=false&limit=100');
  assert.equal(r.status, 200);
  assert.ok(r.data.items.every((x) => x.region === 'toan_quoc'));
  assert.equal((await call(store, '/dishes', 'region=xyz')).status, 400);
  const tpl = fs.readFileSync('ui-design/src/screens_m1_m2.js', 'utf8');
  for (const t of ['Ẩm Thực Miền Bắc', 'Hương Vị Miền Trung', 'Món Ngon Miền Nam']) assert.ok(tpl.includes(t), t);
  assert.match(runtime, /Món Phổ Biến Toàn Quốc/);
});

// Desktop Explore: the function under test is the real one from app_shell.html.
function desktopExplore(fetcher) {
  const pick = (name) => {
    const m = new RegExp('^    (?:async )?function ' + name + '\\(', 'm').exec(shell);
    const rest = shell.slice(m.index + m[0].length);
    return shell.slice(m.index, m.index + m[0].length + /^    (?:async )?function |^    \/\/ /m.exec(rest).index);
  };
  const el = (id) => ({ id, innerHTML: '', value: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; },
    insertAdjacentHTML(_, h) { this.innerHTML += h; } });
  const els = { 'live-explore-grid': el('g'), 'live-explore-more': el('m'), 'live-explore-search': el('s') };
  const urls = [];
  const w = { document: { getElementById: (id) => els[id] || null, querySelector: () => null }, Number, encodeURIComponent,
    escHtml: (v) => String(v ?? ''), escJs: (v) => String(v ?? ''),
    fetch: async (u) => { urls.push(u); return { ok: true, status: 200, json: async () => fetcher(u) }; } };
  vm.createContext(w);
  vm.runInContext("let currentExploreRegion=''; let liveExploreState={page:0,total:0,shown:0,loading:false};\n" +
    ['liveExploreCard', 'renderLiveExploreMore', 'loadLiveExplore'].map(pick).join('\n') + '\nthis.load = loadLiveExplore;', w);
  return { w, els, urls };
}

// 12 seed dishes + 40 copies (half carry shrimp, the seed profile's hard allergy) → several pages.
function bigStore() {
  const store = createInitialStore();
  const base = store.dishes[0];
  for (let i = 0; i < 40; i++)
    store.dishes.push({ ...structuredClone(base), id: 'DISH-T' + i, name: 'Món thử ' + i, allergen_tags: i % 2 ? ['shrimp'] : [] });
  return store;
}

test('desktop Explore never sends safe_only=false (allergy filter 100%) and pages with "Xem thêm"', async () => {
  assert.doesNotMatch(shell, /safe_only=false/);
  const store = bigStore();
  const { w, els, urls } = desktopExplore(async (u) => {
    const url = new URL(u, 'http://local');
    return (await handleApiRequest(store, 'GET', url.pathname, url.searchParams)).data;
  });
  await w.load();
  assert.ok(urls.every((u) => !/safe_only/.test(u)));
  const count = () => (els['live-explore-grid'].innerHTML.match(/openLiveRecipe\(/g) || []).length;
  const total = (await handleApiRequest(store, 'GET', '/api/v1/dishes', new URLSearchParams())).data.total;
  assert.ok(total > 20, 'fixture needs more than one page');
  assert.equal(count(), 20);
  assert.match(els['live-explore-more'].innerHTML, new RegExp('Xem thêm món.*\\(20/' + total + '\\)'));
  assert.match(els['live-explore-more'].innerHTML, /loadLiveExplore\(2\)/);
  for (let p = 2; count() < total && p < 10; p++) await w.load(p);
  assert.equal(count(), total);
  assert.match(els['live-explore-more'].innerHTML, new RegExp('Đã hiện hết ' + total + ' món'));
  assert.deepEqual(urls.map((u) => new URL(u, 'http://l').searchParams.get('page')), Array.from({ length: Math.ceil(total / 20) }, (_, i) => String(i + 1)));
  // No dish with the profile's hard allergy reached the grid.
  const allergies = store.userProfile.hard_allergies;
  assert.ok(allergies.length);
  const unsafe = store.dishes.filter((d) => !Array.isArray(d.allergen_tags) || d.allergen_tags.some((t) => allergies.includes(t)));
  assert.ok(unsafe.length >= 20);
  for (const d of unsafe) assert.ok(!els['live-explore-grid'].innerHTML.includes("openLiveRecipe('" + d.id + "')"), d.id);
});

test('the default dish list hides every dish unsafe for the profile allergies (phone + desktop query)', async () => {
  const store = bigStore();
  const allergies = store.userProfile.hard_allergies;
  const all = await call(store, '/dishes', 'safe_only=false&limit=100');
  const safe = [];
  for (let p = 1; ; p++) {
    const r = await call(store, '/dishes', 'page=' + p);
    safe.push(...r.data.items);
    if (p >= r.data.total_pages) break;
  }
  assert.ok(safe.length < all.data.total, 'allergy filter applies by default');
  for (const d of safe) {
    assert.ok(Array.isArray(d.allergen_tags), d.id);
    assert.ok(!d.allergen_tags.some((t) => allergies.includes(t)), d.id);
  }
});
