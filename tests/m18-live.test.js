// M18 live: fridge inventory (shared contract M18/item), ≤48 h alert, CRUD + consume,
// EAN-13 check digit + demo product table, unknown barcode naming, allergy-safe suggestions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest } from './helpers/auth.js';
import { ean13Valid, gs1Country } from '../src/modules/m18.js';
import { moduleStore } from '../src/modules/moduleStore.js';
import { getRepository } from '../src/db/repository.js';

const q = (s = '') => new URLSearchParams(s);
const api = (store, u, m, p, body) => handleApiRequest(store, m, p.split('?')[0], q(p.split('?')[1] || ''), body, u.headers);

test('M18: EAN-13 check digit and GS1 country', () => {
  assert.equal(ean13Valid('8934567890120'), true);
  assert.equal(ean13Valid('8934567890123'), false);
  assert.equal(ean13Valid('893456789012'), false);
  assert.equal(ean13Valid('89345678901a0'), false);
  assert.equal(gs1Country('8934567890120'), 'Việt Nam');
  assert.equal(gs1Country('8850000001468'), 'Thái Lan');
});

test('M18: fridge needs a token; starter demo fridge is per user, 4 compartments, ≤48 h alert', async () => {
  const store = createInitialStore();
  assert.equal((await handleApiRequest(store, 'GET', '/api/v1/fridge/inventory', q())).status, 401);
  const a = await guest(store), b = await guest(store);
  const r = await api(store, a, 'GET', '/api/v1/fridge/inventory');
  assert.equal(r.status, 200);
  assert.equal(r.data.is_demo, true);
  assert.ok(r.data.total_items >= 5);
  assert.deepEqual(Object.keys(r.data.by_compartment).sort(), ['chill', 'door', 'freeze', 'vegetable']);
  for (const it of r.data.items) assert.equal(it.is_expiring_soon, Date.parse(it.expires_at) - Date.now() <= 48 * 3600000);
  assert.equal(r.data.expiring_soon_count, r.data.items.filter(i => i.is_expiring_soon).length);
  assert.ok(r.data.expiring_soon_count >= 2);
  // contract rows: module M18, kind item, owner = user, data fields
  const rows = await moduleStore(getRepository(store)).list('M18', 'item', { ownerId: a.user.id });
  assert.equal(rows.length, r.data.total_items);
  for (const row of rows) {
    assert.ok(['chill', 'freeze', 'door', 'vegetable'].includes(row.compartment));
    assert.equal(typeof row.quantity, 'number');
    assert.ok(row.unit && row.name && !Number.isNaN(Date.parse(row.expires_at)));
    assert.ok('barcode' in row);
  }
  // opening twice does not copy the starter fridge again
  assert.equal((await api(store, a, 'GET', '/api/v1/fridge/inventory')).data.total_items, r.data.total_items);
  const fb = await api(store, b, 'GET', '/api/v1/fridge/inventory?compartment=freeze');
  assert.ok(fb.data.items.every(i => i.compartment === 'freeze'));
  assert.equal((await api(store, b, 'GET', '/api/v1/fridge/inventory?compartment=attic')).status, 400);
});

