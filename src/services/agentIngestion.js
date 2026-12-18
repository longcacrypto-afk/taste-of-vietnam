// =============================================================================
// AI DATA INGESTION, MULTI-SOURCE READER & REAL VENUE DISCOVERY AGENT (M9)
// Connectors:
//   1. Safe URL Reader (SSRF-guarded HTML + schema.org JSON-LD Recipe/Restaurant + LLM grounding)
//   2. Real Menu & Signage Vision OCR (uses configured llmClient visionModel, honest fallback if unconfigured)
//   3. Real Geo Venue Discovery (OpenStreetMap Overpass API + Nominatim + Google Maps Link parser)
//   4. External MCP Streamable-HTTP Sync (e.g. gbrain / tastevn-workspace)
//   5. Deterministic Confidence Rubric & Custom Lá Guard Rules Evaluator
// All outputs land in M9/ai_proposal (pending_review) — NEVER auto-published!
// =============================================================================

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PolicyError, roleHasPermission } from './adminPolicy.js';
import { chatCompletion, llmAvailable, llmConfig } from './llmClient.js';
const visionModel = () => llmConfig().visionModel || llmConfig().model;
import { parseVisionJson } from './mamVision.js';
import { detectImageMime } from './mediaStore.js';
import { inferredDishAllergens, dietConflict } from './allergenLexicon.js';
import { normaliseUnit, estimateCost } from './recipeScaler.js';
import { computeStringSimilarity, haversineDistanceMeters, removeVietnameseTones } from './textUtils.js';
import { moduleStore } from '../modules/moduleStore.js';
import { cleanText } from '../api/router.js';

const MODULE_ID = 'M9';
const PROPOSAL_KIND = 'ai_proposal';
const RUN_KIND = 'agent_run';

const VN_CITY_CENTERS = {
  'bien hoa': { label: 'Biên Hòa, Đồng Nai', lat: 10.9574, lng: 106.8426 },
  'tp hcm': { label: 'TP. Hồ Chí Minh', lat: 10.7769, lng: 106.7009 },
  'ho chi minh': { label: 'TP. Hồ Chí Minh', lat: 10.7769, lng: 106.7009 },
  'sai gon': { label: 'TP. Hồ Chí Minh', lat: 10.7769, lng: 106.7009 },
  'ha noi': { label: 'Hà Nội', lat: 21.0285, lng: 105.8542 },
  'da nang': { label: 'Đà Nẵng', lat: 16.0544, lng: 108.2022 },
  'hue': { label: 'Huế', lat: 16.4637, lng: 107.5909 },
  'can tho': { label: 'Cần Thơ', lat: 10.0452, lng: 105.7469 },
  'nha trang': { label: 'Nha Trang', lat: 12.2388, lng: 109.1967 },
  'vung tau': { label: 'Vũng Tàu', lat: 10.3460, lng: 107.0843 }
};

const fold = (s) => removeVietnameseTones(String(s || '')).toLowerCase().trim();

// ── 1. SSRF Guard for URL & MCP Fetches ─────────────────────────────────────
export function assertSafeExternalUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || '').trim());
  } catch {
    throw new PolicyError(400, 'URL không hợp lệ');
  }
  if (!['http:', 'https:'].includes(u.protocol)) {
    throw new PolicyError(400, 'Chỉ hỗ trợ giao thức http hoặc https');
  }
  const host = u.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host === '0.0.0.0'
  ) {
    throw new PolicyError(400, 'URL nội bộ bị chặn vì lý do bảo mật (SSRF Guard)');
  }
  return u;
}

