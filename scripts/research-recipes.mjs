#!/usr/bin/env node
// =============================================================================
// OFFLINE RECIPE RESEARCH for the demo catalogue (docs/RECIPES_COOKING.md)
//
//   node scripts/research-recipes.mjs fetch [--ids DISH-D001,DISH-D002] [--drinks] [--refresh]
//   node scripts/research-recipes.mjs build
//
// fetch: per demo dish, ONE Exa search (3 results, full text ≤ 4000 chars each), then ONE
//        LLM call (CometAPI, gemini-2.5-flash-lite, JSON mode) that only STRUCTURES the
//        recipe found in those texts. Raw responses are cached in scripts/.cache/recipes/
//        (gitignored) so `build` is reproducible offline and re-runs cost nothing.
// build: validates every structured recipe against its own source text (ingredient
//        phrases + amounts must appear in the source, steps must overlap it), rejects
//        recipes that contradict a vegan/vegetarian dish, normalises units, estimates the
//        market cost from docs/data/market-prices.json, checks allergens (ADD-only) and writes
//          docs/data/demo-recipes.json            full reviewable data (incl. rejections)
//          docs/data/demo-recipes.csv             one row per dish (summary)
//          docs/data/demo-recipes-allergen-changes.csv
//          src/data/demoRecipesData.js            the app's copy (generated)
//        and patches allergen_flags in docs/data/demo-catalog-dishes-drinks.csv and
//        src/data/demoCatalogData.js (additions only).
//
// The app never calls Exa or the LLM for recipes at runtime.
// Credentials: run through the Hark shell with providers exa + cometapi (the gateway adds
// them on the wire); NODE_USE_ENV_PROXY=1 is needed for Node fetch in the sandbox.
// =============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_CATALOG_ROWS } from '../src/data/demoCatalogData.js';
import { allergensForIngredient, dietConflict } from '../src/services/allergenLexicon.js';
import { removeVietnameseTones as plain } from '../src/services/textUtils.js';
import { normaliseUnit, estimateCost, KITCHEN_UNITS } from '../src/services/recipeScaler.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = process.env.RECIPE_CACHE_DIR || path.join(ROOT, 'scripts/.cache/recipes');
const MODEL = 'gemini-2.5-flash-lite';
const args = process.argv.slice(2);
const cmd = args[0];
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const has = (k) => args.includes(k);
const isMain = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) fs.mkdirSync(CACHE, { recursive: true });

