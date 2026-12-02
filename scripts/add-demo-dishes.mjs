#!/usr/bin/env node
// =============================================================================
// ADD DEMO DISHES with a sourced recipe (backlog-3: món rau/gỏi/luộc + canh for the M11 tray).
//
//   node scripts/add-demo-dishes.mjs add --cache <dir>        # spec → catalogue + recipes (skips ids already present)
//   node scripts/add-demo-dishes.mjs migration 018_name        # SQL that inserts those rows into a seeded database
//
// Spec: docs/data/demo-dishes-added.json — per dish the catalogue fields, the recipe page
// (source_url, Exa query) and the recipe STRUCTURED from that page (same JSON shape the LLM
// returns in scripts/research-recipes.mjs; here structured by hand from the page text).
// `add` refuses a dish unless the page text (Exa result cached in <dir>/<cache>.json) passes the
// same validation as the research build (ingredient phrases + amounts in the page, steps overlap
// the page, dish name on the page). Allergen tags come from EVERY ingredient (allergenLexicon).
// Market cost: only from docs/data/market-prices.json with coverage ≥85% and the per-person
// sanity range (src/services/marketCostSanity.js); an unpriced dish is NOT added (M11 needs it).
// ref_price (no eat-out price exists for a home side dish) = the estimated market cost per
// person, price_basis 'estimate'. Files keep their generators' formats.
// DEMO ONLY (is_demo): removed with the demo catalogue (docs/DEMO_CATALOG.md).
// =============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, cleanIngredient, cleanStep, orderTags } from './research-recipes.mjs';
import { serializeAppRecipes } from './price-demo-recipes.mjs';
import { allergensForIngredient } from '../src/services/allergenLexicon.js';
import { estimateCost } from '../src/services/recipeScaler.js';
import { costSanity, COVERAGE_MIN } from '../src/services/marketCostSanity.js';
import { removeVietnameseTones } from '../src/services/textUtils.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (f) => path.join(ROOT, f);
const REGION_LABEL = { bac: 'Bắc', trung: 'Trung', nam: 'Nam', toan_quoc: 'Toàn quốc' };
const BASIS = 'Ước tính từ bảng giá chợ có nguồn docs/data/market-prices.csv (độ phủ ≥85%, kiểm min/max theo số người)';

/** Data-module row line: `  {"id": "…", "k": v, …},` (the CSV converter's spacing). */
export function rowLine(r) {
  const v = (x) => (Array.isArray(x) ? '[' + x.map(y => JSON.stringify(y)).join(', ') + ']' : JSON.stringify(x));
  return '  {' + Object.entries(r).map(([k, x]) => `${JSON.stringify(k)}: ${v(x)}`).join(', ') + '}';
}
const csvCell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Build catalogue row + recipe entries for one spec dish; throws when it does not validate or price. */
export function buildDish(spec, search, prices) {
  const s = spec.row;
  const d = { ...s, category: 'dish', diet_flags: [], description: s.description };
  const v = validate(d, search, { content: JSON.stringify(spec.structured) });
  if (!v.ok) throw new Error(`${s.id} ${s.name}: ${v.reason}`);
  if (v.src.url !== spec.source_url) throw new Error(`${s.id}: source_index points at ${v.src.url}`);
  const ingredients = v.keep.map(cleanIngredient).filter(i => i.name);
  const steps = v.j.steps.map(cleanStep).filter(x => x.instruction);
  const sum = (types) => steps.filter(x => types.includes(x.type)).reduce((a, x) => a + (x.duration_min || 0), 0);
  const base = v.servingsInSrc ? v.j.base_servings : 2;
  const cost = estimateCost(ingredients, prices);
  const sanity = cost.total ? costSanity(d, cost.total, base) : null;
  if (!cost.total || cost.coverage < COVERAGE_MIN || !sanity.ok) {
    throw new Error(`${s.id} ${s.name}: chưa đủ giá (phủ ${Math.round(cost.coverage * 100)}%, ${cost.total ?? '—'}đ/${base} người)`);
  }
  const allergens = orderTags([...new Set(v.j.ingredients.flatMap(i => allergensForIngredient(i?.name)))]);
  const perPerson = Math.max(1000, Math.round(cost.total / base / 1000) * 1000);
  const row = {
    id: s.id, category: 'dish', name: s.name, region: s.region, description: s.description, ingredients: s.ingredients,
    meal_slots: ['lunch', 'dinner'], is_soup: s.is_soup, spice_level: s.spice_level, allergen_tags: allergens, diet_flags: [],
    price_min_vnd: perPerson, price_max_vnd: perPerson, ref_price: perPerson, price_basis: 'estimate', price_source_url: null,
    calories: s.calories, weather_fit: s.weather_fit, tags: [], source_url: spec.source_url
  };
  const recipe = {
    dish_id: s.id, name: s.name, category: 'dish', status: 'ok', is_demo: true,
    base_servings: base, base_servings_is_estimate: !v.servingsInSrc, servings_text: v.servingsInSrc ? v.j.servings_text : null,
    prep_time: sum(['prep']), cook_time: sum(['cook', 'passive']), wait_time: sum(['wait']),
    difficulty: ['Dễ', 'Trung bình', 'Khó'].includes(v.j.difficulty) ? v.j.difficulty : null,
    ingredients: ingredients.map(({ allergens: _a, ...i }) => i), steps,
    market_cost_base: cost.total, market_cost_is_estimate: true, market_cost_coverage: cost.coverage, market_cost_basis: BASIS,
    source_urls: [spec.source_url], source_title: v.src.title || null,
    allergens_from_recipe: allergens, allergen_flags_added: [],
    validation: { ingredient_match: Math.round(v.ingOk * 100) / 100, step_match: Math.round(v.stepOk * 100) / 100, dropped_ingredients: v.dropped, amounts_not_in_source: v.unstated },
    researched: { model: 'cấu trúc thủ công từ trang nguồn (docs/data/demo-dishes-added.json)', exa_query: spec.exa_query, at: spec.researched_at }
  };
  return { row, recipe, title: v.src.title || '' };
}