test('M18: add / edit / consume / delete with validation and ownership', async () => {
  const store = createInitialStore();
  const a = await guest(store), b = await guest(store);
  assert.equal((await api(store, a, 'POST', '/api/v1/fridge/inventory', { name: 'x' })).status, 400);
  assert.equal((await api(store, a, 'POST', '/api/v1/fridge/inventory', { name: 'Thịt heo', compartment: 'oven' })).status, 400);
  assert.equal((await api(store, a, 'POST', '/api/v1/fridge/inventory', { name: 'Thịt heo', quantity: -1 })).status, 400);
  assert.equal((await api(store, a, 'POST', '/api/v1/fridge/inventory', { name: 'Thịt heo', expires_at: 'mai' })).status, 400);
  const add = await api(store, a, 'POST', '/api/v1/fridge/inventory', { name: '<b>Trứng vịt</b>', quantity: 4, unit: 'quả', compartment: 'door', expires_in_days: 6 });
  assert.equal(add.status, 201);
  assert.equal(add.data.name, 'Trứng vịt');
  assert.equal(add.data.is_expiring_soon, false);
  const id = add.data.id;
  assert.equal((await api(store, b, 'PATCH', `/api/v1/fridge/inventory/${id}`, { name: 'Bị sửa' })).status, 403);
  assert.equal((await api(store, b, 'DELETE', `/api/v1/fridge/inventory/${id}`)).status, 403);
  assert.equal((await api(store, a, 'PATCH', '/api/v1/fridge/inventory/NOPE', { name: 'abc' })).status, 404);
  const ed = await api(store, a, 'PATCH', `/api/v1/fridge/inventory/${id}`, { expires_in_days: 1, compartment: 'chill' });
  assert.equal(ed.data.is_expiring_soon, true);
  assert.equal(ed.data.compartment, 'chill');
  const c1 = await api(store, a, 'POST', `/api/v1/fridge/inventory/${id}/consume`, { amount: 1 });
  assert.equal(c1.data.remaining, 3);
  assert.equal((await api(store, a, 'POST', `/api/v1/fridge/inventory/${id}/consume`, { amount: 0 })).status, 400);
  const c2 = await api(store, a, 'POST', `/api/v1/fridge/inventory/${id}/consume`, { amount: 'all' });
  assert.equal(c2.data.removed, true);
  assert.equal((await api(store, a, 'DELETE', `/api/v1/fridge/inventory/${id}`)).status, 404);
});

test('M18: barcode lookup, scan known product, unknown barcode must be named', async () => {
  const store = createInitialStore();
  const a = await guest(store);
  assert.equal((await api(store, a, 'GET', '/api/v1/fridge/barcode/8934567890123')).status, 400);
  const k = await api(store, a, 'GET', '/api/v1/fridge/barcode/8934567890120');
  assert.equal(k.data.found, true);
  assert.equal(k.data.is_vietnam, true);
  assert.equal(k.data.product.compartment, 'chill');
  const u = await api(store, a, 'GET', '/api/v1/fridge/barcode/8934567890991');
  assert.equal(u.data.found, false);
  assert.equal(u.data.needs_name, true);
  assert.equal((await api(store, a, 'POST', '/api/v1/fridge/scan', { barcode: '8934567890123' })).status, 400);
  assert.equal((await api(store, a, 'POST', '/api/v1/fridge/scan', { barcode: '8934567890991' })).status, 422);
  const s1 = await api(store, a, 'POST', '/api/v1/fridge/scan', { barcode: '8934567890120' });
  assert.equal(s1.status, 200);
  assert.equal(s1.data.scanned_item.name, 'Sữa chua uống men sống Probi');
  assert.equal(s1.data.scanned_item.expires_in_days, 5);
  assert.equal(s1.data.scanned_item.barcode, '8934567890120');
  const s2 = await api(store, a, 'POST', '/api/v1/fridge/scan', { barcode: '8934567890991', item_name: 'Chả lụa nhà làm', expires_in_days: 2, compartment: 'chill' });
  assert.equal(s2.data.scanned_item.name, 'Chả lụa nhà làm');
  assert.equal(s2.data.found, false);
});

test('M18: suggestions come from catalogue dishes that use fridge items, allergy filter applied', async () => {
  const store = createInitialStore();
  const a = await guest(store);
  const all = await api(store, a, 'GET', '/api/v1/fridge/suggestions');
  assert.ok(all.data.items.length > 0);
  for (const s of all.data.items) { assert.match(s.dish_id, /^DISH-/); assert.ok(s.matched.length > 0); }
  assert.ok(all.data.items.some(s => s.dish_id === 'DISH-106'), 'bún riêu uses đậu hũ');
  await handleApiRequest(store, 'PUT', '/api/v1/me/profile', q(), { hard_allergies: ['shrimp', 'fish'] }, a.headers);
  const safe = await api(store, a, 'GET', '/api/v1/fridge/suggestions');
  const dishes = store.dishes;
  for (const s of safe.data.items) {
    const d = dishes.find(x => x.id === s.dish_id);
    assert.ok(!d.allergen_tags.some(t => ['shrimp', 'fish'].includes(t)), `${s.dish_id} must be allergy-safe`);
  }
  assert.ok(!safe.data.items.some(s => s.dish_id === 'DISH-106'));
  const inv = await api(store, a, 'GET', '/api/v1/fridge/inventory');
  assert.ok(!inv.data.suggestion || !['DISH-106', 'DISH-110'].includes(inv.data.suggestion.dish_id));
});

