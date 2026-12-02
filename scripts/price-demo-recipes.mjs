#!/usr/bin/env node
// =============================================================================
// Fill market_cost_base (chi phí đi chợ, ƯỚC TÍNH) of demo DISH recipes that have none, from the
// sourced price table docs/data/market-prices.csv → .json (scripts/build-market-prices.mjs).
// A cost is used only when the table prices ≥ COVERAGE_MIN (85%) of the recipe's quantified main
// ingredients (by weight; spoon seasonings and water left out) AND the cost per person is inside
// the sanity range for the dish's tray role (src/services/marketCostSanity.js). Otherwise the dish
// stays "chưa có giá đi chợ". Existing costs are never changed. Drinks are never priced here.
//   node scripts/price-demo-recipes.mjs [--dry] [--migration NNN_name] [--ids DISH-D001,DISH-D002]
// Writes src/data/demoRecipesData.js, docs/data/demo-recipes.json/.csv and, with --migration, an
// idempotent SQL migration that fills only demo rows whose market_cost_base is still NULL.
// =============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { estimateCost } from '../src/services/recipeScaler.js';
import { costSanity, COVERAGE_MIN } from '../src/services/marketCostSanity.js';
import { DEMO_RECIPES } from '../src/data/demoRecipesData.js';
import { DEMO_CATALOG_ROWS } from '../src/data/demoCatalogData.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BASIS = 'Ước tính từ bảng giá chợ có nguồn docs/data/market-prices.csv (độ phủ ≥85%, kiểm min/max theo số người)';

export function priceRecipes(recipes, rows, prices, onlyIds = null) {
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  const report = [];
  for (const [id, r] of Object.entries(recipes)) {
    const row = byId[id];
    if (!row || row.category !== 'dish' || r.market_cost_base !== null && r.market_cost_base !== undefined) continue;
    if (onlyIds && !onlyIds.includes(id)) continue;
    const e = estimateCost(r.ingredients || [], prices);
    const s = e.total ? costSanity(row, e.total, r.base_servings) : null;
    const ok = e.total !== null && e.coverage >= COVERAGE_MIN && s.ok;
    report.push({ id, name: row.name, coverage: e.coverage, total: e.total, servings: r.base_servings, per_person: s?.per_person ?? null, role: s?.role ?? null, ok,
      reason: ok ? null : e.coverage < COVERAGE_MIN ? `độ phủ ${Math.round(e.coverage * 100)}% < 85%` : `ngoài khoảng ${s.min}–${s.max}đ/người` });
    if (ok) r.market_cost_base = e.total;
  }
  return report;
}


/** Same serialisation as scripts/research-recipes.mjs build: one `"DISH-…":{…}` per line. */
export function serializeAppRecipes(recipes) {
  return JSON.stringify(recipes, null, 0).replace(/\},"DISH/g, '},\n"DISH');
}

/** Set market_cost_base / market_cost_coverage of the priced rows only; every other byte unchanged. */
export function patchCsv(text, rep) {
  const lines = text.split('\n');
  const cols = lines[0].split(',');
  const iCost = cols.indexOf('market_cost_base'), iCov = cols.indexOf('market_cost_coverage');
  return lines.map((ln, n) => {
    if (n === 0 || !ln) return ln;
    const x = rep[ln.split(',')[0]]; if (!x) return ln;
    const cells = splitCsvLine(ln);
    cells[iCost] = String(x.total); cells[iCov] = String(Math.round(x.coverage * 100) / 100);
    return cells.join(',');
  }).join('\n');
}
// Split one CSV line keeping each cell's raw text (quotes included), so untouched cells round-trip.
function splitCsvLine(ln) {
  const out = []; let cell = '', q = false;
  for (const c of ln) {
    if (c === '"') q = !q;
    if (c === ',' && !q) { out.push(cell); cell = ''; } else cell += c;
  }
  out.push(cell); return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const prices = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/data/market-prices.json'), 'utf8'));
  const recipes = structuredClone(DEMO_RECIPES);
  const report = priceRecipes(recipes, DEMO_CATALOG_ROWS, prices, arg('--ids')?.split(','));
  for (const x of report) console.log(x.ok ? '✓' : '·', x.id, x.name, `phủ ${Math.round(x.coverage * 100)}%`, x.total ?? '', `/${x.servings}`, x.per_person ? `${x.per_person}đ/người` : '', x.reason || '');
  const priced = report.filter(x => x.ok);
  console.log(`priced ${priced.length}/${report.length}`);
  if (process.argv.includes('--dry')) process.exit(0);
  // Keep each file in the exact format its generator writes (scripts/research-recipes.mjs build):
  // app copy = one recipe per line; JSON copy = 2-space indent; CSV = only the priced rows' cost
  // cells change. So the diff shows only the price lines.
  const file = path.join(ROOT, 'src/data/demoRecipesData.js');
  const src = fs.readFileSync(file, 'utf8');
  const head = src.slice(0, src.indexOf('export const DEMO_RECIPES'));
  fs.writeFileSync(file, head + `export const DEMO_RECIPES = ${serializeAppRecipes(recipes)};\n`);
  const rep = Object.fromEntries(priced.map(x => [x.id, x]));
  const jf = path.join(ROOT, 'docs/data/demo-recipes.json');
  const j = JSON.parse(fs.readFileSync(jf, 'utf8'));
  for (const r of j.recipes) {
    const x = rep[r.dish_id]; if (!x) continue;
    r.market_cost_base = x.total; r.market_cost_coverage = Math.round(x.coverage * 100) / 100; r.market_cost_basis = BASIS;
  }
  fs.writeFileSync(jf, JSON.stringify(j, null, 2) + '\n');
  const cf = path.join(ROOT, 'docs/data/demo-recipes.csv');
  fs.writeFileSync(cf, patchCsv(fs.readFileSync(cf, 'utf8'), rep));
  const mig = arg('--migration');
  if (mig && priced.length) {
    const sql = `-- Chi phí đi chợ (market_cost_base, ƯỚC TÍNH) cho món DEMO chưa có giá, tính từ bảng giá chợ có nguồn
-- docs/data/market-prices.csv (scripts/price-demo-recipes.mjs): chỉ món có độ phủ giá ≥85% nguyên liệu chính
-- và chi phí/người nằm trong khoảng hợp lý theo vai trò mâm (src/services/marketCostSanity.js).
-- Idempotent: chỉ dòng is_demo còn market_cost_base NULL; giá quy theo base_servings của chính dòng đó.
UPDATE dishes AS d SET
  market_cost_base = CASE WHEN d.base_servings = v.servings THEN v.cost
                          ELSE (ROUND(v.cost::numeric * d.base_servings / v.servings / 1000) * 1000)::INT END
FROM (VALUES
${priced.map(x => `  ('${x.id}', ${x.total}, ${x.servings})`).join(',\n')}
) AS v(id, cost, servings)
WHERE d.id = v.id AND d.is_demo = TRUE AND d.market_cost_base IS NULL AND d.base_servings > 0;
`;
    fs.writeFileSync(path.join(ROOT, 'src/db/migrations', mig + '.sql'), sql);
    console.log('wrote migration', mig);
  }
}