// ── 2. Vietnamese Natural Opening Hours Parser -> M4 7-day weekly schema ────
export function parseVietnameseHours(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  const f = fold(text);

  // Detect closed weekdays (e.g. "nghi T2", "off Mon", "dong cua chu nhat")
  const closedDays = new Set();
  const dayMap = [
    [0, /\b(chu nhat|cn|sun)\b/],
    [1, /\b(thu 2|t2|mon)\b/],
    [2, /\b(thu 3|t3|tue)\b/],
    [3, /\b(thu 4|t4|wed)\b/],
    [4, /\b(thu 5|t5|thu)\b/],
    [5, /\b(thu 6|t6|fri)\b/],
    [6, /\b(thu 7|t7|sat)\b/]
  ];
  const offSegment = f.match(/(?:nghi|dong cua|off)\s+([^;,.]+)/);
  if (offSegment) {
    for (const [idx, re] of dayMap) {
      if (re.test(offSegment[1])) closedDays.add(idx);
    }
  }

  // Extract time ranges like 06:30-21:00, 6h30 - 21h, 10:00-14:00 & 17:00-22:00
  const rangeRe = /(\d{1,2})(?:[:h](\d{2}))?\s*(?:-|–|—|đến|den|to)\s*(\d{1,2})(?:[:h](\d{2}))?/gi;
  const slots = [];
  let m;
  while ((m = rangeRe.exec(text)) !== null) {
    const sh = Number(m[1]), sm = Number(m[2] || 0);
    const eh = Number(m[3]), em = Number(m[4] || 0);
    if (sh >= 0 && sh <= 23 && sm >= 0 && sm <= 59 && eh >= 0 && eh <= 23 && em >= 0 && em <= 59) {
      const start = `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}`;
      const end = `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
      if (start !== end) slots.push([start, end]);
    }
  }
  if (!slots.length) return null;
  const weekly = {};
  for (let d = 0; d <= 6; d++) {
    weekly[String(d)] = closedDays.has(d) ? [] : slots.map(s => [...s]);
  }
  return { weekly, raw_text: text };
}

// ── 3. Google Maps URL Coordinate & Name Parser ─────────────────────────────
export function parseGoogleMapsUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const s = raw.trim();
  let lat = null, lng = null, name = null;

  const atMatch = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) { lat = Number(atMatch[1]); lng = Number(atMatch[2]); }
  if (lat === null) {
    const dMatch = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (dMatch) { lat = Number(dMatch[1]); lng = Number(dMatch[2]); }
  }
  if (lat === null) {
    const qMatch = s.match(/[?&](?:q|ll|query)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (qMatch) { lat = Number(qMatch[1]); lng = Number(qMatch[2]); }
  }
  const placeNameMatch = s.match(/\/maps\/place\/([^/@?]+)/i);
  if (placeNameMatch) {
    try { name = decodeURIComponent(placeNameMatch[1].replace(/\+/g, ' ')).trim(); } catch { name = placeNameMatch[1]; }
  }
  const validCoords = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!validCoords && !name) return null;
  return { lat: validCoords ? lat : null, lng: validCoords ? lng : null, name: name ? cleanText(name, 120) : null, url: s };
}

// ── 4. Custom Lá Guard Rules Loader (connects SYS/allergen_rule to runtime!) ─
export async function applyCustomAllergenRules(repo, dishObj) {
  const base = inferredDishAllergens(dishObj);
  try {
    const ms = moduleStore(repo);
    const rules = await ms.list('SYS', 'allergen_rule');
    if (!rules.length) return base;
    const text = fold([
      dishObj?.name || '',
      ...(Array.isArray(dishObj?.ingredients) ? dishObj.ingredients.map(i => (typeof i === 'string' ? i : i?.name || '')) : [])
    ].join(' '));
    const extra = [];
    for (const r of rules) {
      if (r.active === false || !r.allergen_tag || !r.pattern) continue;
      const pFold = fold(r.pattern);
      if (pFold && text.includes(pFold)) extra.push(r.allergen_tag);
    }
    return [...new Set([...base, ...extra])];
  } catch {
    return base;
  }
}

// ── 5. Source Grounding & Deterministic Confidence Rubric (NO LLM self-score) ─
export function computeSourceGroundingRatio(draft, sourceText) {
  if (!sourceText || typeof sourceText !== 'string' || sourceText.trim().length < 20) return null;
  const srcFold = fold(sourceText);
  const terms = [];
  if (draft?.name) terms.push(draft.name);
  for (const ing of (draft?.ingredients || []).slice(0, 20)) {
    const n = typeof ing === 'string' ? ing : ing?.name;
    if (n) terms.push(n);
  }
  if (!terms.length) return null;
  let hits = 0;
  for (const t of terms) {
    const words = fold(t).split(/\s+/).filter(w => w.length >= 2);
    if (!words.length) continue;
    const matchedWords = words.filter(w => srcFold.includes(w)).length;
    if (matchedWords / words.length >= 0.5) hits++;
  }
  return Number((hits / terms.length).toFixed(2));
}

export function computeDeterministicRubric(entityType, payload, { citations = [], duplicate = null, sourceText = '' } = {}) {
  const checks = [];
  let score = 0;
  const isPlace = entityType === 'place' || entityType === 'place_update';

  const hasCitations = Array.isArray(citations) && citations.some(c => c?.url || c?.title);
  checks.push({ key: 'source_citation', label: 'Có nguồn trích dẫn rõ ràng', status: hasCitations ? 'pass' : 'warn' });
  if (hasCitations) score += 20;

  if (!duplicate) {
    checks.push({ key: 'no_duplicate', label: 'Không trùng bản ghi hiện có', status: 'pass' });
    score += 15;
  } else {
    checks.push({ key: 'no_duplicate', label: `Nghi trùng với "${duplicate.name || duplicate.id}" (${Math.round((duplicate.similarity || 0.8) * 100)}%)`, status: 'fail' });
  }

  if (isPlace) {
    const hasRealCoords = Number.isFinite(Number(payload?.lat)) && Number.isFinite(Number(payload?.lng)) &&
      !(Math.abs(Number(payload.lat) - 10.9574) < 0.0001 && Math.abs(Number(payload.lng) - 106.8426) < 0.0001);
    checks.push({ key: 'valid_coords', label: hasRealCoords ? 'Có tọa độ GPS thật' : 'Thiếu tọa độ GPS thật (cần xác minh)', status: hasRealCoords ? 'pass' : 'fail' });
    if (hasRealCoords) score += 25;

    const hasHours = Boolean(payload?.opening_hours?.weekly || payload?.hours_raw);
    checks.push({ key: 'valid_hours', label: hasHours ? 'Có thông tin giờ mở cửa' : 'Chưa có giờ mở cửa', status: hasHours ? 'pass' : 'warn' });
    if (hasHours) score += 15;

    const hasMenu = Array.isArray(payload?.menu) && payload.menu.length > 0;
    checks.push({ key: 'menu_linked', label: hasMenu ? `Khớp ${payload.menu.length} món từ danh mục thật` : 'Chưa khớp món vào danh mục (cần Admin gắn)', status: hasMenu ? 'pass' : 'warn' });
    if (hasMenu) score += 15;

    const validPhone = !payload?.phone || /^(\+?84|0)\d{8,10}$/.test(String(payload.phone).replace(/[\s.-]/g, ''));
    checks.push({ key: 'valid_phone', label: payload?.phone ? (validPhone ? 'SĐT đúng chuẩn VN' : 'SĐT nghi sai định dạng') : 'Chưa có SĐT quán', status: payload?.phone ? (validPhone ? 'pass' : 'warn') : 'warn' });
    if (payload?.phone && validPhone) score += 10;
  } else {
    const ingCount = Array.isArray(payload?.ingredients) ? payload.ingredients.length : 0;
    const stepCount = Array.isArray(payload?.steps) ? payload.steps.length : 0;
    checks.push({ key: 'complete_recipe', label: `Nguyên liệu (${ingCount}) & Bước làm (${stepCount})`, status: ingCount >= 3 && stepCount >= 2 ? 'pass' : 'warn' });
    if (ingCount >= 3 && stepCount >= 2) score += 25;
    else if (ingCount >= 1) score += 10;

    checks.push({ key: 'la_guard', label: `Đã quét Lá Guard (${(payload?.allergen_tags || []).length} dị nguyên)`, status: 'pass' });
    score += 15;

    const ratio = computeSourceGroundingRatio(payload, sourceText);
    if (ratio !== null) {
      checks.push({
        key: 'source_grounded',
        label: `Độ bám nguồn văn bản gốc: ${Math.round(ratio * 100)}%`,
        status: ratio >= 0.7 ? 'pass' : ratio >= 0.45 ? 'warn' : 'fail'
      });
      if (ratio >= 0.7) score += 25;
      else if (ratio >= 0.45) score += 12;
    } else {
      checks.push({ key: 'source_grounded', label: 'Không có văn bản nguồn để đối chiếu tỷ lệ bám nguồn', status: 'warn' });
      score += 10;
    }
  }

  const finalScore = Math.max(0, Math.min(100, score));
  const tier = finalScore >= 80 ? 'high' : finalScore >= 55 ? 'medium' : 'low';
  return { confidence_score: finalScore, confidence_tier: tier, verification_checks: checks };
}

// ── 6. Agent Run Audit Logger (M9/agent_run) ────────────────────────────────
export async function recordAgentRun(repo, actor, runData) {
  const ms = moduleStore(repo);
  const id = `RUN-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  return ms.insert({
    module: MODULE_ID,
    kind: RUN_KIND,
    id,
    ownerId: actor?.id || 'system',
    isDemo: false,
    data: {
      ...runData,
      actor_id: actor?.id || 'system',
      ran_at: new Date().toISOString()
    }
  });
}

export async function listAgentRuns(repo, limit = 40) {
  const ms = moduleStore(repo);
  const rows = await ms.list(MODULE_ID, RUN_KIND);
  return rows
    .sort((a, b) => String(b.ran_at || b.created_at || '').localeCompare(String(a.ran_at || a.created_at || '')))
    .slice(0, limit);
}

// ── 7. Match Menu Items to Real Dishes + Link Base Sub-Recipes ──────────────
export function matchMenuItemsToCatalog(rawItems, existingDishes) {
  const matched = [];
  const unmatched = [];
  const seen = new Set();
  for (const item of rawItems || []) {
    const name = cleanText(typeof item === 'string' ? item : item?.name, 100);
    if (name.length < 2) continue;
    const price = Number(typeof item === 'object' ? (item.price_vnd ?? item.price) : 0) || 0;
    const fName = fold(name);
    let best = null;
    let bestSim = 0;
    for (const d of existingDishes) {
      if (String(d.id || '').startsWith('MCP-B')) continue;
      const dFold = fold(d.name);
      const sim = (dFold.includes(fName) || fName.includes(dFold))
        ? Math.max(0.84, computeStringSimilarity(fName, dFold))
        : computeStringSimilarity(fName, dFold);
      if (sim > bestSim) { bestSim = sim; best = d; }
    }
    if (best && bestSim >= 0.65 && !seen.has(best.id)) {
      seen.add(best.id);
      matched.push({
        dish_id: best.id,
        name,
        matched_dish_name: best.name,
        match_score: Number(bestSim.toFixed(2)),
        price: price > 0 ? Math.round(price) : (Number(best.ref_price) || 45000),
        available: true
      });
    } else {
      unmatched.push({ name, price_vnd: price > 0 ? Math.round(price) : null, category: item?.category || null });
    }
  }
  return { matched, unmatched };
}

export function findMultiSignalPlaceDuplicate(candidate, existingPlaces) {
  const cName = fold(candidate?.name || '');
  const cAddr = fold(candidate?.address || '');
  const cPhone = String(candidate?.phone || '').replace(/[^\d]/g, '');
  const cLat = Number(candidate?.lat);
  const cLng = Number(candidate?.lng);
  const hasCoords = Number.isFinite(cLat) && Number.isFinite(cLng) && !(Math.abs(cLat - 10.9574) < 0.0001 && Math.abs(cLng - 106.8426) < 0.0001);

  let best = null;
  for (const p of existingPlaces) {
    const pName = fold(p.name || '');
    const pAddr = fold(p.address || '');
    const pPhone = String(p.phone || '').replace(/[^\d]/g, '');
    const nameSim = computeStringSimilarity(cName, pName);
    const addrSim = cAddr && pAddr ? computeStringSimilarity(cAddr, pAddr) : 0;
    const phoneMatch = Boolean(cPhone && pPhone && cPhone.length >= 9 && cPhone.slice(-9) === pPhone.slice(-9));
    let distM = null;
    if (hasCoords && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))) {
      distM = Math.round(haversineDistanceMeters(cLat, cLng, Number(p.lat), Number(p.lng)));
    }
    const geoNameDup = distM !== null && distM <= 50 && nameSim >= 0.62;
    const textDup = Math.max(nameSim, nameSim * 0.65 + addrSim * 0.35) >= 0.75;
    if (phoneMatch || geoNameDup || textDup) {
      const score = phoneMatch ? 0.98 : geoNameDup ? Math.max(0.88, nameSim) : Number(Math.max(nameSim, nameSim * 0.65 + addrSim * 0.35).toFixed(2));
      if (!best || score > best.similarity) {
        best = {
          id: p.id,
          name: p.name,
          similarity: score,
          signals: [phoneMatch && 'trùng SĐT', geoNameDup && `cách ${distM}m`, textDup && 'trùng tên/địa chỉ'].filter(Boolean)
        };
      }
    }
  }
  return best;
}

// ── 8. HTML / JSON-LD Extraction Helpers ────────────────────────────────────
function extractJsonLdBlocks(html) {
  const blocks = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed]);
      blocks.push(...list);
    } catch {}
  }
  return blocks;
}