const readJson = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function post(url, body, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000) });
      const t = await r.text();
      if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 200)}`);
      return JSON.parse(t);
    } catch (e) {
      if (i >= tries) throw e;
      await sleep(1500 * i);
    }
  }
}

// Pass 1: 4000 chars/result. Pass 2 (--pass2, only for dishes pass 1 could not use): another
// query wording and 10000 chars/result, because many pages were cut before the steps.
const PASS2 = has('--pass2');
const MAXCH = PASS2 ? 10000 : 4000;
const exa = (query) => post('https://api.exa.ai/search', { query, numResults: 3, contents: { text: { maxCharacters: MAXCH } } });

const SYSTEM = `Bạn là trợ lý CẤU TRÚC HOÁ công thức nấu ăn tiếng Việt. Bạn KHÔNG được bịa: chỉ dùng thông tin có trong các NGUỒN được cung cấp.
Chọn MỘT nguồn có công thức đầy đủ nhất (có định lượng nguyên liệu và các bước) cho đúng món được hỏi, rồi trả JSON:
{
 "usable": true|false,
 "reason": "ngắn gọn nếu usable=false (vd: không nguồn nào có định lượng, nguồn là món khác)",
 "source_index": số thứ tự nguồn (0,1,2),
 "servings_text": "cụm từ NGUYÊN VĂN trong nguồn nói khẩu phần, vd 'Dành cho 4-5 người', hoặc null",
 "base_servings": số người theo nguồn (khoảng thì lấy số nhỏ), null nếu nguồn không ghi,
 "difficulty": "Dễ"|"Trung bình"|"Khó"|null (null nếu nguồn không nói),
 "ingredients": [ { "name": "tên nguyên liệu ngắn gọn", "amount": số hoặc null, "unit": "g|kg|ml|lít|muỗng canh|muỗng cà phê|quả|củ|cây|tép|nhánh|lá|bó|miếng|con|chén|bát|gói|nhúm|vừa đủ|...", "group": "nhóm như nguồn chia (vd 'Nước dùng', 'Ướp thịt', 'Nước chấm', 'Rau ăn kèm') hoặc 'Nguyên liệu chính'", "source_text": "đoạn NGUYÊN VĂN trong nguồn ghi nguyên liệu này" } ],
 "steps": [ { "title": "tiêu đề ngắn ≤ 8 từ", "instruction": "nội dung bước, diễn đạt lại sát nguồn", "duration_min": số phút hoặc null, "duration_in_source": true nếu nguồn ghi rõ thời gian của bước này, "type": "prep"|"cook"|"wait"|"passive", "parallel_ok": true|false } ]
}
Quy tắc:
- amount là SỐ đúng như nguồn (khoảng '4-6' → lấy 4; '1/2' → 0.5; '1,5' → 1.5). Nguồn ghi 'vừa đủ', 'ít', 'tùy khẩu vị' → amount null, unit 'vừa đủ'.
- Giữ đơn vị của nguồn (đổi 'thìa canh'→'muỗng canh', 'thìa cà phê'/'muỗng nhỏ'→'muỗng cà phê', 'gr'/'gram'→'g', 'trái'→'quả').
- type: prep = sơ chế, thái, ướp có người làm; cook = đứng bếp (xào, chiên, nướng, trụng); wait = chờ ướp/ngâm/để nguội không cần làm gì; passive = ninh/hầm/hấp/nấu lâu chỉ cần trông chừng.
- duration_min: nếu nguồn ghi thời gian thì dùng đúng số đó (duration_in_source=true); nếu không, ước lượng hợp lý số phút và đặt duration_in_source=false.
- parallel_ok=true khi bước có thể làm SONG SONG với bước khác (vd sơ chế rau trong lúc ninh nước dùng, bước wait/passive).
- Nếu không nguồn nào là công thức có định lượng cho món này → usable=false.
- Chỉ trả JSON.`;

async function structure(dish, results) {
  const sources = results.map((r, i) => `### NGUỒN ${i} — ${r.title || ''}\nURL: ${r.url}\n${(r.text || '').slice(0, MAXCH)}`).join('\n\n');
  const user = `MÓN: ${dish.name} (${dish.category === 'drink' ? 'đồ uống' : 'món ăn'}; mô tả: ${dish.description})\n` +
    (dish.diet_flags.length ? `Lưu ý: món này là món ${dish.diet_flags.includes('vegan') ? 'CHAY THUẦN' : 'CHAY'}; chỉ chọn công thức chay.\n` : '') +
    `\n${sources}`;
  const res = await post('https://api.cometapi.com/v1/chat/completions', {
    model: MODEL, max_tokens: 3000, temperature: 0.1, response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }]
  });
  const content = res.choices?.[0]?.message?.content || '';
  return { content, usage: res.usage ? { prompt_tokens: res.usage.prompt_tokens, completion_tokens: res.usage.completion_tokens } : null };
}

function targets() {
  let ids = opt('--ids') ? new Set(opt('--ids').split(',')) : null;
  if (PASS2 && !ids) {
    const prev = readJson(path.join(ROOT, 'docs/data/demo-recipes.json'));
    ids = new Set((prev?.recipes || []).filter(r => r.status !== 'ok' && !r.pass2).map(r => r.dish_id));
  }
  return DEMO_CATALOG_ROWS.filter(r => (ids ? ids.has(r.id) : (r.category === 'dish' || has('--drinks'))));
}