test('M18: PDPD — fridge rows are exported and deleted with the account', async () => {
  const store = createInitialStore();
  const a = await guest(store);
  await api(store, a, 'GET', '/api/v1/fridge/inventory');
  const ex = await handleApiRequest(store, 'GET', '/api/v1/me/export', q(), {}, a.headers);
  assert.equal(ex.status, 200);
  assert.ok(JSON.stringify(ex.data).includes('Đậu hũ non'));
  await handleApiRequest(store, 'DELETE', '/api/v1/me', q(), {}, a.headers);
  assert.equal((store.moduleRecords || []).filter(r => r.owner_id === a.user.id).length, 0);
});

test('UI: M18/M19/M20 live files register every screen and replace the desktop tab functions', async () => {
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const window = {};
  const ctx = vm.createContext({ window, document: {}, console });
  vm.runInContext(fs.readFileSync('ui-design/src/live_modules.js', 'utf8'), ctx);
  for (const m of ['m18', 'm19', 'm20']) vm.runInContext(fs.readFileSync(`ui-design/src/live/${m}.js`, 'utf8'), ctx);
  const mods = window.TOV_LIVE.modules;
  assert.deepEqual(Object.keys(mods.M18.screens), ['M18-S01', 'M18-S02']);
  assert.deepEqual(Object.keys(mods.M19.screens), ['M19-S01', 'M19-S02']);
  assert.deepEqual(Object.keys(mods.M20.screens), ['M20-S01', 'M20-S02']);
  assert.deepEqual(Object.keys(mods.M18.fns).sort(), ['loadLiveFridge', 'scanLiveFridgeItem']);
  assert.deepEqual(Object.keys(mods.M19.fns).sort(), ['loadLiveHealth', 'syncLiveWearable']);
  assert.deepEqual(Object.keys(mods.M20.fns).sort(), ['loadLiveCommunity', 'openLiveCreateRecipeModal', 'tipLiveRecipe']);
  // UI never posts invented sample numbers (the legacy loaders hard-coded 9,240 steps / Probi barcode)
  for (const m of ['m18', 'm19', 'm20']) {
    const src = fs.readFileSync(`ui-design/src/live/${m}.js`, 'utf8');
    assert.doesNotMatch(src, /9240|8934567890123|2,330|Chef Hưng/);
  }
});