function add(cacheDir) {
  const spec = JSON.parse(fs.readFileSync(P('docs/data/demo-dishes-added.json'), 'utf8'));
  const prices = JSON.parse(fs.readFileSync(P('docs/data/market-prices.json'), 'utf8'));
  const dataFile = P('src/data/demoCatalogData.js');
  const dataSrc = fs.readFileSync(dataFile, 'utf8');
  const have = new Set([...dataSrc.matchAll(/^ {2}\{"id": "([^"]+)"/gm)].map(m => m[1]));
  const built = [];
  for (const s of spec.dishes) {
    if (have.has(s.row.id)) { console.log('·', s.row.id, 'đã có'); continue; }
    const f = path.join(cacheDir, `${s.cache}.json`);
    if (!fs.existsSync(f)) throw new Error(`${s.row.id}: thiếu trang nguồn đã tải ${f} (Exa) — không thêm món chưa kiểm`);
    const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
    const b = buildDish(s, { query: raw.q, results: raw.results }, prices);
    console.log('✓', s.row.id, s.row.name, `${b.recipe.market_cost_base}đ/${b.recipe.base_servings} người (phủ ${Math.round(b.recipe.market_cost_coverage * 100)}%)`, b.row.allergen_tags.join(';'));
    built.push(b);
  }
  if (!built.length) return;
  const lastDish = (lines, re) => { let k = -1; lines.forEach((l, i) => { if (re.test(l)) k = i; }); return k; };
  // Catalogue data module: new dish lines after the last dish line.
  const dl = dataSrc.split('\n');
  let k = lastDish(dl, /^ {2}\{"id": "DISH-D\d/);
  dl.splice(k + 1, 0, ...built.map(b => rowLine(b.row) + ','));
  fs.writeFileSync(dataFile, dl.join('\n').replace(/\/\/ DEMO CATALOGUE DATA — \d+ dishes \(DISH-D001…D\d+\)/, () => {
    const n = dl.filter(l => /^ {2}\{"id": "DISH-D\d/.test(l)).length;
    return `// DEMO CATALOGUE DATA — ${n} dishes (DISH-D001…D${String(n).padStart(3, '0')})`;
  }));
  // Catalogue CSV.
  const cf = P('docs/data/demo-catalog-dishes-drinks.csv');
  const cl = fs.readFileSync(cf, 'utf8').split('\n');
  k = lastDish(cl, /^DISH-D\d/);
  cl.splice(k + 1, 0, ...built.map(({ row: r, title }) => [r.id, r.category, r.name, removeVietnameseTones(r.name), r.region, REGION_LABEL[r.region], r.description,
    r.ingredients.join(';'), r.meal_slots.join(';'), r.is_soup, r.spice_level, r.allergen_tags.join(';'), r.diet_flags.join(';'), r.price_min_vnd, r.price_max_vnd,
    r.ref_price, r.price_basis, r.price_source_url || '', r.calories, 'true', r.weather_fit.join(';'), r.tags.join(';'), r.source_url, title, 'true'].map(csvCell).join(',')));
  fs.writeFileSync(cf, cl.join('\n'));
  // Recipes: reviewable JSON (2-space), summary CSV, app copy (one recipe per line).
  const jf = P('docs/data/demo-recipes.json');
  const j = JSON.parse(fs.readFileSync(jf, 'utf8'));
  k = j.recipes.findLastIndex(r => r.category === 'dish');
  j.recipes.splice(k + 1, 0, ...built.map(b => b.recipe));
  fs.writeFileSync(jf, JSON.stringify(j, null, 2) + '\n');
  const rf = P('docs/data/demo-recipes.csv');
  const rl = fs.readFileSync(rf, 'utf8').split('\n');
  k = lastDish(rl, /^DISH-D\d/);
  rl.splice(k + 1, 0, ...built.map(({ recipe: r }) => [r.dish_id, r.name, r.category, r.status, '', r.base_servings, r.base_servings_is_estimate, r.prep_time, r.cook_time, r.difficulty ?? '',
    r.ingredients.map(i => `${i.name} ${i.amount ?? ''} ${i.unit}`.replace(/\s+/g, ' ').trim()).join('; '), r.steps.length, r.market_cost_base, true, r.market_cost_coverage,
    '', r.source_urls[0], 'true'].map(csvCell).join(',')));
  fs.writeFileSync(rf, rl.join('\n'));
  const af = P('src/data/demoRecipesData.js');
  const asrc = fs.readFileSync(af, 'utf8');
  const head = asrc.slice(0, asrc.indexOf('export const DEMO_RECIPES'));
  const cur = JSON.parse(asrc.slice(asrc.indexOf('{'), asrc.lastIndexOf('}') + 1));
  const entries = Object.entries(cur);
  k = entries.findLastIndex(([id]) => /^DISH-D\d/.test(id));
  entries.splice(k + 1, 0, ...built.map(({ recipe: r }) => [r.dish_id, {
    base_servings: r.base_servings, base_servings_is_estimate: r.base_servings_is_estimate, prep_time: r.prep_time, cook_time: r.cook_time, wait_time: r.wait_time,
    difficulty: r.difficulty, ingredients: r.ingredients, steps: r.steps.map(({ text: _t, ...st }) => st), market_cost_base: r.market_cost_base,
    market_cost_is_estimate: true, source_urls: r.source_urls, source_title: r.source_title }]));
  fs.writeFileSync(af, head + `export const DEMO_RECIPES = ${serializeAppRecipes(Object.fromEntries(entries))};\n`);
  console.log(`added ${built.length} dishes`);
}

const lit = (s) => (s == null ? 'NULL' : `'${String(s).replace(/'/g, "''")}'`);
const arr = (a) => `ARRAY[${a.map(lit).join(', ')}]::text[]`;
const jsonb = (x) => `$j$${JSON.stringify(x)}$j$::jsonb`;

/** SQL inserting the spec's dishes exactly as the seed would (src/db/seedCatalog.js insertDemoCatalog). */
export async function migrationSql() {
  const spec = JSON.parse(fs.readFileSync(P('docs/data/demo-dishes-added.json'), 'utf8'));
  const ids = new Set(spec.dishes.map(s => s.row.id));
  const { demoCatalogDishes } = await import('../src/data/demoCatalog.js');
  const rows = demoCatalogDishes().filter(d => ids.has(d.id));
  if (rows.length !== ids.size) throw new Error('run `add` first: not every spec dish is in the catalogue');
  const values = rows.map(d => `  (${[lit(d.id), lit(d.name), lit(removeVietnameseTones(d.name)), lit(d.region), arr(d.meal_slots), arr(d.diet_flags), arr(d.allergen_tags),
    d.spice_level, d.calories, d.ref_price, jsonb(d.ingredients), jsonb(d.steps), lit(d.description), arr(d.tags), arr(d.weather_fit), d.base_servings,
    d.is_soup, lit(d.category), d.market_cost_base ?? 'NULL', d.prep_minutes ?? 25, lit(d.difficulty ?? null), jsonb(d.recipe_meta)].join(', ')})`);
  return `-- Demo catalogue (docs/DEMO_CATALOG.md), backlog-3: ${rows.length} món rau/gỏi/luộc + canh có công thức từ nguồn
-- (docs/data/demo-dishes-added.json, scripts/add-demo-dishes.mjs) for the M11 tray. Same values the seed inserts
-- (insertDemoCatalog). Idempotent and only for a database whose demo catalogue is already seeded:
-- a fresh database (no demo rows yet) gets them from the seed, SEED_DEMO_CATALOG=false databases never.
INSERT INTO dishes (id, name, unaccented_name, region, meal_slots, diet_flags, allergen_flags, spice_level, calories,
  estimated_price_vnd, ingredients, recipe_steps, description, tags, weather_fit, base_servings, is_soup, category,
  market_cost_base, prep_time_minutes, difficulty, recipe_meta, is_demo)
SELECT v.*, TRUE FROM (VALUES
${values.join(',\n')}
) AS v(id, name, unaccented_name, region, meal_slots, diet_flags, allergen_flags, spice_level, calories,
  estimated_price_vnd, ingredients, recipe_steps, description, tags, weather_fit, base_servings, is_soup, category,
  market_cost_base, prep_time_minutes, difficulty, recipe_meta)
WHERE EXISTS (SELECT 1 FROM dishes WHERE is_demo)
ON CONFLICT (id) DO NOTHING;
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a1, a2] = process.argv.slice(2);
  if (cmd === 'add') add(a1 === '--cache' ? path.resolve(a2) : P('scripts/.cache/demo-dishes'));
  else if (cmd === 'migration' && a1) { fs.writeFileSync(P(`src/db/migrations/${a1}.sql`), await migrationSql()); console.log('wrote', a1); }
  else console.log('usage: node scripts/add-demo-dishes.mjs add [--cache dir] | migration NNN_name');
}
