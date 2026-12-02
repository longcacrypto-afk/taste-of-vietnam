// Backlog-3: sourced market price table (docs/data/market-prices.csv → .json), the cost
// estimate extensions, the per-person sanity range by tray role, and the demo pricing script
// (formats kept so the diff shows only price lines). Costs are ESTIMATES, never invented:
// a dish whose ingredients are not ≥85% priced, or whose cost/person is absurd, stays unpriced.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildPriceTable, parseCsv } from '../scripts/build-market-prices.mjs';
import { priceRecipes, serializeAppRecipes, patchCsv } from '../scripts/price-demo-recipes.mjs';
import { estimateCost } from '../src/services/recipeScaler.js';
import { costSanity, COVERAGE_MIN, PER_PERSON_RANGE } from '../src/services/marketCostSanity.js';
import { DEMO_RECIPES } from '../src/data/demoRecipesData.js';
import { DEMO_CATALOG_ROWS } from '../src/data/demoCatalogData.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('buildPriceTable: kg/lít → per_kg, piece units → per_unit, water free, empty price → not_found', () => {
  const csv = 'key,nguyen_lieu,don_vi,gia_vnd,nguon_url,ngay,trich_dan,piece_g,match,ghi_chu\n'
    + 'pork,thịt heo,kg,145000,https://a.vn/x,2026-11,"Thịt vai 145.000 đồng/kg, ổn định",,thịt heo|nạc vai,\n'
    + 'egg,trứng gà,quả,3500,https://b.vn/y,2026-11,"Trứng ""ta"" 35.000đ/chục",55,trứng gà,\n'
    + 'oil,dầu ăn,lít,50000,https://c.vn,2026-11,q,,dầu ăn,\n'
    + 'water,nước,kg,0,,,,,nước lọc|nước,\n'
    + 'bamboo,Măng tươi,,,,,,,măng,chưa tìm được nguồn\n';
  assert.equal(parseCsv(csv)[1].trich_dan, 'Trứng "ta" 35.000đ/chục');
  const t = buildPriceTable(csv);
  assert.deepEqual(t.not_found, ['bamboo']);
  const by = Object.fromEntries(t.items.map(x => [x.key, x]));
  assert.equal(by.pork.per_kg, 145000);
  assert.deepEqual(by.pork.match, ['thịt heo', 'nạc vai']);
  assert.equal(by.pork.source_url, 'https://a.vn/x');
  assert.deepEqual(by.egg.per_unit, { unit: 'quả', vnd: 3500 });
  assert.equal(by.egg.piece_g, 55); assert.equal(by.egg.piece_g_is_estimate, true);
  assert.equal(by.oil.per_kg, 50000);
  assert.equal(by.water.per_kg, 0);
});