test('M18-S01 "Sắp hết hạn – nấu ngay": items expiring ≤2 days → cookable catalogue dishes ranked by expiring items used; allergy/diet/no-drink gate; no LLM', async () => {
  const store = createInitialStore();
  // A drink that would use the eggs: must never be a pick.
  const base = store.dishes.find(d => d.id === 'DISH-102');
  store.dishes.push({ ...structuredClone(base), id: 'DISH-DRINK-T', name: 'Sữa trứng thử', category: 'drink', ingredients: [{ name: 'Trứng gà', amount: 2, unit: 'quả' }, { name: 'Đậu hũ non', amount: 1, unit: 'miếng' }] });
  const a = await guest(store);
  const realFetch = globalThis.fetch; let llmCalls = 0;
  globalThis.fetch = async (...x) => { llmCalls++; return realFetch(...x); };
  try {
    const inv = await api(store, a, 'GET', '/api/v1/fridge/inventory');
    const u = inv.data.use_soon;
    assert.equal(u.threshold_days, 2);
    const soonNames = inv.data.items.filter(i => !i.is_expired && i.hours_left <= 48).map(i => i.name);
    assert.deepEqual(u.expiring.map(e => e.name).sort(), soonNames.sort());
    assert.ok(!u.expiring.some(e => e.name === 'Thịt bò phi lê'), '14-day item is not "sắp hết hạn"');
    assert.ok(u.items.length > 0);
    for (const s of u.items) {
      const d = store.dishes.find(x => x.id === s.dish_id);
      assert.ok(d, 'catalogue dish only');
      assert.notEqual(d.category, 'drink');
      assert.ok(s.uses_expiring.length > 0 && s.uses_expiring.every(n => soonNames.includes(n)));
      assert.equal(s.uses_expiring_count, s.uses_expiring.length);
      assert.ok(Array.isArray(d.steps) && d.steps.length > 0, 'has a recipe to open');
    }
    for (let i = 1; i < u.items.length; i++) assert.ok(u.items[i - 1].uses_expiring_count >= u.items[i].uses_expiring_count, 'ranked by expiring items used');
    assert.ok(!u.items.some(s => s.dish_id === 'DISH-DRINK-T'));
    assert.equal(inv.data.suggestion.dish_id, u.items[0].dish_id, '"Nấu Ngay" opens the top expiring-first pick');
    // A dish using two expiring items outranks one-item dishes.
    store.dishes.push({ ...structuredClone(base), id: 'DISH-TWO-T', name: 'Đậu hũ sốt trứng thử', category: 'dish', allergen_tags: ['egg', 'soy'], ingredients: [{ name: 'Đậu hũ non', amount: 2, unit: 'miếng' }, { name: 'Trứng gà ta', amount: 2, unit: 'quả' }] });
    const two = (await api(store, a, 'GET', '/api/v1/fridge/inventory')).data.use_soon;
    assert.equal(two.items[0].dish_id, 'DISH-TWO-T');
    assert.equal(two.items[0].uses_expiring_count, 2);
    // Allergy hard filter: egg allergy removes it (and every egg dish).
    await handleApiRequest(store, 'PUT', '/api/v1/me/profile', q(), { hard_allergies: ['egg'] }, a.headers);
    const safe = (await api(store, a, 'GET', '/api/v1/fridge/inventory')).data.use_soon;
    for (const s of safe.items) assert.ok(!store.dishes.find(x => x.id === s.dish_id).allergen_tags.includes('egg'), s.dish_id);
    // Diet: vegetarian keeps only dishes flagged vegetarian/vegan (none of the meat/fish picks).
    await handleApiRequest(store, 'PUT', '/api/v1/me/profile', q(), { hard_allergies: [], diet_mode: 'vegetarian' }, a.headers);
    const veg = (await api(store, a, 'GET', '/api/v1/fridge/inventory')).data.use_soon;
    for (const s of veg.items) { const f = store.dishes.find(x => x.id === s.dish_id).diet_flags || []; assert.ok(f.includes('vegetarian') || f.includes('vegan'), s.dish_id); }
    const sug = await api(store, a, 'GET', '/api/v1/fridge/suggestions');
    for (const s of sug.data.items) { const d = store.dishes.find(x => x.id === s.dish_id); assert.notEqual(d.category, 'drink'); }
    assert.equal(llmCalls, 0, 'no LLM call');
  } finally { globalThis.fetch = realFetch; }
});