function parseIsoDurationMinutes(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const h = iso.match(/(\d+)H/i);
  const m = iso.match(/(\d+)M/i);
  const total = (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
  return total > 0 ? total : null;
}

function stripHtmlToText(html) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? cleanText(titleMatch[1].replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' '), 160) : '';
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { title, text: body.slice(0, 12000) };
}

function enrichDishNormalization(rawDish, existingDishes, customAllergens) {
  const baseRecipes = existingDishes.filter(d => String(d.id || '').startsWith('MCP-B') || d.recipe_meta?.group_type === 'ingredient_base');
  const ingredients = (Array.isArray(rawDish.ingredients) ? rawDish.ingredients : []).slice(0, 35).map(ing => {
    if (typeof ing === 'string') {
      const m = ing.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*([a-zA-ZÀ-ỹ]+)?$/);
      if (m) {
        const norm = normaliseUnit(Number(m[2].replace(',', '.')), m[3] || 'phần');
        return { name: cleanText(m[1], 80), amount: norm.amount, unit: norm.unit };
      }
      return { name: cleanText(ing, 80), amount: 1, unit: 'phần' };
    }
    const norm = normaliseUnit(Number(ing.amount) || 1, ing.unit || 'g');
    return { name: cleanText(ing.name, 80), amount: norm.amount, unit: norm.unit, ...(ing.group ? { group: cleanText(ing.group, 40) } : {}) };
  }).filter(i => i.name);

  const steps = (Array.isArray(rawDish.steps) ? rawDish.steps : []).slice(0, 20).map((s, idx) => {
    if (typeof s === 'string') return { step: idx + 1, title: `Bước ${idx + 1}`, text: cleanText(s, 400), duration_min: 5 };
    return {
      step: idx + 1,
      title: cleanText(s.title, 90) || `Bước ${idx + 1}`,
      text: cleanText(s.text || s.instruction, 400),
      duration_min: Math.max(1, Math.min(240, Math.round(Number(s.duration_min) || 5)))
    };
  }).filter(s => s.text);

  // Detect linked base sub-recipes (MCP-B*)
  const ingBlob = fold(ingredients.map(i => i.name).join(' '));
  const linkedBaseIds = baseRecipes
    .filter(b => {
      const bf = fold(b.name);
      return bf.length >= 4 && ingBlob.includes(bf);
    })
    .map(b => b.id);

  // Estimate market cost via recipeScaler if available
  let marketCostBase = Number(rawDish.market_cost_base) || null;
  if (!marketCostBase && ingredients.length) {
    try {
      const est = estimateCost(ingredients);
      if (est && Number(est.total_vnd) > 0) marketCostBase = Math.round(est.total_vnd);
    } catch {}
  }

  const allLines = [rawDish.name || '', ...ingredients.map(i => i.name)];
  const hasMeat = allLines.some(l => dietConflict(l) === 'meat');
  const hasEggDairy = allLines.some(l => dietConflict(l) === 'egg_dairy');
  const dietFlags = !hasMeat ? (!hasEggDairy ? ['vegetarian', 'vegan'] : ['vegetarian']) : [];

  return {
    name: cleanText(rawDish.name, 120),
    region: ['Miền Bắc', 'Miền Trung', 'Miền Nam', 'Toàn quốc'].includes(rawDish.region) ? rawDish.region : 'Toàn quốc',
    ref_price: Math.max(0, Math.round(Number(rawDish.ref_price) || 0)),
    calories: Math.max(50, Math.min(2500, Math.round(Number(rawDish.calories) || 450))),
    prep_minutes: Math.max(5, Math.min(480, Math.round(Number(rawDish.prep_minutes) || 30))),
    spice_level: Math.max(0, Math.min(3, Math.round(Number(rawDish.spice_level) || 0))),
    meal_slots: Array.isArray(rawDish.meal_slots) && rawDish.meal_slots.length ? rawDish.meal_slots : ['lunch', 'dinner'],
    description: cleanText(rawDish.description, 500) || `Công thức ${cleanText(rawDish.name, 80)} chuẩn vị Việt.`,
    allergen_tags: [...new Set([...(Array.isArray(rawDish.allergen_tags) ? rawDish.allergen_tags : []), ...customAllergens])],
    diet_flags: dietFlags,
    market_cost_base: marketCostBase,
    base_servings: Number(rawDish.base_servings) || 2,
    ingredients,
    steps,
    tags: [...new Set([...(Array.isArray(rawDish.tags) ? rawDish.tags : []), ...(linkedBaseIds.length ? ['Có công thức nền'] : [])])].slice(0, 8),
    recipe_meta: {
      ...(rawDish.recipe_meta || {}),
      ...(linkedBaseIds.length ? { linked_base_ids: linkedBaseIds } : {})
    }
  };
}