test('market-prices.json is exactly the build of market-prices.csv (CSV is the source)', () => {
  const csv = read('docs/data/market-prices.csv');
  const json = JSON.parse(read('docs/data/market-prices.json'));
  const t = buildPriceTable(csv);
  assert.deepEqual(json.items, t.items);
  assert.deepEqual(json.not_found, t.not_found);
  assert.equal(json.generated_from, 'docs/data/market-prices.csv');
  // Every priced row carries a source URL, a date and a verbatim quote.
  for (const r of parseCsv(csv).filter(r => r.gia_vnd !== '' && r.key !== 'water')) {
    assert.match(r.nguon_url, /^https?:\/\//, r.key);
    assert.ok(r.ngay && r.trich_dan, r.key);
  }
  // research-market-prices.mjs build must not overwrite the CSV-built table.
  assert.match(read('scripts/research-market-prices.mjs'), /--force/);
});

test('estimateCost: grams at a per-piece price, a whole "con" at 1 kg, parts per "con" not guessed', () => {
  const prices = { items: [
    { key: 'tofu', match: ['đậu hũ'], per_unit: { unit: 'miếng', vnd: 5000 }, piece_g: 150 },
    { key: 'chicken', match: ['gà ta', 'gà'], per_kg: 120000 }] };
  assert.equal(estimateCost([{ name: 'Đậu hũ', amount: 300, unit: 'g' }], prices).total, 10000);
  assert.equal(estimateCost([{ name: 'Đậu hũ', amount: 3, unit: 'bìa' }], prices).total, 15000, 'bìa = miếng');
  const whole = estimateCost([{ name: 'Gà ta', amount: 1, unit: 'con' }], prices);
  assert.equal(whole.total, 120000); assert.equal(whole.coverage, 1);
  const part = estimateCost([{ name: 'Đùi gà', amount: 2, unit: 'con' }], prices);
  assert.equal(part.total, null); assert.equal(part.coverage, 0);
  const shrimp = estimateCost([{ name: 'Tôm tươi', amount: 4, unit: 'con' }], { items: [{ key: 'shrimp', match: ['tôm'], per_kg: 195000 }] });
  assert.equal(shrimp.total, null, '4 con tôm is not 4 kg');
});

test('costSanity: Bún bò Nam Bộ 6.000đ for 2 is rejected, 169.000đ for 2 is kept', () => {
  const bun = DEMO_CATALOG_ROWS.find(r => r.name === 'Bún bò Nam Bộ');
  const low = costSanity(bun, 6000, 2);
  assert.equal(low.ok, false); assert.equal(low.role, 'don'); assert.equal(low.per_person, 3000);
  assert.equal(costSanity(bun, 169000, 2).ok, true);
  assert.equal(costSanity({ name: 'Rau muống luộc' }, 20000, 4).role, 'rau');
  assert.equal(costSanity({ name: 'Rau muống luộc' }, 20000, 4).ok, true);
  assert.equal(costSanity({ name: 'Bún bò' }, 400000, 2).ok, false, 'too expensive per person');
  assert.equal(COVERAGE_MIN, 0.85);
  for (const [a, b] of Object.values(PER_PERSON_RANGE)) assert.ok(a > 0 && b > a);
});

test('priceRecipes: never changes an existing cost, skips drinks, refuses low coverage', () => {
  const rows = [{ id: 'A', name: 'Bún bò Nam Bộ', category: 'dish' }, { id: 'B', name: 'Thịt kho', category: 'dish' },
    { id: 'C', name: 'Trà đá', category: 'drink' }, { id: 'D', name: 'Bún riêu', category: 'dish' }];
  const prices = { items: [{ key: 'beef', match: ['thịt bò'], per_kg: 250000 }] };
  const ing = [{ name: 'Thịt bò', amount: 300, unit: 'g' }];
  const recipes = { A: { base_servings: 2, ingredients: ing, market_cost_base: null }, B: { base_servings: 2, ingredients: ing, market_cost_base: 50000 },
    C: { base_servings: 2, ingredients: ing, market_cost_base: null }, D: { base_servings: 2, ingredients: [...ing, { name: 'Cua đồng', amount: 500, unit: 'g' }], market_cost_base: null } };
  const rep = priceRecipes(recipes, rows, prices);
  assert.equal(recipes.A.market_cost_base, 75000);
  assert.equal(recipes.B.market_cost_base, 50000);
  assert.equal(recipes.C.market_cost_base, null);
  assert.equal(recipes.D.market_cost_base, null);
  assert.match(rep.find(x => x.id === 'D').reason, /độ phủ/);
  assert.deepEqual(rep.map(x => x.id).sort(), ['A', 'D']);
});

test('pricing script keeps the generators\' formats (one recipe per line, 2-space JSON, CSV cells only)', () => {
  const src = read('src/data/demoRecipesData.js');
  const body = src.slice(src.indexOf('export const DEMO_RECIPES = ') + 'export const DEMO_RECIPES = '.length, src.lastIndexOf(';'));
  assert.equal(serializeAppRecipes(DEMO_RECIPES), body);
  assert.ok(src.split('\n').length > Object.keys(DEMO_RECIPES).length, 'one recipe per line');
  const j = read('docs/data/demo-recipes.json');
  assert.equal(JSON.stringify(JSON.parse(j), null, 2) + '\n', j);
  const csv = read('docs/data/demo-recipes.csv');
  assert.equal(patchCsv(csv, {}), csv, 'unchanged rows round-trip byte for byte');
  const id = csv.split('\n')[1].split(',')[0];
  const out = patchCsv(csv, { [id]: { total: 12000, coverage: 0.9 } }).split('\n');
  const cols = csv.split('\n')[0].split(',');
  assert.equal(out.filter((l, i) => l !== csv.split('\n')[i]).length, 1);
  assert.ok(out[1].includes(',12000,') && out[1].includes(',0.9,'), cols.join());
});

test('demo recipes: Bún bò Nam Bộ 169.000đ/2; every cost in migration 017 matches the data module and passes the sanity check', () => {
  const bun = DEMO_CATALOG_ROWS.find(r => r.name === 'Bún bò Nam Bộ');
  assert.equal(DEMO_RECIPES[bun.id].market_cost_base, 169000);
  assert.equal(DEMO_RECIPES[bun.id].base_servings, 2);
  const sql = read('src/db/migrations/017_demo_market_cost.sql');
  const rows = [...sql.matchAll(/\('(DISH-[\w]+)', (\d+), (\d+)\)/g)];
  assert.equal(rows.length, 24);
  const prices = JSON.parse(read('docs/data/market-prices.json'));
  const byId = Object.fromEntries(DEMO_CATALOG_ROWS.map(r => [r.id, r]));
  for (const [, id, cost, n] of rows) {
    const r = DEMO_RECIPES[id];
    assert.equal(r.market_cost_base, Number(cost), id);
    assert.equal(r.base_servings, Number(n), id);
    const e = estimateCost(r.ingredients, prices);
    assert.equal(e.total, Number(cost), id);
    assert.ok(e.coverage >= COVERAGE_MIN, id);
    assert.ok(costSanity(byId[id], e.total, r.base_servings).ok, id);
  }
  assert.match(sql, /is_demo = TRUE AND d\.market_cost_base IS NULL/);
  // The pricing pass never prices drinks.
  for (const [, id] of rows) assert.equal(byId[id].category, 'dish', id);
});
