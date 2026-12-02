#!/usr/bin/env node
// =============================================================================
// ALLERGEN AUDIT (allergen-fix, 12/2026) — every catalogue dish/drink: declared allergen_tags vs
// what its recipe says (src/services/allergenLexicon.js, the same vocabulary as hard_allergies:
// shrimp, shellfish, shrimp_paste, fish, egg, soy, peanut, gluten, dairy).
//   node scripts/audit-allergens.mjs          → report; exit 1 when a dish is missing a tag
//   node scripts/audit-allergens.mjs --json   → machine-readable
// Sources: original seed DISH-101..112 (src/data/seed.js), demo DISH-D001..D116 + drinks DISH-DR*
// (src/data/demoCatalog.js: recipe ingredients + the catalogue's main-ingredient names).
// MISSING  = a tag implied by an ingredient name or the dish name that the dish does not declare
//            (the runtime guard effectiveAllergens() would add it too). Must be empty.
// REVIEW   = a tag only implied by the description or a step's text. Step/description text has
//            false hits ("xoắn ốc", "máy đánh trứng", "ngâm sữa tươi hoặc nước muối"), so each one
//            must be listed in REVIEWED below with the decision taken; a new unreviewed hit fails.
// INFO     = sesame (mè/vừng): not in the allergen vocabulary, listed only.
// =============================================================================
import { createInitialStore } from '../src/data/seed.js';
import { demoCatalogDishes } from '../src/data/demoCatalog.js';
import { DEMO_CATALOG_ROWS } from '../src/data/demoCatalogData.js';
import { allergensForIngredient } from '../src/services/allergenLexicon.js';

/** Reviewed description/step-only hits: `${id}:${tag}` → decision (why the tag is NOT added). */
export const REVIEWED = {
  'DISH-D017:fish': 'bước ghi "không ướp nước mắm" (câu phủ định)',
  'DISH-D023:shrimp_paste': 'nguyên liệu ghi "Ruốc thịt" (ruốc Bắc = chà bông thịt), không phải mắm ruốc',
  'DISH-D023:shrimp': 'như trên — "ruốc" là ruốc thịt',
  'DISH-D023:shellfish': 'như trên — "ruốc" là ruốc thịt',
  'DISH-D023:dairy': 'bước ghi "mịn như sữa" (so sánh)',
  'DISH-D036:dairy': 'bước: ngâm gan "sữa tươi hoặc nước muối" — có cách thay, cần chủ dự án quyết',
  'DISH-D054:dairy': 'bước: ngâm gan "nước muối loãng hoặc sữa tươi" — có cách thay, cần chủ dự án quyết',
  'DISH-D055:dairy': 'bước: ngâm gan "sữa tươi hoặc nước muối" — có cách thay, cần chủ dự án quyết',
  'DISH-D090:egg': 'bước làm "sốt mayo chay" (sữa đậu nành, không trứng)',
  'DISH-D090:dairy': 'bước: "sữa đậu nành" (không phải sữa bò)',
  'DISH-D093:dairy': 'bước: "sữa đậu nành"',
  'DISH-D102:dairy': 'bước: "sữa đậu nành", "túi lọc sữa"',
  'DISH-DR005:egg': 'bước: "máy đánh trứng" (dụng cụ)',
  'DISH-DR022:dairy': 'bước: "sữa sẽ chín" (sữa đậu nành)',
  'DISH-DR028:shrimp': 'bước: "tép" cam (tép trái cây)',
  'DISH-DR028:shellfish': 'bước: "tép" cam (tép trái cây)',
  'DISH-DR029:dairy': 'bước: "không cho đá hay sữa" (câu phủ định)',
  'DISH-DR038:shellfish': 'bước: khía sấu "hình xoắn ốc" (không phải ốc)'
};

const nameOf = i => (typeof i === 'string' ? i : i?.name);

/** Every catalogue row with the text the audit reads. */
export function catalogueForAudit() {
  const core = createInitialStore().dishes.filter(d => d.is_demo !== true).map(d => ({ ...d, source: 'src/data/seed.js', main: [] }));
  const mainById = new Map(DEMO_CATALOG_ROWS.map(r => [r.id, r.ingredients || []]));
  const demo = demoCatalogDishes().map(d => ({ ...d, source: 'src/data/demoCatalogData.js', main: mainById.get(d.id) || [] }));
  return [...core, ...demo];
}

export function auditAllergens(dishes = catalogueForAudit()) {
  const missing = [], review = [], unreviewed = [], sesame = [];
  for (const d of dishes) {
    const have = new Set(Array.isArray(d.allergen_tags) ? d.allergen_tags : []);
    const because = {};
    const add = (tag, why) => { (because[tag] ||= []).includes(why) || because[tag].push(why); };
    for (const n of [...(d.ingredients || []).map(nameOf), ...(d.main || [])].filter(Boolean)) allergensForIngredient(n).forEach(t => add(t, n));
    allergensForIngredient(d.name).forEach(t => add(t, `(tên món) ${d.name}`));
    const miss = Object.keys(because).filter(t => !have.has(t)).sort();
    if (miss.length) missing.push({ id: d.id, name: d.name, category: d.category || 'dish', source: d.source, declared: [...have], missing: miss,
      because: Object.fromEntries(miss.map(t => [t, because[t]])) });
    const texts = [['mô tả', d.description || ''], ...(d.steps || []).map((s, i) => [`bước ${s.step ?? i + 1}`, s.text || s.instruction || ''])];
    for (const [where, text] of texts) for (const t of allergensForIngredient(text)) {
      if (have.has(t) || because[t] || review.some(r => r.id === d.id && r.tag === t)) continue;
      const row = { id: d.id, name: d.name, tag: t, where, text: String(text).slice(0, 160), decision: REVIEWED[`${d.id}:${t}`] || null };
      review.push(row);
      if (!row.decision) unreviewed.push(row);
    }
    if (/(^|[^\p{L}])(mè|vừng)([^\p{L}]|$)/u.test([d.name, d.description, ...(d.ingredients || []).map(nameOf), ...(d.main || [])].join(' ; ').toLowerCase())) sesame.push({ id: d.id, name: d.name });
  }
  return { total: dishes.length, missing, review, unreviewed, sesame };
}

const isMain = import.meta.url === new URL(process.argv[1] ? `file://${process.argv[1]}` : 'file:///').href;
if (isMain) {
  const r = auditAllergens();
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(`Audit nhãn dị ứng: ${r.total} món/đồ uống.`);
    console.log(`\nTHIẾU NHÃN (${r.missing.length}):`);
    for (const m of r.missing) console.log(`- ${m.id} ${m.name} [${m.source}] có: ${m.declared.join(',') || '(trống)'} → thiếu: ${m.missing.join(',')}  ← ${JSON.stringify(m.because)}`);
    console.log(`\nXEM LẠI (chỉ thấy trong mô tả/bước, ${r.review.length}; chưa duyệt ${r.unreviewed.length}):`);
    for (const x of r.review) console.log(`- ${x.id} ${x.name} ${x.tag} (${x.where}) ${x.decision ? '✓ ' + x.decision : '✗ CHƯA DUYỆT'} — "${x.text}"`);
    console.log(`\nMè/vừng (không có mã dị ứng trong hệ thống, chỉ liệt kê, ${r.sesame.length}): ${r.sesame.map(s => s.id).join(', ') || '—'}`);
  }
  process.exit(r.missing.length || r.unreviewed.length ? 1 : 0);
}