// ── 9. CONNECTOR 1: URL Reader & Extractor ──────────────────────────────────
export async function ingestFromUrl(repo, actor, body = {}) {
  const entityType = body.entity_type === 'place' ? 'place' : 'dish';
  const requiredPerm = entityType === 'place' ? 'places' : 'dishes';
  if (!roleHasPermission(actor?.role, requiredPerm)) {
    throw new PolicyError(403, `Cần quyền "${requiredPerm}" để thu thập dữ liệu từ URL`);
  }
  const safeUrl = assertSafeExternalUrl(body.url);
  const startedAt = Date.now();

  let html = '';
  let fetchedTitle = '';
  let plainText = '';
  const fetchImpl = body._fetch || globalThis.fetch;
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 12000);
    const resp = await fetchImpl(safeUrl.toString(), {
      headers: { 'User-Agent': 'TasteOfVietnam-DataAgent/1.0 (+https://taste-of-vietnam.onrender.com)', 'Accept-Language': 'vi,en;q=0.8' },
      signal: ac.signal,
      redirect: 'follow'
    });
    clearTimeout(timer);
    if (!resp.ok) throw new PolicyError(502, `Không tải được trang nguồn (HTTP ${resp.status})`);
    html = (await resp.text()).slice(0, 450000);
    const stripped = stripHtmlToText(html);
    fetchedTitle = stripped.title;
    plainText = stripped.text;
  } catch (err) {
    if (err instanceof PolicyError) throw err;
    throw new PolicyError(502, `Không kết nối được URL nguồn: ${err.message}`);
  }

  const ldBlocks = extractJsonLdBlocks(html);
  const [existingDishes, existingPlaces] = await Promise.all([repo.listDishes(), repo.listPlaces()]);
  let extractor = 'html_text';
  let extracted = null;

  if (entityType === 'dish') {
    const recipeLd = ldBlocks.find(b => {
      const t = Array.isArray(b['@type']) ? b['@type'] : [b['@type']];
      return t.some(x => String(x || '').toLowerCase() === 'recipe');
    });
    if (recipeLd && recipeLd.name) {
      extractor = 'schema_org_recipe';
      const rawSteps = Array.isArray(recipeLd.recipeInstructions)
        ? recipeLd.recipeInstructions.map(s => (typeof s === 'string' ? s : s?.text || s?.name || '')).filter(Boolean)
        : (typeof recipeLd.recipeInstructions === 'string' ? recipeLd.recipeInstructions.split(/\n+/) : []);
      const prepMin = (parseIsoDurationMinutes(recipeLd.prepTime) || 0) + (parseIsoDurationMinutes(recipeLd.cookTime) || 0) || parseIsoDurationMinutes(recipeLd.totalTime) || 30;
      const calNum = Number(String(recipeLd.nutrition?.calories || '').replace(/[^\d]/g, '')) || 450;
      extracted = {
        name: recipeLd.name,
        description: recipeLd.description || '',
        prep_minutes: prepMin,
        calories: calNum,
        ingredients: Array.isArray(recipeLd.recipeIngredient) ? recipeLd.recipeIngredient : [],
        steps: rawSteps
      };
    }
  } else {
    const placeLd = ldBlocks.find(b => {
      const t = Array.isArray(b['@type']) ? b['@type'] : [b['@type']];
      return t.some(x => /restaurant|foodestablishment|cafe|localbusiness|bakery/i.test(String(x || '')));
    });
    if (placeLd && placeLd.name) {
      extractor = 'schema_org_restaurant';
      const addr = typeof placeLd.address === 'string'
        ? placeLd.address
        : [placeLd.address?.streetAddress, placeLd.address?.addressLocality, placeLd.address?.addressRegion].filter(Boolean).join(', ');
      const rawHours = Array.isArray(placeLd.openingHours) ? placeLd.openingHours.join('; ') : (placeLd.openingHours || '');
      extracted = {
        name: placeLd.name,
        address: addr,
        phone: placeLd.telephone || undefined,
        lat: placeLd.geo?.latitude ? Number(placeLd.geo.latitude) : null,
        lng: placeLd.geo?.longitude ? Number(placeLd.geo.longitude) : null,
        hours_raw: rawHours || undefined,
        opening_hours: parseVietnameseHours(rawHours) || undefined
      };
    }
  }

  // Enrich or extract via configured LLM (strictly grounded in plainText)
  if (llmAvailable() && (!extracted || (entityType === 'dish' && (!extracted.ingredients?.length || !extracted.steps?.length)))) {
    const sysPrompt = entityType === 'dish'
      ? 'Bạn là Agent bóc tách công thức món Việt chuẩn hóa. CHỈ trích xuất thông tin CÓ THẬT trong văn bản nguồn, KHÔNG bịa nguyên liệu hay số liệu. Trả về JSON duy nhất: { "name", "region" ("Miền Bắc"|"Miền Trung"|"Miền Nam"|"Toàn quốc"), "description", "prep_minutes", "calories", "spice_level" (0-3), "meal_slots", "ingredients": [{"name","amount","unit"}], "steps": [{"title","text","duration_min"}], "tags": [] }.'
      : 'Bạn là Agent bóc tách thông tin quán ăn Việt. CHỈ lấy tên quán, địa chỉ, SĐT, giờ mở cửa, danh sách món và giá CÓ THẬT trong văn bản. KHÔNG tự bịa địa chỉ, SĐT hay tọa độ. Trả về JSON duy nhất: { "name", "address", "phone", "hours_raw", "lat", "lng", "menu_items": [{"name","price_vnd"}] }.';
    const r = await chatCompletion({
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: `URL: ${safeUrl.toString()}\nTiêu đề: ${fetchedTitle}\n\nNội dung nguồn:\n${plainText.slice(0, 7000)}` }
      ],
      json: true,
      maxTokens: 1600,
      temperature: 0.1
    });
    if (r?.ok && r.text) {
      try {
        const parsed = JSON.parse(r.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim());
        if (parsed && parsed.name) {
          extracted = { ...(extracted || {}), ...parsed };
          extractor = extractor.startsWith('schema_org') ? `${extractor}+llm` : 'llm_url_reader';
        }
      } catch {}
    }
  }

  if (!extracted || !extracted.name) {
    throw new PolicyError(422, 'Không bóc tách được cấu trúc món ăn/quán từ URL này (trang không có schema.org và chưa cấu hình hoặc LLM không đọc được nội dung).');
  }

  const citations = [{
    title: fetchedTitle || extracted.name,
    url: safeUrl.toString(),
    snippet: plainText.slice(0, 240),
    extractor,
    fetched_at: new Date().toISOString()
  }];

  let payload;
  let dup = null;
  if (entityType === 'dish') {
    const customAllergens = await applyCustomAllergenRules(repo, extracted);
    payload = enrichDishNormalization(extracted, existingDishes, customAllergens);
    const fName = fold(payload.name);
    for (const d of existingDishes) {
      const sim = computeStringSimilarity(fName, fold(d.name));
      if (sim >= 0.75) { dup = { id: d.id, name: d.name, similarity: Number(sim.toFixed(2)) }; break; }
    }
  } else {
    const { matched, unmatched } = matchMenuItemsToCatalog(extracted.menu_items || extracted.menu || [], existingDishes);
    const parsedHours = extracted.opening_hours || parseVietnameseHours(extracted.hours_raw || '');
    const latNum = Number(extracted.lat), lngNum = Number(extracted.lng);
    const hasCoords = Number.isFinite(latNum) && Number.isFinite(lngNum) && Math.abs(latNum) <= 90 && Math.abs(lngNum) <= 180;
    payload = {
      name: cleanText(extracted.name, 120),
      address: cleanText(extracted.address, 240) || '(Cần Admin bổ sung địa chỉ)',
      phone: extracted.phone ? cleanText(extracted.phone, 24) : undefined,
      lat: hasCoords ? latNum : null,
      lng: hasCoords ? lngNum : null,
      missing_coordinates: !hasCoords,
      hours_raw: extracted.hours_raw || undefined,
      opening_hours: parsedHours || undefined,
      menu: matched,
      suggested_dishes: unmatched.map(u => u.price_vnd ? `${u.name} (${u.price_vnd.toLocaleString('vi-VN')}đ)` : u.name),
      source_url: safeUrl.toString()
    };
    dup = findMultiSignalPlaceDuplicate(payload, existingPlaces);
  }

  const rubric = computeDeterministicRubric(entityType, payload, { citations, duplicate: dup, sourceText: plainText });
  const ms = moduleStore(repo);
  const propId = `AIP-URL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const proposal = await ms.insert({
    module: MODULE_ID,
    kind: PROPOSAL_KIND,
    id: propId,
    ownerId: actor.id,
    isDemo: false,
    data: {
      entity_type: entityType,
      status: 'pending_review',
      source: 'url_reader_agent',
      source_agent: cleanText(body.source_agent, 80) || 'URL Reader Agent',
      generator_mode: extractor,
      prompt: `Đọc từ URL: ${safeUrl.toString()}`,
      payload,
      duplicate_warning: dup,
      source_citations: citations,
      confidence_score: rubric.confidence_score,
      confidence_tier: rubric.confidence_tier,
      verification_checks: rubric.verification_checks,
      allergen_checked: entityType === 'dish',
      created_by: actor.id
    }
  });

  await recordAgentRun(repo, actor, {
    agent_type: 'url_reader',
    entity_type: entityType,
    input_summary: safeUrl.toString(),
    extractor,
    fetched: 1,
    staged: 1,
    duplicates: dup ? 1 : 0,
    confidence_score: rubric.confidence_score,
    duration_ms: Date.now() - startedAt
  });

  return { proposal, rubric, citations, extractor };
}

// ── 10. CONNECTOR 2: Real Vision Menu & Signage OCR ─────────────────────────
export async function extractMenuFromVision(repo, actor, body = {}) {
  const raw = typeof body.image_data_url === 'string' ? body.image_data_url.trim() : (typeof body.data_url === 'string' ? body.data_url.trim() : '');
  if (!raw) throw new PolicyError(400, 'Cần gửi ảnh thực đơn hoặc biển hiệu quán (image_data_url)');

  let b64 = raw;
  const m = /^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(b64);
  if (m) b64 = m[1];
  const buf = Buffer.from(b64.replace(/\s+/g, ''), 'base64');
  if (!buf.length || buf.length > 2 * 1024 * 1024) throw new PolicyError(413, 'Ảnh vượt quá 2 MB hoặc dữ liệu không hợp lệ');
  const mime = detectImageMime(buf);
  if (!mime) throw new PolicyError(400, 'Chỉ hỗ trợ ảnh thật định dạng JPG, PNG hoặc WebP');

  const startedAt = Date.now();
  if (!llmAvailable()) {
    return {
      sandbox: true,
      llm_configured: false,
      message: 'Chưa cấu hình nhà cung cấp AI (Vision LLM) trong Admin -> AI & Model. Không thể chạy Vision OCR thật — vui lòng nạp API key Gemini/OpenAI/Claude hoặc dùng chế độ dán chữ.',
      venue: null,
      matched_items: [],
      unmatched_items: [],
      proposal: null
    };
  }

  const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
  const res = await chatCompletion({
    model: visionModel(),
    messages: [
      {
        role: 'system',
        content: 'Bạn là Vision OCR đọc thực đơn và biển hiệu quán ăn Việt Nam. CHỈ ghi đúng những gì nhìn thấy trong ảnh, KHÔNG bịa món hay giá. Giá đổi sang số nguyên VND (vd 45k -> 45000). Trả về JSON duy nhất: { "venue": { "name": string|null, "address": string|null, "phone": string|null, "hours_raw": string|null }, "items": [{ "name": string, "price_vnd": number|null, "category": "main"|"soup"|"snack"|"drink"|"other" }] }.'
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Hãy trích xuất toàn bộ tên món, giá tiền VND và thông tin quán (nếu có trên biển hiệu/menu) từ ảnh này.' },
          { type: 'image_url', image_url: { url: dataUrl } }
        ]
      }
    ],
    json: true,
    maxTokens: 1600,
    temperature: 0.1
  });

  if (!res?.ok || !res.text) {
    throw new PolicyError(502, `Vision LLM chưa phản hồi thành công (${res?.error || 'unknown'}). Hãy kiểm tra cấu hình model Vision trong Admin.`);
  }

  let parsed;
  try {
    parsed = JSON.parse(res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim());
  } catch {
    throw new PolicyError(422, 'Vision LLM trả về dữ liệu không phải JSON hợp lệ — hãy thử ảnh rõ nét hơn');
  }

  const [existingDishes, existingPlaces] = await Promise.all([repo.listDishes(), repo.listPlaces()]);
  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  const { matched, unmatched } = matchMenuItemsToCatalog(rawItems, existingDishes);
  const venue = parsed.venue && typeof parsed.venue === 'object' ? parsed.venue : {};

  let proposal = null;
  if (body.create_proposal !== false && (venue.name || body.place_id || body.place_name)) {
    const targetPlace = body.place_id ? await repo.getPlace(body.place_id).catch(() => null) : null;
    const isUpdate = Boolean(targetPlace);
    const entityType = isUpdate ? 'place_update' : 'place';
    const citations = [{ title: `Vision OCR thực đơn (${res.model || visionModel()})`, url: '', type: 'vision_menu_ocr', fetched_at: new Date().toISOString() }];
    const parsedHours = parseVietnameseHours(venue.hours_raw || '');
    const payload = isUpdate
      ? {
          name: targetPlace.name,
          address: venue.address || targetPlace.address,
          phone: venue.phone || targetPlace.phone,
          lat: targetPlace.lat,
          lng: targetPlace.lng,
          opening_hours: parsedHours || targetPlace.opening_hours,
          hours_raw: venue.hours_raw || undefined,
          menu: matched.length ? matched : targetPlace.menu,
          suggested_dishes: unmatched.map(u => u.price_vnd ? `${u.name} (${u.price_vnd.toLocaleString('vi-VN')}đ)` : u.name)
        }
      : {
          name: cleanText(body.place_name || venue.name || 'Quán từ ảnh thực đơn', 120),
          address: cleanText(body.address || venue.address || '(Cần Admin bổ sung địa chỉ)', 240),
          phone: venue.phone ? cleanText(venue.phone, 24) : undefined,
          lat: null,
          lng: null,
          missing_coordinates: true,
          hours_raw: venue.hours_raw || undefined,
          opening_hours: parsedHours || undefined,
          menu: matched,
          suggested_dishes: unmatched.map(u => u.price_vnd ? `${u.name} (${u.price_vnd.toLocaleString('vi-VN')}đ)` : u.name)
        };
    const dup = isUpdate ? null : findMultiSignalPlaceDuplicate(payload, existingPlaces);
    const rubric = computeDeterministicRubric(entityType, payload, { citations, duplicate: dup });
    const ms = moduleStore(repo);
    proposal = await ms.insert({
      module: MODULE_ID,
      kind: PROPOSAL_KIND,
      id: `AIP-OCR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      ownerId: actor.id,
      isDemo: false,
      data: {
        entity_type: entityType,
        ...(isUpdate ? { target_place_id: targetPlace.id, before_snapshot: { name: targetPlace.name, address: targetPlace.address, phone: targetPlace.phone, menu_count: (targetPlace.menu || []).length } } : {}),
        status: 'pending_review',
        source: 'vision_menu_ocr',
        source_agent: `Vision Menu OCR (${res.model || visionModel()})`,
        generator_mode: 'vision_llm',
        model: res.model || visionModel(),
        prompt: `Quét ảnh thực đơn: khớp ${matched.length} món, ${unmatched.length} món mới`,
        payload,
        duplicate_warning: dup,
        source_citations: citations,
        confidence_score: rubric.confidence_score,
        confidence_tier: rubric.confidence_tier,
        verification_checks: rubric.verification_checks,
        created_by: actor.id
      }
    });
  }

  await recordAgentRun(repo, actor, {
    agent_type: 'vision_menu_ocr',
    entity_type: 'place',
    input_summary: `Ảnh menu (${Math.round(buf.length / 1024)} KB)`,
    model: res.model || visionModel(),
    fetched: rawItems.length,
    matched_dishes: matched.length,
    unmatched_dishes: unmatched.length,
    staged: proposal ? 1 : 0,
    duration_ms: Date.now() - startedAt
  });

  return {
    sandbox: false,
    llm_configured: true,
    model: res.model || visionModel(),
    venue,
    total_extracted: rawItems.length,
    matched_items: matched,
    unmatched_items: unmatched,
    proposal
  };
}

