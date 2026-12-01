// =============================================================================
// Măm chat "🧊 Dùng đồ trong tủ" (M3-S04 quick reply, no new screen).
// The user's fridge (M18 items) → dishes from the CATALOGUE through the shared candidate gate
// (src/modules/m18.js rankFridgeDishes: allergy hard filter, diet, safety, no drinks, has a
// recipe), expiring items (≤2 days, same rule as the M18 "Sắp hết hạn" block) first.
// The LLM only words a 1–3 sentence explanation of those dishes; the reply is checked (no other
// dish names, no prices, no links) and the code template is used when offline or rejected.
// =============================================================================
import { chatCompletion, llmAvailable } from './llmClient.js';
import { removeVietnameseTones } from './textUtils.js';

export const FRIDGE_CHIP = { label: '🧊 Dùng đồ trong tủ', query: 'Dùng đồ trong tủ lạnh' };
export const OPEN_FRIDGE_CHIP = { label: '🧊 Mở Tủ lạnh', action: 'open_fridge' };

const plain = s => removeVietnameseTones(String(s || '')).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

/** True for the chip (body.intent 'use_fridge') or a plain "use what's in my fridge" request. */
export function isFridgeIntent(body = {}) {
  if (body.intent === 'use_fridge') return true;
  const q = plain(body.query);
  if (!q || q.length > 80) return false;
  return /\b(dung|nau|lam)\b.*\b(trong|o|bang|tu|cua) tu( lanh)?\b/.test(q)
    || /\b(tu lanh|tu) (co|con) (gi|nhung gi)\b.*\b(nau|an|lam)\b/.test(q)
    || /^(dung|nau) (do|do an) (trong|o) tu( lanh)?$/.test(q)
    || /^dung do trong tu( lanh)?$/.test(q);
}

const list = (a, n = 3) => a.slice(0, n).join(', ') + (a.length > n ? '…' : '');

/** Code explanation (offline / LLM rejected). Only names from the fridge and the picked dishes. */
export function fridgeTemplate(picks, { who = 'bạn' } = {}) {
  const { dishes, soon } = picks;
  if (!dishes.length) return `Măm chưa thấy món nào trong danh mục dùng được đồ đang có trong tủ của ${who}${soon.length ? ` (kể cả ${list(soon.map(i => i.name))} sắp hết hạn)` : ''}. Thêm nguyên liệu trong Tủ lạnh hoặc hỏi Măm món khác nhé.`;
  const top = dishes[0];
  const lines = dishes.map((d, i) => `${i + 1}) ${d.name} — dùng ${list(d.matched)}${d.uses_expiring.length ? ` (${list(d.uses_expiring)} sắp hết hạn)` : ''}${d.missing_count ? `, thiếu ${d.missing_count} nguyên liệu` : ', đủ nguyên liệu'}`);
  const why = top.uses_expiring.length
    ? `Ưu tiên ${top.name} vì dùng ${list(top.uses_expiring)} sắp hết hạn trong tủ.`
    : `Tủ của ${who} chưa có gì sắp hết hạn; ${top.name} dùng được nhiều đồ đang có nhất.`;
  return `Từ đồ trong tủ lạnh, Măm gợi ý ${dishes.length} món có công thức sẵn:\n${lines.join('\n')}\n${why}`;
}

export function emptyReply({ signedIn, who = 'bạn' }) {
  return signedIn
    ? `Tủ lạnh của ${who} đang trống (hoặc đồ đã hết hạn), nên Măm chưa gợi ý được món. Mở Tủ lạnh để thêm nguyên liệu bằng tay hoặc chụp ảnh, rồi bấm lại "🧊 Dùng đồ trong tủ" nhé.`
    : 'Măm chưa biết tủ lạnh của bạn: cần đăng nhập (hoặc vào bằng chế độ khách) và thêm nguyên liệu trong Tủ lạnh trước. Sau đó bấm lại "🧊 Dùng đồ trong tủ" nhé.';
}

const SYSTEM = `Bạn là Măm, trợ lý ẩm thực của app "Hôm nay ăn gì". Viết 1–3 câu tiếng Việt ngắn, ấm áp giải thích vì sao các món trong "dishes" hợp với đồ đang có trong tủ lạnh.
QUY TẮC CỐ ĐỊNH: chỉ dùng đúng tên món trong "dishes" và tên nguyên liệu trong "fridge"/"dishes"; không thêm món, quán, giá, số tiền, đường link. Ưu tiên nhắc món đầu tiên và đồ "sap_het_han". Không liệt kê lại cả danh sách. Gọi người dùng là "xung_ho". Trả JSON {"reply":"..."}`;