async function fetchAll() {
  const list = targets();
  const limit = Number(opt('--concurrency') || 5);
  let i = 0, exaCalls = 0, llmCalls = 0;
  const worker = async () => {
    while (i < list.length) {
      const d = list[i++];
      const sfx = PASS2 ? '.p2' : '';
      const ef = path.join(CACHE, `${d.id}${sfx}.exa.json`), lf = path.join(CACHE, `${d.id}${sfx}.llm.json`);
      try {
        let search = readJson(ef);
        if (!search || has('--refresh')) {
          const q = PASS2 ? `công thức ${d.name} nguyên liệu gram và cách nấu từng bước`
            : d.category === 'drink' ? `cách làm ${d.name} công thức nguyên liệu tỉ lệ` : `cách làm ${d.name} nguyên liệu định lượng các bước`;
          const r = await exa(q); exaCalls++;
          search = { query: q, at: new Date().toISOString(), results: (r.results || []).map(x => ({ url: x.url, title: x.title, text: x.text })) };
          writeJson(ef, search);
        }
        if (!readJson(lf) || has('--refresh') || has('--restructure')) {
          const out = await structure(d, search.results); llmCalls++;
          writeJson(lf, { at: new Date().toISOString(), model: MODEL, ...out });
        }
        process.stdout.write('.');
      } catch (e) {
        console.error(`\n${d.id} ${d.name}: ${e.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  console.log(`\nfetch done: ${list.length} dishes, ${exaCalls} Exa searches, ${llmCalls} LLM calls (rest from cache)`);
}

// ── validation helpers ──────────────────────────────────────────────────────
const STOP = new Set(['va', 'hoac', 'cho', 'cua', 'mot', 'it', 'cac', 'nhung', 'de', 'voi', 'trong', 'khoang', 'tuoi', 'loai', 'ngon']);
const tokens = (s) => plain(s).split(' ').filter(t => t.length > 1 && !STOP.has(t));
const VULGAR = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
/** Does the amount n appear in the source fragment (decimals, 1/2, ½, 1½, ranges 4-6)? */
export const numberIn = (n, text) => {
  if (n == null) return true;
  let raw = String(text).toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
  raw = raw.replace(/(\d*)\s*([½¼¾⅓⅔⅛])/g, (_, w, f) => ` ${(Number(w || 0) + VULGAR[f]).toFixed(4)} `);
  const nums = (raw.match(/\d+(?:\.\d+)?(?:\s*\/\s*\d+)?/g) || [])
    .map(x => (x.includes('/') ? Number(x.split('/')[0]) / Number(x.split('/')[1]) : Number(x)));
  const N = Number(n);
  if (nums.some(x => Math.abs(x - N) < 1e-3)) return true;
  if (N === 0.5 && /nửa|rưỡi/.test(raw)) return true;
  for (const m of raw.matchAll(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/g)) if (N >= Number(m[1]) && N <= Number(m[2])) return true;
  return false;
};
function overlap(a, src) { const t = tokens(a); if (!t.length) return 0; return t.filter(x => src.has(x)).length / t.length; }

// Ingredient group label: map the source's heading to a short kitchen label.
const GROUP_RULES = [[/cham/, 'Nước chấm'], [/nuoc dung|nuoc leo|nau nuoc|ham xuong|nuoc soup|nuoc sup/, 'Nước dùng'], [/uop|sot uop|tam uop/, 'Ướp'],
  [/an kem|rau song|rau thom|trang tri|dua gop|do chua/, 'Ăn kèm'], [/gia vi|nem/, 'Gia vị'], [/so che/, 'Sơ chế'], [/vo banh|bot banh|lam vo|phan vo|lop vo/, 'Vỏ bánh'],
  [/nhan/, 'Nhân'], [/sot|nuoc sot|xot/, 'Nước sốt'], [/chinh|nguyen lieu$/, 'Nguyên liệu chính']];
function groupLabel(g) {
  const p = plain(g);
  if (!p) return 'Nguyên liệu chính';
  for (const [re, label] of GROUP_RULES) if (re.test(p)) return label;
  const t = String(g).replace(/^(đối với |phần |nguyên liệu (làm |cho )?|làm )+/i, '').trim();
  const short = t.length > 28 ? t.slice(0, 28).replace(/\s+\S*$/, '') : t;
  return short ? short.charAt(0).toUpperCase() + short.slice(1) : 'Nguyên liệu chính';
}

export function validate(d, search, llm) {
  let j;
  try { j = JSON.parse(llm.content); } catch { return { ok: false, reason: 'LLM trả JSON lỗi' }; }
  if (!j.usable) return { ok: false, reason: 'Không có nguồn dùng được: ' + (j.reason || '') };
  const src = search.results[j.source_index];
  if (!src) return { ok: false, reason: 'source_index không hợp lệ' };
  const text = String(src.text || '');
  const plainText = plain(text);
  const srcTokens = new Set(plainText.split(' '));
  const ings = Array.isArray(j.ingredients) ? j.ingredients : [];
  const steps = Array.isArray(j.steps) ? j.steps : [];
  if (ings.length < 2 || steps.length < 2) return { ok: false, reason: `Quá ít dữ liệu (${ings.length} nguyên liệu, ${steps.length} bước)` };
  // Name must be the dish (or close): at least half of the dish-name tokens appear in the source.
  const nameHit = overlap(d.name.replace(/Hà Nội|Sài Gòn|Huế|Hội An|Đà Nẵng|miền Tây|Nam Bộ/g, ''), srcTokens);
  if (nameHit < 0.5) return { ok: false, reason: `Nguồn không nói về món này (khớp tên ${Math.round(nameHit * 100)}%)` };
  // English sources: the LLM translates names, so only the source fragment is compared.
  const english = (text.match(/\b(the|and|cup|tbsp|tsp|minutes|with)\b/gi) || []).length > 15;
  const checked = ings.map(i => {
    const st = String(i.source_text || i.name || '');
    const inSrc = overlap(st, srcTokens) >= 0.7 && (english || overlap(i.name, srcTokens) >= 0.5);
    // An amount the source fragment does not state is NOT kept: the line becomes "vừa đủ".
    const numOk = i.amount == null || numberIn(i.amount, st);
    return { i: numOk ? i : { ...i, amount: null, unit: 'vừa đủ', amount_removed: true }, ok: inSrc, numOk };
  });
  const ingOk = checked.filter(c => c.ok).length / checked.length;
  if (ingOk < 0.8) return { ok: false, reason: `Nguyên liệu không khớp nguồn (${Math.round(ingOk * 100)}% khớp)` };
  const kept = checked.filter(c => c.ok).map(c => c.i);
  const withAmount = kept.filter(i => i.amount != null && Number(i.amount) > 0).length / kept.length;
  if (withAmount < 0.5) return { ok: false, reason: `Nguồn thiếu định lượng (${Math.round(withAmount * 100)}% có số lượng)` };
  const stepOk = steps.filter(s => overlap(s.instruction, srcTokens) >= 0.5).length / steps.length;
  if (stepOk < 0.7) return { ok: false, reason: `Các bước không khớp nguồn (${Math.round(stepOk * 100)}%)` };
  // Vegetarian / vegan dishes: reject a non-vegetarian source recipe.
  if (d.diet_flags.length) {
    const bad = ings.filter(i => { const c = dietConflict(i.name); return c === 'meat' || (c === 'egg_dairy' && d.diet_flags.includes('vegan')); });
    if (bad.length) return { ok: false, reason: `Công thức nguồn không chay: ${bad.map(b => b.name).join(', ')}` };
  }
  const servingsInSrc = j.servings_text && plainText.includes(plain(j.servings_text)) && Number.isInteger(j.base_servings) && j.base_servings >= 1 && j.base_servings <= 20;
  // Drop the few ingredient lines that failed the check (kept in the reviewable JSON).
  const keep = kept;
  return { ok: true, j, src, keep, dropped: checked.filter(c => !c.ok).map(c => c.i.name), unstated: checked.filter(c => c.ok && !c.numOk).map(c => c.i.name), servingsInSrc, ingOk, stepOk };
}

export function cleanIngredient(i) {
  const n = normaliseUnit(i.unit, i.amount);
  const name = String(i.name || '').trim().replace(/\s+/g, ' ');
  const g = String(i.group || '').trim();
  return {
    name: name.charAt(0).toUpperCase() + name.slice(1),
    amount: n.amount, unit: n.unit,
    is_allergen: allergensForIngredient(name).length > 0,
    allergens: allergensForIngredient(name),
    group: groupLabel(g)
  };
}

export function cleanStep(s, idx) {
  const type = ['prep', 'cook', 'wait', 'passive'].includes(s.type) ? s.type : 'cook';
  const dur = Number(s.duration_min);
  return {
    step: idx + 1,
    title: String(s.title || '').trim().slice(0, 80) || `Bước ${idx + 1}`,
    instruction: String(s.instruction || '').trim(),
    text: String(s.instruction || '').trim(),
    duration_min: Number.isFinite(dur) && dur > 0 ? Math.min(Math.max(1, Math.round(dur)), 24 * 60) : null,
    duration_is_estimate: s.duration_in_source !== true,
    type,
    parallel_ok: type === 'wait' || type === 'passive' ? true : Boolean(s.parallel_ok)
  };
}

function csvCell(v) { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }

function build() {
  const prices = readJson(path.join(ROOT, 'docs/data/market-prices.json'));
  const out = [], allergenChanges = [];
  // The change log is cumulative: a re-run (after the flags were already patched in) keeps
  // the earlier additions in the report instead of reporting "nothing added".
  const changesPath = path.join(ROOT, 'docs/data/demo-recipes-allergen-changes.csv');
  const previous = new Map(fs.existsSync(changesPath) ? fs.readFileSync(changesPath, 'utf8').trim().split('\n').slice(1).filter(Boolean)
    .map(splitCsvLine).map(c => [c[0], { added: c[2] ? c[2].split(';') : [], because: c[3] ? c[3].split('; ') : [] }]) : []);
  let tokensIn = 0, tokensOut = 0;
  const rows = DEMO_CATALOG_ROWS.filter(r => r.category === 'dish' || fs.existsSync(path.join(CACHE, `${r.id}.llm.json`)));
  for (const d of rows) {
    let search = readJson(path.join(CACHE, `${d.id}.exa.json`));
    let llm = readJson(path.join(CACHE, `${d.id}.llm.json`));
    for (const x of [llm, readJson(path.join(CACHE, `${d.id}.p2.llm.json`))]) if (x?.usage) { tokensIn += x.usage.prompt_tokens || 0; tokensOut += x.usage.completion_tokens || 0; }
    if (!search || !llm) { out.push({ dish_id: d.id, name: d.name, category: d.category, status: 'missing', reason: 'Chưa nghiên cứu' }); continue; }
    let v = validate(d, search, llm);
    const s2 = readJson(path.join(CACHE, `${d.id}.p2.exa.json`)), l2 = readJson(path.join(CACHE, `${d.id}.p2.llm.json`));
    if (!v.ok && s2 && l2) {
      const v2 = validate(d, s2, l2);
      if (v2.ok) { v = v2; search = s2; llm = l2; }
      else v = { ...v2, reason: `${v.reason} · lần 2: ${v2.reason}` };
    }
    if (!v.ok) {
      out.push({ dish_id: d.id, name: d.name, category: d.category, status: 'skipped', reason: v.reason, pass2: Boolean(s2 && l2),
        candidate_urls: [...search.results.map(r => r.url), ...(s2?.results || []).map(r => r.url)] });
      continue;
    }
    const ingredients = v.keep.map(cleanIngredient).filter(i => i.name);
    const steps = v.j.steps.map(cleanStep).filter(s => s.instruction);
    // prep_time = hands-on preparation; cook_time = on the stove/oven (cook + passive);
    // wait_time = marinating/soaking/cooling. Total time with parallel steps: the API.
    const sum = (types) => steps.filter(s => types.includes(s.type)).reduce((a, s) => a + (s.duration_min || 0), 0);
    const prep = sum(['prep']), cook = sum(['cook', 'passive']), wait = sum(['wait']);
    const base = v.servingsInSrc ? v.j.base_servings : 2;
    const cost = prices ? estimateCost(ingredients, prices) : null;
    // Allergens from EVERY ingredient the LLM read in the source, including lines the
    // amount check dropped (conservative: a dropped line can still be in the dish).
    const implied = [...new Set(v.j.ingredients.flatMap(i => allergensForIngredient(i?.name)))];
    const prev = previous.get(d.id);
    const fresh = implied.filter(t => !d.allergen_tags.includes(t));
    const added = orderTags([...new Set([...(prev?.added || []), ...fresh])]);
    if (added.length) allergenChanges.push({ dish_id: d.id, name: d.name, added, fresh,
      because: [...new Set([...(prev?.because || []), ...v.j.ingredients.filter(i => allergensForIngredient(i?.name).some(t => fresh.includes(t))).map(i => i.name)])] });
    out.push({
      dish_id: d.id, name: d.name, category: d.category, status: 'ok', is_demo: true,
      base_servings: base, base_servings_is_estimate: !v.servingsInSrc, servings_text: v.servingsInSrc ? v.j.servings_text : null,
      prep_time: prep, cook_time: cook, wait_time: wait,
      difficulty: ['Dễ', 'Trung bình', 'Khó'].includes(v.j.difficulty) ? v.j.difficulty : null,
      ingredients: ingredients.map(({ allergens, ...i }) => i),
      steps,
      market_cost_base: cost?.total ?? null, market_cost_is_estimate: true, market_cost_coverage: cost?.coverage ?? 0,
      market_cost_basis: cost ? 'Ước tính từ bảng giá chợ tham khảo docs/data/market-prices.json' : null,
      source_urls: [v.src.url], source_title: v.src.title || null,
      allergens_from_recipe: implied, allergen_flags_added: added,
      validation: { ingredient_match: Math.round(v.ingOk * 100) / 100, step_match: Math.round(v.stepOk * 100) / 100, dropped_ingredients: v.dropped, amounts_not_in_source: v.unstated },
      researched: { model: llm.model, exa_query: search.query, at: llm.at }
    });
  }
  // A cost estimate needs the main ingredients priced; otherwise leave it unknown.
  for (const r of out) if (r.status === 'ok' && (r.market_cost_coverage < 0.7 || !r.market_cost_base)) {
    r.market_cost_base = null; r.market_cost_basis = 'Chưa đủ giá nguyên liệu để ước tính';
  }
  writeJson(path.join(ROOT, 'docs/data/demo-recipes.json'), { generated_at: new Date().toISOString(), model: MODEL,
    note: 'DEMO. Công thức lấy từ nguồn (source_urls), LLM chỉ cấu trúc lại. market_cost_base là ƯỚC TÍNH. duration_is_estimate=true: thời gian bước do LLM ước lượng vì nguồn không ghi.',
    llm_tokens: { prompt: tokensIn, completion: tokensOut }, recipes: out });
  const head = ['dish_id', 'name', 'category', 'status', 'reason', 'base_servings', 'base_servings_is_estimate', 'prep_time', 'cook_time', 'difficulty', 'ingredients', 'steps',
    'market_cost_base', 'market_cost_is_estimate', 'market_cost_coverage', 'allergen_flags_added', 'source_url', 'is_demo'];
  const csv = [head.join(',')].concat(out.map(r => [r.dish_id, r.name, r.category, r.status, r.reason || '', r.base_servings ?? '', r.base_servings_is_estimate ?? '',
    r.prep_time ?? '', r.cook_time ?? '', r.difficulty ?? '',
    (r.ingredients || []).map(i => `${i.name} ${i.amount ?? ''} ${i.unit}`.replace(/\s+/g, ' ').trim()).join('; '),
    (r.steps || []).length, r.market_cost_base ?? '', r.status === 'ok', r.market_cost_coverage ?? '', (r.allergen_flags_added || []).join(';'),
    (r.source_urls || [])[0] || '', 'true'].map(csvCell).join(','))).join('\n') + '\n';
  fs.writeFileSync(path.join(ROOT, 'docs/data/demo-recipes.csv'), csv);
  fs.writeFileSync(path.join(ROOT, 'docs/data/demo-recipes-allergen-changes.csv'),
    ['dish_id,name,added_flags,because_ingredients'].concat(allergenChanges.map(c => [c.dish_id, c.name, c.added.join(';'), c.because.join('; ')].map(csvCell).join(','))).join('\n') + '\n');
  // App copy: only the accepted recipes, only the fields the app uses.
  const app = Object.fromEntries(out.filter(r => r.status === 'ok').map(r => [r.dish_id, {
    base_servings: r.base_servings, base_servings_is_estimate: r.base_servings_is_estimate, prep_time: r.prep_time, cook_time: r.cook_time, wait_time: r.wait_time,
    difficulty: r.difficulty, ingredients: r.ingredients, steps: r.steps.map(({ text, ...st }) => st), market_cost_base: r.market_cost_base,
    market_cost_is_estimate: true, source_urls: r.source_urls, source_title: r.source_title
  }]));
  fs.writeFileSync(path.join(ROOT, 'src/data/demoRecipesData.js'),
    `// =============================================================================\n` +
    `// DEMO RECIPES — GENERATED by scripts/research-recipes.mjs build (do not edit by hand).\n` +
    `// Reviewable copy: docs/data/demo-recipes.json / .csv. Each recipe was taken from the page in\n` +
    `// source_urls (Exa search) and only structured by an LLM; the build rejects recipes whose\n` +
    `// ingredients/steps do not match that page. market_cost_base is an ESTIMATE from\n` +
    `// docs/data/market-prices.json; duration_is_estimate marks step times the source did not give.\n` +
    `// DEMO ONLY (is_demo): removed with the demo catalogue (docs/DEMO_CATALOG.md).\n` +
    `// =============================================================================\n` +
    `export const DEMO_RECIPES = ${JSON.stringify(app, null, 0).replace(/\},"DISH/g, '},\n"DISH')};\n`);
  patchAllergens(allergenChanges.filter(c => c.fresh.length).map(c => ({ dish_id: c.dish_id, added: c.fresh })));
  const ok = out.filter(r => r.status === 'ok');
  console.log(`build: ${ok.length} recipes ok (${ok.filter(r => r.category === 'dish').length} dishes, ${ok.filter(r => r.category === 'drink').length} drinks), ` +
    `${out.filter(r => r.status !== 'ok').length} skipped; allergen additions on ${allergenChanges.length} dishes; ` +
    `cost estimated for ${ok.filter(r => r.market_cost_base).length}; LLM tokens ${tokensIn}+${tokensOut}`);
}

/** ADD-only allergen patch of the demo catalogue CSV + generated data module. */
function patchAllergens(changes) {
  if (!changes.length) return;
  const byId = new Map(changes.map(c => [c.id || c.dish_id, c.added]));
  const csvPath = path.join(ROOT, 'docs/data/demo-catalog-dishes-drinks.csv');
  const lines = fs.readFileSync(csvPath, 'utf8').split('\n');
  const head = lines[0].split(',');
  const col = head.indexOf('allergen_flags');
  for (let i = 1; i < lines.length; i++) {
    const id = lines[i].split(',')[0];
    if (!byId.has(id)) continue;
    const cells = splitCsvLine(lines[i]);
    const cur = cells[col] ? cells[col].split(';') : [];
    cells[col] = orderTags([...new Set([...cur, ...byId.get(id)])]).join(';');
    lines[i] = cells.map(csvCell).join(',');
  }
  fs.writeFileSync(csvPath, lines.join('\n'));
  const jsPath = path.join(ROOT, 'src/data/demoCatalogData.js');
  const js = fs.readFileSync(jsPath, 'utf8').split('\n').map(line => {
    const m = line.match(/^  \{"id": "([^"]+)"/);
    if (!m || !byId.has(m[1])) return line;
    return line.replace(/"allergen_tags": \[([^\]]*)\]/, (_, inner) => {
      const cur = inner ? JSON.parse(`[${inner}]`) : [];
      return `"allergen_tags": ${JSON.stringify(orderTags([...new Set([...cur, ...byId.get(m[1])])])).replace(/","/g, '", "')}`;
    });
  });
  fs.writeFileSync(jsPath, js.join('\n'));
}
const TAG_ORDER = ['shrimp', 'shrimp_paste', 'shellfish', 'fish', 'peanut', 'soy', 'gluten', 'dairy', 'egg'];
export const orderTags = (tags) => [...tags].sort((a, b) => TAG_ORDER.indexOf(a) - TAG_ORDER.indexOf(b));
function splitCsvLine(line) {
  const out = []; let cell = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { out.push(cell); cell = ''; } else cell += c;
  }
  out.push(cell);
  return out;
}

if (!isMain) { /* imported (scripts/add-demo-dishes.mjs): helpers only */ }
else if (cmd === 'fetch') await fetchAll();
else if (cmd === 'build') build();
else console.log('usage: node scripts/research-recipes.mjs fetch|build [--ids A,B] [--drinks] [--refresh] [--restructure]');
export { KITCHEN_UNITS };