test('UI M18-S01: "Sắp hết hạn – nấu ngay" block — dish rows open the dish and its recipe, hidden when nothing expires, honest empty text', async () => {
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const window = {};
  const ctx = vm.createContext({ window, document: {}, console });
  vm.runInContext(fs.readFileSync('ui-design/src/live_modules.js', 'utf8'), ctx);
  vm.runInContext(fs.readFileSync('ui-design/src/live/m18.js', 'utf8'), ctx);
  const B = window.TOV_LIVE.modules.M18.useSoonBlock;
  const c = { H: s => String(s ?? '').replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`), J: s => String(s) };
  assert.equal(B(c, { use_soon: { expiring: [], items: [] } }, 'm'), '');
  const html = B(c, { applied_allergies: ['egg'], use_soon: { expiring: [{ name: 'Đậu hũ non' }], items: [{ dish_id: 'DISH-106', name: 'Bún riêu <b>', uses_expiring: ['Đậu hũ non'], uses_expiring_count: 1, missing_count: 2, prep_minutes: 30 }] } }, 'm');
  assert.match(html, /Sắp hết hạn – nấu ngay/);
  assert.match(html, /P2\.dish\('DISH-106'\)/);
  assert.match(html, /P2\.dish\('DISH-106','M2-S06'\)/);
  assert.match(html, /Dùng 1 đồ sắp hết hạn: Đậu hũ non/);
  assert.match(html, /đã lọc theo dị ứng/);
  assert.doesNotMatch(html, /<b>'/);
  assert.match(B(c, { use_soon: { expiring: [{ name: 'Cá' }], items: [] } }, 'd'), /Chưa có món trong danh mục dùng được/);
  const src = fs.readFileSync('ui-design/src/live/m18.js', 'utf8');
  assert.match(src, /\$\{useSoonBlock\(ctx, d, "m"\)\}/);
  assert.match(src, /\$\{useSoonBlock\(ctx, d, "d"\)\}/);
});

test('M18: eggs pair by kind — "Trứng gà ta" matches "Trứng gà" / plain "Trứng", not "Trứng cút" or "Hột vịt lộn"', async () => {
  const store = createInitialStore();
  const base = store.dishes.find(d => d.id === 'DISH-102');
  const mk = (id, ing) => ({ ...structuredClone(base), id, name: id, allergen_tags: ['egg'], ingredients: [{ name: ing, amount: 1, unit: 'quả' }] });
  store.dishes.push(mk('DISH-EGG-GA', 'Trứng gà'), mk('DISH-EGG-PLAIN', 'Trứng'), mk('DISH-EGG-CUT', 'Trứng cút'), mk('DISH-EGG-LON', 'Hột vịt lộn'));
  const a = await guest(store);
  const sug = await api(store, a, 'GET', '/api/v1/fridge/suggestions?limit=12');
  const ids = sug.data.items.filter(s => s.matched.includes('Trứng gà ta')).map(s => s.dish_id);
  assert.ok(ids.includes('DISH-EGG-GA') && ids.includes('DISH-EGG-PLAIN'), ids.join());
  assert.ok(!ids.includes('DISH-EGG-CUT') && !ids.includes('DISH-EGG-LON') && !ids.includes('DISH-111'), ids.join());
});

test('M18 (sweep ops): a dish with few fridge ingredients (<30% and >6 missing) ranks after better-covered ones', async () => {
  const { rankFridgeDishes, isLowCoverage } = await import('../src/modules/m18.js');
  assert.equal(isLowCoverage(21, 11), true);
  assert.equal(isLowCoverage(21, 5), false, 'a short recipe is fine');
  assert.equal(isLowCoverage(50, 8), false);
  const store = createInitialStore();
  const a = await guest(store);
  const r = await api(store, a, 'GET', '/api/v1/fridge/inventory');
  const items = r.data.use_soon.items;
  assert.ok(items.length >= 1);
  for (const it of items) assert.equal(typeof it.coverage_pct, 'number');
  // within the same expiring-item count, no low-coverage dish comes before a well-covered one
  for (let i = 1; i < items.length; i++)
    if (items[i].uses_expiring_count === items[i - 1].uses_expiring_count) assert.ok(!(items[i - 1].low_coverage && !items[i].low_coverage), JSON.stringify(items.map(x => [x.name, x.coverage_pct])));
  assert.equal(typeof rankFridgeDishes, 'function');
});

test('UI M18 (sweep ops): EAN-13 checked on the device before any request; Xoá / Đã dùng hết ask first', async () => {
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const window = {};
  const ctx = vm.createContext({ window, document: {}, console });
  vm.runInContext(fs.readFileSync('ui-design/src/live_modules.js', 'utf8'), ctx);
  vm.runInContext(fs.readFileSync('ui-design/src/live/m18.js', 'utf8'), ctx);
  const M = window.TOV_LIVE.modules.M18;
  assert.equal(M.ean13Ok('8934567890120'), true);
  assert.equal(M.ean13Ok('8930000000001'), ean13Valid('8930000000001'));
  assert.equal(M.ean13Ok('8934567890123'), false);
  // remove: the user says no → no request
  const calls = [];
  window.confirm = () => false;
  const c = { api: async (p, m) => { calls.push([p, m || 'GET']); return { items: [{ id: 'X1', name: 'Trứng' }] }; }, action: () => calls.push(['ACTION']), status() {}, reload() {} };
  await M.actions.remove(c, 'X1', 'm');
  await M.actions.consume(c, 'X1', 'all', 'm');
  assert.ok(!calls.some(x => x[0] === 'ACTION' || x[1] === 'DELETE'), JSON.stringify(calls));
  window.confirm = () => true;
  await M.actions.remove(c, 'X1', 'm');
  assert.ok(calls.some(x => x[0] === 'ACTION'));
  const src = fs.readFileSync('ui-design/src/screens_m9_m10_expansion.js', 'utf8');
  assert.doesNotMatch(src, /Mẹ AI|Barcode & OCR Scanner|VietQR 1-Click Tipping|Apple Health Sync/);
});