/** Rejects replies naming a catalogue dish that was not picked, money, links or markup. */
export function validateFridgeExplain(reply, picks, catalogueNames = []) {
  if (typeof reply !== 'string') return { ok: false, reason: 'empty' };
  const r = reply.trim();
  if (r.length < 10 || r.length > 500) return { ok: false, reason: 'length' };
  if (/https?:|www\.|<|>/i.test(r)) return { ok: false, reason: 'link' };
  if (/\d[\d.,]*\s*(đ|k\b|vnd|nghìn|ngàn)/i.test(r) || /\d{4,}/.test(r)) return { ok: false, reason: 'money' };
  const p = ` ${plain(r)} `;
  const picked = picks.dishes.map(d => plain(d.name));
  if (!picked.some(n => p.includes(` ${n} `))) return { ok: false, reason: 'no_dish' };
  for (const n of catalogueNames.map(plain)) if (n.length >= 6 && p.includes(` ${n} `) && !picked.some(x => x.includes(n) || n.includes(x))) return { ok: false, reason: 'other_dish' };
  return { ok: true };
}

export async function llmFridgeExplain(picks, { who = 'bạn', catalogueNames = [], fetchImpl } = {}) {
  const payload = { xung_ho: who,
    fridge: picks.live.slice(0, 20).map(i => i.name), sap_het_han: picks.soon.map(i => i.name),
    dishes: picks.dishes.map(d => ({ ten_mon: d.name, dung: d.matched, sap_het_han: d.uses_expiring, thieu_so_nguyen_lieu: d.missing_count })) };
  const res = await chatCompletion({ json: true, temperature: 0.4, fetchImpl, maxTokens: 300, messages: [
    { role: 'system', content: SYSTEM }, { role: 'user', content: JSON.stringify(payload) }] });
  if (!res.ok) return { ok: false, error_code: res.error_code, usage: res.usage || null };
  let reply = null;
  try { const j = JSON.parse(res.content); reply = typeof j === 'string' ? j : j?.reply; } catch { reply = res.content; }
  const v = validateFridgeExplain(reply, picks, catalogueNames);
  if (!v.ok) return { ok: false, error_code: `rejected_${v.reason}`, usage: res.usage || null };
  return { ok: true, reply: reply.trim(), usage: res.usage || null, model: res.model, latency_ms: res.latency_ms ?? null };
}

/** Chat answer for the fridge intent. llmAllowed: the caller's hourly LLM budget has room. */
export async function fridgeChatAnswer(picks, { signedIn, who = 'bạn', catalogueNames = [], llmAllowed = true, fetchImpl } = {}) {
  const chips = [OPEN_FRIDGE_CHIP];
  if (!signedIn || !picks.live.length) {
    return { kind: 'fridge_empty', reply: emptyReply({ signedIn, who }), suggestions: [], quick_replies: chips,
      ai_source: 'local', ai_label: 'Dữ liệu tủ lạnh', llm: { calls: 0 } };
  }
  const suggestions = picks.dishes.map(d => ({ dish_id: d.dish_id, dish_name: d.name, img_key: d.img_key, matched: d.matched,
    missing: d.missing, missing_count: d.missing_count, prep_minutes: d.prep_minutes, has_recipe: true, uses_expiring: d.uses_expiring,
    ...(d.market_cost_known === false ? { market_cost_label: d.market_cost_label } : {}), ...(d.is_demo ? { is_demo: true } : {}) }));
  const base = fridgeTemplate(picks, { who });
  let explain = null, llm = { calls: 0 };
  if (picks.dishes.length && llmAllowed && llmAvailable()) {
    const r = await llmFridgeExplain(picks, { who, catalogueNames, fetchImpl });
    llm = { calls: 1, usage: r.usage || null, ...(r.ok ? { model: r.model } : { error: r.error_code }) };
    if (r.ok) explain = r.reply;
  }
  const demo = picks.is_demo ? '\n(Tủ lạnh đang là dữ liệu demo — thêm đồ thật trong Tủ lạnh để Măm gợi ý đúng hơn.)' : '';
  // The numbered lines (dish cards) always come from code; the LLM only replaces the "why" line.
  const reply = explain ? base.split('\n').slice(0, -1).join('\n') + '\n' + explain + demo : base + demo;
  return { kind: 'fridge_dishes', reply, suggestions, quick_replies: chips,
    expiring: picks.soon.map(i => i.name), ai_source: explain ? 'llm' : 'local', ai_label: explain ? 'Măm AI' : 'Dữ liệu tủ lạnh', llm };
}