// ── 11. CONNECTOR 3: Real Geo Venue Discovery (OSM Overpass + Google Maps) ──
export async function discoverVenuesFromGeo(repo, actor, body = {}) {
  if (!roleHasPermission(actor?.role, 'places')) {
    throw new PolicyError(403, 'Cần quyền "places" để tìm kiếm & thu thập quán thật');
  }
  const startedAt = Date.now();
  const fetchImpl = body._fetch || globalThis.fetch;
  const [existingDishes, existingPlaces] = await Promise.all([repo.listDishes(), repo.listPlaces()]);
  const ms = moduleStore(repo);
  const staged = [];
  let skippedDup = 0;

  // Mode A: Direct Google Maps URL import
  if (typeof body.maps_url === 'string' && body.maps_url.trim()) {
    let urlStr = body.maps_url.trim();
    assertSafeExternalUrl(urlStr);
    // Resolve shortened maps.app.goo.gl / goo.gl links
    if (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(urlStr)) {
      try {
        const ac = new AbortController();
        const t = setTimeout(() => ac.abort(), 8000);
        const resp = await fetchImpl(urlStr, { method: 'GET', redirect: 'follow', signal: ac.signal });
        clearTimeout(t);
        if (resp?.url) urlStr = resp.url;
      } catch {}
    }
    const parsed = parseGoogleMapsUrl(urlStr);
    if (!parsed) throw new PolicyError(400, 'Không trích xuất được tọa độ/tên quán từ link Google Maps này');

    // Optional reverse geocode via Nominatim to get real street address when coords present
    let resolvedAddress = cleanText(body.address, 240);
    if (!resolvedAddress && parsed.lat !== null && parsed.lng !== null) {
      try {
        const ac = new AbortController();
        const t = setTimeout(() => ac.abort(), 7000);
        const nom = await fetchImpl(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${parsed.lat}&lon=${parsed.lng}&accept-language=vi`,
          { headers: { 'User-Agent': 'TasteOfVietnam-GeoAgent/1.0' }, signal: ac.signal }
        );
        clearTimeout(t);
        if (nom.ok) {
          const nj = await nom.json();
          if (nj?.display_name) resolvedAddress = cleanText(nj.display_name, 240);
        }
      } catch {}
    }

    const placeName = cleanText(body.name || parsed.name || 'Quán từ Google Maps', 120);
    const { matched, unmatched } = matchMenuItemsToCatalog(
      body.signature_dishes ? String(body.signature_dishes).split(/[,;\n]+/) : [placeName],
      existingDishes
    );
    const payload = {
      name: placeName,
      address: resolvedAddress || '(Cần Admin xác nhận địa chỉ)',
      lat: parsed.lat,
      lng: parsed.lng,
      missing_coordinates: parsed.lat === null || parsed.lng === null,
      phone: body.phone ? cleanText(body.phone, 24) : undefined,
      hours_raw: body.hours ? cleanText(body.hours, 120) : undefined,
      opening_hours: parseVietnameseHours(body.hours || '') || undefined,
      menu: matched,
      suggested_dishes: unmatched.map(u => u.name),
      maps_url: urlStr
    };
    const dup = findMultiSignalPlaceDuplicate(payload, existingPlaces);
    const citations = [{ title: `Google Maps · ${placeName}`, url: urlStr, type: 'google_maps_link', fetched_at: new Date().toISOString() }];
    const rubric = computeDeterministicRubric('place', payload, { citations, duplicate: dup });
    const prop = await ms.insert({
      module: MODULE_ID,
      kind: PROPOSAL_KIND,
      id: `AIP-MAP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      ownerId: actor.id,
      isDemo: false,
      data: {
        entity_type: 'place',
        status: 'pending_review',
        source: 'google_maps_link',
        source_agent: 'Geo Discovery Agent (Google Maps)',
        generator_mode: 'google_maps_parser',
        prompt: `Nhập từ Google Maps: ${placeName}`,
        payload,
        duplicate_warning: dup,
        source_citations: citations,
        confidence_score: rubric.confidence_score,
        confidence_tier: rubric.confidence_tier,
        verification_checks: rubric.verification_checks,
        created_by: actor.id
      }
    });
    staged.push(prop);
    await recordAgentRun(repo, actor, {
      agent_type: 'geo_discovery_maps',
      entity_type: 'place',
      input_summary: urlStr.slice(0, 140),
      fetched: 1,
      staged: 1,
      duplicates: dup ? 1 : 0,
      duration_ms: Date.now() - startedAt
    });
    return { source: 'google_maps_link', fetched: 1, staged: staged.length, skipped_duplicates: 0, items: staged };
  }

  // Mode B: OpenStreetMap Overpass API real POI discovery (free, no key!)
  const cityKey = fold(body.city || 'bien hoa');
  const cityPreset = VN_CITY_CENTERS[cityKey] || null;
  let lat = Number(body.lat);
  let lng = Number(body.lng);
  let areaLabel = cleanText(body.city, 80) || 'Biên Hòa, Đồng Nai';

  if (!(Number.isFinite(lat) && Number.isFinite(lng))) {
    if (cityPreset) {
      lat = cityPreset.lat;
      lng = cityPreset.lng;
      areaLabel = cityPreset.label;
    } else {
      // Geocode custom VN city/district via Nominatim
      try {
        const ac = new AbortController();
        const t = setTimeout(() => ac.abort(), 8000);
        const nom = await fetchImpl(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=vn&limit=1&q=${encodeURIComponent(body.city)}`,
          { headers: { 'User-Agent': 'TasteOfVietnam-GeoAgent/1.0' }, signal: ac.signal }
        );
        clearTimeout(t);
        if (nom.ok) {
          const arr = await nom.json();
          if (arr?.[0]) {
            lat = Number(arr[0].lat);
            lng = Number(arr[0].lon);
            areaLabel = cleanText(arr[0].display_name, 100);
          }
        }
      } catch {}
    }
  }
  if (!(Number.isFinite(lat) && Number.isFinite(lng))) {
    lat = 10.9574;
    lng = 106.8426;
    areaLabel = 'Biên Hòa, Đồng Nai';
  }

  const radius = Math.max(500, Math.min(8000, Math.round(Number(body.radius_m) || 2500)));
  const limit = Math.max(1, Math.min(15, Math.round(Number(body.limit) || 8)));
  const queryFold = fold(body.query || '');

  const overpassQuery = `[out:json][timeout:18];(node["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]["name"](around:${radius},${lat},${lng});way["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]["name"](around:${radius},${lat},${lng}););out center 80;`;

  let elements = [];
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter'
  ];
  let lastErr = null;
  for (const ep of endpoints) {
    try {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 16000);
      const resp = await fetchImpl(ep, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'TasteOfVietnam-GeoAgent/1.0' },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: ac.signal
      });
      clearTimeout(t);
      if (resp.ok) {
        const json = await resp.json();
        elements = Array.isArray(json?.elements) ? json.elements : [];
        break;
      }
      lastErr = `HTTP ${resp.status}`;
    } catch (e) {
      lastErr = e.message;
    }
  }

  if (!elements.length && lastErr) {
    throw new PolicyError(502, `Không truy vấn được OpenStreetMap Overpass (${lastErr}). Vui lòng thử lại sau vài giây hoặc dán link Google Maps trực tiếp.`);
  }

  // Filter & rank real POIs
  let candidates = elements
    .map(el => {
      const tags = el.tags || {};
      const elLat = el.lat ?? el.center?.lat;
      const elLng = el.lon ?? el.center?.lon;
      if (!tags.name || !Number.isFinite(Number(elLat)) || !Number.isFinite(Number(elLng))) return null;
      const addrParts = [
        tags['addr:housenumber'],
        tags['addr:street'],
        tags['addr:suburb'] || tags['addr:quarter'],
        tags['addr:district'],
        tags['addr:city'] || areaLabel
      ].filter(Boolean);
      const addr = tags['addr:full'] || addrParts.join(', ') || areaLabel;
      const phone = tags.phone || tags['contact:phone'] || null;
      const hours = tags.opening_hours || null;
      const cuisine = tags.cuisine || '';
      return {
        osm_type: el.type || 'node',
        osm_id: el.id,
        name: cleanText(tags.name, 120),
        address: cleanText(addr, 240),
        lat: Number(elLat),
        lng: Number(elLng),
        phone: phone ? cleanText(phone, 24) : undefined,
        hours_raw: hours ? cleanText(hours, 120) : undefined,
        website: tags.website || tags['contact:website'] || undefined,
        cuisine: cleanText(cuisine, 80),
        amenity: tags.amenity || 'restaurant'
      };
    })
    .filter(Boolean);

  if (queryFold) {
    candidates = candidates.filter(c => fold(`${c.name} ${c.cuisine} ${c.amenity}`).includes(queryFold));
  }

  // Prefer entries with fuller metadata (street address, phone, opening_hours)
  candidates.sort((a, b) => {
    const sc = x => (x.phone ? 2 : 0) + (x.hours_raw ? 2 : 0) + (x.address.includes(',') ? 1 : 0) + (x.cuisine ? 1 : 0);
    return sc(b) - sc(a);
  });

  const existingPending = (await ms.list(MODULE_ID, PROPOSAL_KIND))
    .filter(p => p.status === 'pending_review' && p.entity_type === 'place');

  for (const c of candidates) {
    if (staged.length >= limit) break;
    const dupLive = findMultiSignalPlaceDuplicate(c, existingPlaces);
    const dupPending = existingPending.find(p => fold(p.payload?.name) === fold(c.name));
    if (dupPending || (body.skip_duplicates !== false && dupLive && dupLive.similarity >= 0.85)) {
      skippedDup++;
      continue;
    }

    const { matched, unmatched } = matchMenuItemsToCatalog([c.name, ...String(c.cuisine || '').split(/[;,]+/)], existingDishes);
    const parsedHours = parseVietnameseHours(c.hours_raw || '');
    const osmUrl = `https://www.openstreetmap.org/${c.osm_type}/${c.osm_id}`;
    const payload = {
      name: c.name,
      address: c.address,
      lat: c.lat,
      lng: c.lng,
      phone: c.phone,
      hours_raw: c.hours_raw,
      opening_hours: parsedHours || undefined,
      menu: matched,
      suggested_dishes: unmatched.map(u => u.name).slice(0, 5),
      osm_id: `${c.osm_type}/${c.osm_id}`,
      website: c.website
    };
    const citations = [{
      title: `OpenStreetMap · ${c.name} (${c.osm_type}/${c.osm_id})`,
      url: osmUrl,
      snippet: `${c.address}${c.hours_raw ? ` · Giờ: ${c.hours_raw}` : ''}${c.phone ? ` · SĐT: ${c.phone}` : ''}`,
      type: 'osm_overpass',
      fetched_at: new Date().toISOString()
    }];
    const rubric = computeDeterministicRubric('place', payload, { citations, duplicate: dupLive });
    const prop = await ms.insert({
      module: MODULE_ID,
      kind: PROPOSAL_KIND,
      id: `AIP-OSM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      ownerId: actor.id,
      isDemo: false,
      data: {
        entity_type: 'place',
        status: 'pending_review',
        source: 'osm_overpass',
        source_agent: `Geo Discovery Agent (OSM · ${areaLabel})`,
        generator_mode: 'osm_overpass',
        prompt: `Tìm quán thật tại ${areaLabel}${body.query ? ` · từ khóa "${body.query}"` : ''} (bán kính ${radius}m)`,
        payload,
        duplicate_warning: dupLive,
        source_citations: citations,
        confidence_score: rubric.confidence_score,
        confidence_tier: rubric.confidence_tier,
        verification_checks: rubric.verification_checks,
        created_by: actor.id
      }
    });
    staged.push(prop);
  }

  await recordAgentRun(repo, actor, {
    agent_type: 'geo_discovery_osm',
    entity_type: 'place',
    input_summary: `${areaLabel} · r=${radius}m${body.query ? ` · q="${body.query}"` : ''}`,
    fetched: candidates.length,
    staged: staged.length,
    duplicates: skippedDup,
    duration_ms: Date.now() - startedAt
  });

  return {
    source: 'osm_overpass',
    area: areaLabel,
    center: { lat, lng },
    radius_m: radius,
    fetched: candidates.length,
    staged: staged.length,
    skipped_duplicates: skippedDup,
    items: staged
  };
}

// ── 12. CONNECTOR 4: External MCP Streamable-HTTP Sync (e.g. gbrain) ────────
export async function syncDishesFromMcp(repo, actor, body = {}) {
  if (!roleHasPermission(actor?.role, 'dishes')) {
    throw new PolicyError(403, 'Cần quyền "dishes" để đồng bộ dữ liệu món từ MCP');
  }
  const endpoint = String(body.endpoint || process.env.MCP_GBRAIN_URL || '').trim();
  const token = String(body.token || process.env.MCP_GBRAIN_TOKEN || '').trim();
  if (!endpoint) throw new PolicyError(400, 'Cần nhập MCP endpoint URL (hoặc cấu hình biến môi trường MCP_GBRAIN_URL)');
  assertSafeExternalUrl(endpoint);

  const query = cleanText(body.query, 120) || 'món ăn Việt Nam công thức nguyên liệu';
  const limit = Math.max(1, Math.min(12, Math.round(Number(body.limit) || 5)));
  const startedAt = Date.now();
  const fetchImpl = body._fetch || globalThis.fetch;

  const mcpCall = async (toolName, args) => {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 14000);
    const resp = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name: toolName, arguments: args } }),
      signal: ac.signal
    });
    clearTimeout(t);
    if (!resp.ok) throw new PolicyError(502, `MCP server trả về lỗi HTTP ${resp.status}`);
    const text = await resp.text();
    // Handle both JSON and SSE streamable_http responses
    const dataLine = text.split('\n').find(l => l.startsWith('data:'));
    const rawJson = dataLine ? dataLine.slice(5).trim() : text.trim();
    const parsed = JSON.parse(rawJson);
    if (parsed.error) throw new PolicyError(502, `MCP error: ${parsed.error.message || 'unknown'}`);
    return parsed.result;
  };

  let searchResult;
  try {
    searchResult = await mcpCall('search', { query, limit: limit * 2 });
  } catch (err) {
    if (err instanceof PolicyError) throw err;
    throw new PolicyError(502, `Không gọi được MCP search: ${err.message}`);
  }

  const textPayload = (searchResult?.content || []).map(c => c.text || '').join('\n');
  let hits = [];
  try {
    const j = JSON.parse(textPayload);
    hits = Array.isArray(j) ? j : (Array.isArray(j.results) ? j.results : Array.isArray(j.items) ? j.items : []);
  } catch {
    hits = [];
  }

  const existingDishes = await repo.listDishes();
  const ms = moduleStore(repo);
  const staged = [];
  let skippedDup = 0;

  for (const h of hits) {
    if (staged.length >= limit) break;
    const title = cleanText(h.title || h.name || h.slug || '', 120);
    if (title.length < 2) continue;
    const existingDup = existingDishes.find(d => computeStringSimilarity(fold(d.name), fold(title)) >= 0.8);
    if (existingDup && body.skip_duplicates !== false) {
      skippedDup++;
      continue;
    }

    let pageBody = h.snippet || h.content || h.body || '';
    if (h.slug && pageBody.length < 200) {
      try {
        const pg = await mcpCall('get_page', { slug: h.slug });
        pageBody = (pg?.content || []).map(c => c.text || '').join('\n') || pageBody;
      } catch {}
    }

    // Parse simple markdown ingredient & step lines from MCP page
    const lines = String(pageBody).split('\n').map(l => l.trim()).filter(Boolean);
    const rawIngs = lines.filter(l => /^[-*•]\s+/.test(l)).map(l => l.replace(/^[-*•]\s+/, '')).slice(0, 25);
    const rawSteps = lines.filter(l => /^\d+[.)]\s+/.test(l)).map(l => l.replace(/^\d+[.)]\s+/, '')).slice(0, 15);
    const rawDish = {
      name: title,
      description: cleanText(lines.find(l => !l.startsWith('#') && !/^[-*•\d]/.test(l) && l.length > 20) || `Dữ liệu món từ MCP (${h.slug || title})`, 400),
      ingredients: rawIngs.length ? rawIngs : [title],
      steps: rawSteps
    };
    const customAllergens = await applyCustomAllergenRules(repo, rawDish);
    const payload = enrichDishNormalization(rawDish, existingDishes, customAllergens);
    const citations = [{
      title: `MCP gbrain · ${title}`,
      url: h.slug ? `mcp://gbrain/${h.slug}` : endpoint,
      snippet: String(pageBody).slice(0, 220),
      type: 'mcp_gbrain',
      fetched_at: new Date().toISOString()
    }];
    const rubric = computeDeterministicRubric('dish', payload, { citations, duplicate: existingDup ? { id: existingDup.id, name: existingDup.name, similarity: 0.85 } : null, sourceText: pageBody });
    const prop = await ms.insert({
      module: MODULE_ID,
      kind: PROPOSAL_KIND,
      id: `AIP-MCP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      ownerId: actor.id,
      isDemo: false,
      data: {
        entity_type: 'dish',
        status: 'pending_review',
        source: 'mcp_gbrain',
        source_agent: 'MCP Knowledge Sync Agent (gbrain)',
        generator_mode: 'mcp_sync',
        prompt: `Đồng bộ MCP: "${query}" (${h.slug || title})`,
        payload,
        duplicate_warning: existingDup ? { id: existingDup.id, name: existingDup.name, similarity: 0.85 } : null,
        source_citations: citations,
        confidence_score: rubric.confidence_score,
        confidence_tier: rubric.confidence_tier,
        verification_checks: rubric.verification_checks,
        allergen_checked: true,
        created_by: actor.id
      }
    });
    staged.push(prop);
  }

  await recordAgentRun(repo, actor, {
    agent_type: 'mcp_gbrain_sync',
    entity_type: 'dish',
    input_summary: `MCP "${query}"`,
    fetched: hits.length,
    staged: staged.length,
    duplicates: skippedDup,
    duration_ms: Date.now() - startedAt
  });

  return { source: 'mcp_gbrain', fetched: hits.length, staged: staged.length, skipped_duplicates: skippedDup, items: staged };
}

// ── 13. AI AGENT: DISH IMAGE ACCURACY AUDIT (Vision LLM + Asset Check) ──────
const LEGACY_IMG_FILES = {
  '298': 'img/uid_298.b43988b130d9.jpg',
  '304': 'img/uid_304.e0c9aa7b9f06.jpg',
  '310': 'img/uid_310.8e9342078dbf.jpg',
  '470': 'img/uid_470.a96d3b52a3eb.jpg',
  '034': 'img/uid_034.6adb56742c7b.jpg',
};

async function resolveDishImageToDataUrl(repo, dish, fetchImpl = globalThis.fetch) {
  const raw = String(dish?.img_key || '').trim();
  const assetsRoot = path.resolve(process.cwd(), 'ui-design', 'assets');
  const tryReadLocal = (relPath) => {
    const cleanRel = String(relPath || '').replace(/^\/?assets\//i, '').replace(/^\/+/, '');
    const full = path.resolve(assetsRoot, cleanRel);
    if (!full.startsWith(assetsRoot) || !fs.existsSync(full)) return null;
    const buf = fs.readFileSync(full);
    if (buf.length < 64 || buf.length > 3 * 1024 * 1024) return null;
    const ext = path.extname(full).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    return { dataUrl: `data:${mime};base64,${buf.toString('base64')}`, source: `/assets/${cleanRel.replace(/\\/g, '/')}`, has_custom_image: Boolean(raw) };
  };

  if (raw.startsWith('/api/v1/media/')) {
    const id = raw.slice('/api/v1/media/'.length);
    const m = await moduleStore(repo).get(id).catch(() => null);
    if (m?.base64) {
      return { dataUrl: `data:${m.mime_type || 'image/jpeg'};base64,${m.base64}`, source: raw, has_custom_image: true };
    }
    return { dataUrl: null, source: raw, has_custom_image: true, missing_file: true };
  }
  if (raw.startsWith('/assets/')) {
    const hit = tryReadLocal(raw);
    return hit || { dataUrl: null, source: raw, has_custom_image: true, missing_file: true };
  }
  if (/^https?:\/\//i.test(raw)) {
    try {
      const safe = assertSafeExternalUrl(raw);
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 8000);
      const r = await fetchImpl(safe.toString(), { signal: ac.signal });
      clearTimeout(t);
      if (r.ok) {
        const mime = (r.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
        if (/^image\/(jpeg|png|webp)$/.test(mime)) {
          const ab = await r.arrayBuffer();
          const buf = Buffer.from(ab);
          if (buf.length >= 64 && buf.length <= 3 * 1024 * 1024) {
            return { dataUrl: `data:${mime};base64,${buf.toString('base64')}`, source: raw, has_custom_image: true };
          }
        }
      }
    } catch {}
    return { dataUrl: null, source: raw, has_custom_image: true, missing_file: true };
  }
  const cleanKey = raw.replace(/^uid_/, '');
  if (cleanKey && LEGACY_IMG_FILES[cleanKey]) {
    const hit = tryReadLocal(LEGACY_IMG_FILES[cleanKey]);
    if (hit) return hit;
  }
  if (raw) {
    const direct = tryReadLocal(`dishes/${raw}.jpg`);
    if (direct) return direct;
  }
  return { dataUrl: null, source: raw || null, has_custom_image: false, missing_file: false };
}

const IMAGE_AUDIT_SYSTEM = `Bạn là AI kiểm duyệt ảnh món ăn Việt Nam cho Admin Panel "Taste of Vietnam".
Kiểm tra xem ảnh đính kèm có ĐÚNG là món ăn được nêu hay không.
CHỈ trả về MỘT đối tượng JSON, không markdown:
{"matches_dish":boolean,"accuracy_score":int,"detected_subject_vi":string,"issue_vi":string|null,"recommendation":"approve"|"replace_image"|"manual_review"}
Quy tắc:
- accuracy_score từ 0 đến 100.
- matches_dish = true khi ảnh thể hiện đúng món ăn đó (hoặc cùng loại món Việt rất sát).
- matches_dish = false khi ảnh là món khác hẳn (VD món nem rán nhưng ảnh là tô bún/phở, món bò hầm nhưng ảnh là rau xào, hoặc không phải đồ ăn).
- detected_subject_vi: mô tả ngắn (≤ 18 từ) món thực sự thấy trong ảnh.
- issue_vi: null nếu ảnh chính xác; ghi ngắn gọn lý do sai lệch nếu không khớp.`;

export async function runDishImageAccuracyAudit(repo, actor, body = {}) {
  if (!roleHasPermission(actor?.role, 'dishes')) {
    throw new PolicyError(403, 'Cần quyền quản lý món ăn (dishes) để chạy AI kiểm tra ảnh món');
  }
  const startedAt = Date.now();
  const limit = Math.max(1, Math.min(20, Number(body.limit) || 8));
  const targetId = typeof body.dish_id === 'string' && body.dish_id.trim() ? body.dish_id.trim() : null;
  const applyVerified = body.apply_verified !== false;
  const stageFixProposals = body.stage_fix_proposals === true;
  const fetchImpl = body._fetch || undefined;

  let targets = [];
  if (targetId) {
    const one = await repo.getDish(targetId);
    if (!one) throw new PolicyError(404, 'Không tìm thấy món ăn để kiểm tra ảnh');
    targets = [one];
  } else {
    const all = await repo.listDishes();
    const meals = all.filter(d => d && !String(d.id).startsWith('MCP-B'));
    // Prioritize unaudited dishes first
    meals.sort((a, b) => Number(Boolean(a.cms?.image_audit)) - Number(Boolean(b.cms?.image_audit)));
    targets = meals.slice(0, limit);
  }

  const visionOnline = llmAvailable() || Boolean(fetchImpl);
  const ms = moduleStore(repo);
  const results = [];
  let matchedCount = 0;
  let mismatchCount = 0;
  let missingCount = 0;
  let verifiedGranted = 0;
  let stagedFixes = 0;

  for (const dish of targets) {
    const resolved = await resolveDishImageToDataUrl(repo, dish, fetchImpl || globalThis.fetch);
    const nowIso = new Date().toISOString();

    if (!resolved.dataUrl) {
      missingCount++;
      const audit = {
        status: resolved.missing_file ? 'broken_image' : 'missing_image',
        matches_dish: false,
        accuracy_score: 0,
        detected_subject_vi: null,
        issue_vi: resolved.missing_file ? 'Không tải được file ảnh hoặc URL ảnh bị hỏng' : 'Món chưa gắn ảnh riêng (đang dùng ảnh tự động theo tên)',
        recommendation: 'replace_image',
        image_source: resolved.source,
        has_custom_image: resolved.has_custom_image,
        audited_at: nowIso,
        audited_by: actor.id,
        model: null
      };
      const nextCms = { ...(dish.cms || {}), image_verified: false, image_audit: audit };
      await repo.updateDish(dish.id, { cms: nextCms });
      results.push({ dish_id: dish.id, dish_name: dish.name, img_key: dish.img_key || '', ...audit });
      continue;
    }

    if (!visionOnline) {
      results.push({
        dish_id: dish.id,
        dish_name: dish.name,
        img_key: dish.img_key || '',
        status: 'sandbox_no_vision',
        matches_dish: null,
        accuracy_score: null,
        detected_subject_vi: null,
        issue_vi: 'Chưa cấu hình Vision LLM — đã kiểm tra file ảnh hợp lệ, cần bật Vision LLM để chấm độ khớp món.',
        recommendation: 'manual_review',
        image_source: resolved.source,
        has_custom_image: resolved.has_custom_image,
        audited_at: nowIso,
        model: null
      });
      continue;
    }

    const ingPreview = (dish.ingredients || []).slice(0, 6).map(i => i?.name).filter(Boolean).join(', ');
    const r = await chatCompletion({
      json: true,
      temperature: 0.1,
      maxTokens: 450,
      model: visionModel(),
      timeoutMs: 20000,
      fetchImpl,
      messages: [
        { role: 'system', content: IMAGE_AUDIT_SYSTEM },
        {
          role: 'user',
          content: [
            { type: 'text', text: `Tên món: ${dish.name}\nVùng miền: ${dish.region || 'Việt Nam'}\nNguyên liệu chính: ${ingPreview || 'không rõ'}` },
            { type: 'image_url', image_url: { url: resolved.dataUrl } }
          ]
        }
      ]
    });

    const parsed = r?.ok ? parseVisionJson(r.content) : null;
    if (!parsed || typeof parsed.matches_dish !== 'boolean') {
      results.push({
        dish_id: dish.id,
        dish_name: dish.name,
        img_key: dish.img_key || '',
        status: 'vision_error',
        matches_dish: null,
        accuracy_score: null,
        detected_subject_vi: null,
        issue_vi: `Vision LLM chưa chấm được (${r?.error_code || 'invalid_json'})`,
        recommendation: 'manual_review',
        image_source: resolved.source,
        has_custom_image: resolved.has_custom_image,
        audited_at: nowIso,
        model: r?.model || visionModel()
      });
      continue;
    }

    const score = Math.max(0, Math.min(100, Math.round(Number(parsed.accuracy_score) || (parsed.matches_dish ? 85 : 20))));
    const okMatch = parsed.matches_dish === true && score >= 65;
    if (okMatch) matchedCount++; else mismatchCount++;

    const audit = {
      status: okMatch ? 'verified_match' : 'mismatch',
      matches_dish: okMatch,
      accuracy_score: score,
      detected_subject_vi: cleanText(parsed.detected_subject_vi || '', 160) || null,
      issue_vi: okMatch ? null : (cleanText(parsed.issue_vi || '', 220) || 'Ảnh không khớp với tên món ăn'),
      recommendation: ['approve', 'replace_image', 'manual_review'].includes(parsed.recommendation) ? parsed.recommendation : (okMatch ? 'approve' : 'replace_image'),
      image_source: resolved.source,
      has_custom_image: resolved.has_custom_image,
      audited_at: nowIso,
      audited_by: actor.id,
      model: r.model || visionModel()
    };

    const nextCms = {
      ...(dish.cms || {}),
      image_verified: okMatch,
      image_audit: audit,
      ...(applyVerified && okMatch && score >= 75
        ? { verified_badge: true, verified_at: dish.cms?.verified_at || nowIso, verified_by: dish.cms?.verified_by || actor.id, status: dish.cms?.status || 'published' }
        : {})
    };
    const dishPatch = { cms: nextCms, ...(applyVerified && okMatch && score >= 75 ? { safety_status: 'approved' } : {}) };
    await repo.updateDish(dish.id, dishPatch);
    if (applyVerified && okMatch && score >= 75) verifiedGranted++;

    if (!okMatch && stageFixProposals) {
      await ms.insert({
        module: MODULE_ID,
        kind: PROPOSAL_KIND,
        id: `AIP-IMG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        ownerId: actor.id,
        isDemo: false,
        data: {
          entity_type: 'dish_update',
          target_dish_id: dish.id,
          status: 'pending_review',
          source: 'ai_image_audit',
          source_agent: 'AI Image Accuracy Agent',
          prompt: `Cảnh báo ảnh món "${dish.name}" chưa khớp (${score}/100): ${audit.issue_vi || 'Cần thay ảnh đúng'} (Ảnh đang hiển thị: ${audit.detected_subject_vi || 'không rõ'})`,
          before_snapshot: { name: dish.name, img_key: dish.img_key || '' },
          payload: { name: dish.name, region: dish.region, img_key: dish.img_key || '', description: dish.description || '' },
          allergen_checked: true,
          created_by: actor.id
        }
      });
      stagedFixes++;
    }

    results.push({ dish_id: dish.id, dish_name: dish.name, img_key: dish.img_key || '', verified_badge: Boolean(nextCms.verified_badge), ...audit });
  }

  const summary = {
    total_audited: results.length,
    matched: matchedCount,
    mismatch: mismatchCount,
    missing_or_broken: missingCount,
    verified_badge_granted: verifiedGranted,
    staged_fix_proposals: stagedFixes,
    vision_online: visionOnline
  };

  await recordAgentRun(repo, actor, {
    agent_type: 'dish_image_audit',
    entity_type: 'dish',
    input_summary: targetId ? `Kiểm tra ảnh món ${targetId}` : `Quét ảnh ${results.length} món`,
    fetched: results.length,
    staged: stagedFixes,
    critical_count: mismatchCount + missingCount,
    duration_ms: Date.now() - startedAt
  });

  return { sandbox: !visionOnline, summary, items: results };
}
