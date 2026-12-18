// =============================================================================
// MĂM MEMORY — long-term, per-user personal facts (docs/MAM_AI.md "Trí nhớ")
//
//   chat turn ─► extractLocalFacts (rules) ∪ validateLlmMemory (LLM JSON, optional)
//            ─► mergeFacts (dedupe by key, newer wins, opposite keys cancel, cap 40)
//   history  ─► historyFacts (liked / skipped / eaten dishes, from the real feedback log)
//   memory   ─► memoryPrefs (soft defaults + ranking hints) · memorySummary (≤1.5 KB)
//
// Never stored: phone, e-mail, address, payment data (piiLike() rejects them).
// Allergies are NOT memory: the profile hard filter stays the only allergy source and
// nothing here can remove one ("allergy_note" is a mention for the summary only).
// The user's name never goes to the LLM (summary forLlm omits it; replies use {ten}).
// =============================================================================
import { removeVietnameseTones } from './textUtils.js';

export const MEMORY_MAX_FACTS = 40;
export const MEMORY_SUMMARY_MAX = 1500;
const norm = s => removeVietnameseTones(String(s || '')).trim();
const cap = s => s.replace(/(^|\s)\p{Ll}/gu, m => m.toUpperCase());

/** Anything that looks like contact / address / payment data is never kept. */
export function piiLike(text) {
  const t = String(text || '');
  const n = norm(t);
  // Street words are checked WITH tones and only before a name/number: "phở" is not "phố",
  // "ăn ít đường" (sugar) is not a street.
  return /@|https?:|www\.|\d{4,}|\d[\d\s.-]{6,}\d/.test(t)
    || /(?:^|\s)(?:đường|phố|phường|quận|huyện|hẻm|ngõ|kiệt|ấp|khu phố)\s+(?:\p{Lu}|\d)/u.test(t)
    || /\d+\s*(?:đường|phố|hẻm|ngõ|kiệt)(?=\s|$)/iu.test(t)
    || /\b(so nha|chung cu|toa nha|stk|so tai khoan|tai khoan ngan hang|the tin dung|visa|mastercard|momo|zalopay|mat khau|otp|cccd|cmnd|email|gmail|so dien thoai|sdt|dia chi)\b/.test(n);
}
const cleanWord = (s, max = 30) => {
  const v = String(s || '').replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, max).trim();
  return v.length >= 2 && !piiLike(v) ? v : null;
};

const NAME_STOP = new Set(['gi', 'la', 'nhe', 'nha', 'a', 'oi', 'ban', 'em', 'anh', 'chi', 'toi', 'minh', 'mam', 'ai', 'khach', 'dang', 'muon', 'thich', 'doi', 'an', 'uong', 'khong', 'co', 'roi', 'day', 'nay', 'kia']);
const ADDRESS = { anh: 'anh', chi: 'chị', ban: 'bạn', em: 'bạn' };
export const ADDRESS_LABEL = { anh: 'anh', chi: 'chị', ban: 'bạn' };

/** "tôi tên Long", "tên mình là Hoa", "gọi tôi là anh Long", "cứ gọi em là Mai nhé". */
export function extractName(query) {
  const t = String(query || '');
  const pats = [
    /(?:tôi|mình|em|anh|chị|tớ|tui)\s+tên(?:\s+là)?\s+(\p{L}+(?:\s+\p{Lu}\p{Ll}+)?)/u,
    /tên\s+(?:tôi|mình|em|anh|chị|tớ|tui)\s+là\s+(\p{L}+(?:\s+\p{Lu}\p{Ll}+)?)/u,
    /gọi\s+(?:tôi|mình|em|tớ|tui)\s+là\s+(?:anh|chị|em|bạn)?\s*(\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+)?)/u
  ];
  for (const re of pats) {
    const m = t.match(re);
    if (!m) continue;
    const words = m[1].split(/\s+/).filter(w => w.length >= 2 && w.length <= 15 && !NAME_STOP.has(norm(w)));
    if (words.length && words.length === m[1].split(/\s+/).length && !piiLike(m[1])) return { name: cap(words.join(' ').toLowerCase()), match: m[1] };
  }
  return null;
}
/** Remove the name the user gave before the text goes to the LLM. */
export function redactName(query) {
  const found = extractName(query);
  return found ? String(query).replace(found.match, '[tên]') : String(query || '');
}

export function extractAddress(query) {
  const t = String(query || '').toLowerCase();
  const m = t.match(/gọi\s+(?:tôi|mình|tớ|tui|em)\s+là\s+(anh|chị|em|bạn)\b/u);
  if (m) return ADDRESS[norm(m[1])];
  const self = t.match(/^(?:dạ\s+)?(anh|chị|em)\s+(?:muốn|thèm|đói|cần|hỏi|đang|thích|ăn|tên|là)\b/u) || t.match(/\bcho\s+(anh|chị)\s+(?:hỏi|xin|một|1|món)\b/u);
  return self ? ADDRESS[norm(self[1])] : null;
}

const NOTE_RULES = [
  [/\bgiam can\b/, 'giam_can', 'Đang giảm cân'],
  [/\ban kieng\b/, 'an_kieng', 'Đang ăn kiêng'],
  [/\b(tap gym|tap the hinh|tap ta)\b/, 'tap_gym', 'Đang tập gym'],
  [/\b(mang thai|co bau|dang bau)\b/, 'mang_thai', 'Đang mang thai'],
  [/\btieu duong\b/, 'tieu_duong', 'Cần hạn chế đường (tiểu đường)'],
  [/\b(cao huyet ap|huyet ap cao)\b/, 'huyet_ap', 'Cần ăn nhạt (huyết áp cao)'],
  [/\b(an keto|che do keto)\b/, 'keto', 'Ăn keto'],
  [/\b(gout|gut)\b/, 'gout', 'Bị gout'],
  [/\b(dau da day|bao tu yeu)\b/, 'da_day', 'Dạ dày yếu']
];
// Where a stated like/dislike ends. Whitespace-based: `\b` does not see Vietnamese letters
// with tones as word characters, so "hành và đang giảm cân" must be cut on " và ".
const CUT_WORDS = ['và', 'với', 'nhưng', 'mà', 'còn', 'lắm', 'nhất', 'quá', 'nha', 'nhé', 'ạ', 'ghê', 'á', 'đang', 'cũng', 'thì', 'nên', 'vì', 'hay', 'hoặc', 'tôi', 'mình', 'em', 'anh', 'chị', 'tớ', 'tui'];
export function cutFact(text) {
  const words = String(text || '').split(/[,;.!?]/)[0].trim().split(/\s+/);
  const out = [];
  for (const w of words) { if (out.length && CUT_WORDS.includes(w.toLowerCase())) break; out.push(w); }
  return out.join(' ');
}
const ONE_OFF = /\b(hom nay|toi nay|trua nay|sang nay|chieu nay|bua nay|mai|lan nay|bua toi nay)\b/;
const SELF = /\b(toi|minh|em|anh|chi|chu|co|bac|ong|ba|to|tui|nha toi|nha minh|vo toi|chong toi)\b/;
const NUMW = { mot: 1, hai: 2, ba: 3, bon: 4, nam: 5 };

/**
 * Durable facts from one message. kind = conversational kind; intent/explicit from the
 * pipeline (only explicitly stated values count as "usual" party/budget/region/mode).
 */
export function extractLocalFacts(query, { kind = 'food_request', intent = null, explicit = {}, dishes = [], places = [] } = {}) {
  const t = String(query || '').toLowerCase();
  const n = norm(query);
  const out = [];
  const add = (k, v, label, src = 'chat') => out.push({ k, v, t: label, src });
  const nm = extractName(query);
  if (nm) add('name', nm.name, `Tên gọi: ${nm.name}`);
  const addr = extractAddress(query);
  if (addr) add('address', addr, `Xưng hô: ${ADDRESS_LABEL[addr]}`);
  // Spice tolerance said about oneself (not "không cay" in a one-off request).
  if (/\b(khong an duoc cay|khong biet an cay|so cay|khong chiu duoc cay|an cay kem|an cay khong duoc)\b/.test(n)) add('spice', 0, 'Không ăn được cay');
  else if (/\b(an cay gioi|ghien cay|me cay|thich an cay|nghien cay|an cay duoc|cuong cay)\b/.test(n)) add('spice', 3, 'Ăn cay giỏi');
  // Diet as a lasting habit.
  const diet = n.match(/\b(?:toi|minh|em|anh|chi|to|tui|nha toi|nha minh)\s+(?:la nguoi\s+|dang\s+|van\s+|thuong\s+|chi\s+|an\s+)?an (thuan chay|chay)(?: truong| ky| lau roi| quanh nam)?\b/);
  if (diet && !ONE_OFF.test(n)) add('diet', diet[1] === 'thuan chay' ? 'vegan' : 'vegetarian', diet[1] === 'thuan chay' ? 'Ăn thuần chay' : 'Ăn chay');
  // Cook vs eat-out habit.
  if (/\b(thuong|hay|toan|chu yeu|quen)\s+(tu nau|nau o nha|nau an o nha|nau com)\b/.test(n)) add('habit', 'cook', 'Thường tự nấu ở nhà');
  else if (/\b(thuong|hay|toan|chu yeu|quen)\s+(an ngoai|an quan|goi do an|dat do an)\b/.test(n)) add('habit', 'eat_out', 'Thường ăn ngoài / gọi món');
  // Likes / dislikes (with Vietnamese tones kept for display).
  // A message carrying contact/address data teaches no likes at all (the capture would lose capitals).
  const piiMsg = piiLike(query);
  const like = piiMsg ? null : t.match(/(?:tôi|mình|em|anh|chị|tớ|tui|nhà (?:tôi|mình))\s+(?:rất\s+|cực\s+|cũng\s+|vốn\s+)?(?:thích|mê|khoái|ghiền|nghiện|ưng|ghiền)\s+(?:ăn\s+|uống\s+|món\s+|đồ\s+)?([^,.!?;]{2,40})/u);
  if (like) {
    let v = cutFact(like[1]);
    const vn = norm(v);
    if (/^(mon )?(mien|kieu) (bac|trung|nam)/.test(vn)) {
      const r = vn.match(/(bac|trung|nam)/)[1];
      add('region', r, `Thích món miền ${{ bac: 'Bắc', trung: 'Trung', nam: 'Nam' }[r]}`);
    } else if (!/^an cay|^cay/.test(vn)) {
      const place = places.find(p => norm(p.name).length >= 6 && ` ${vn} `.includes(` ${norm(p.name)} `));
      if (place) add(`place:${place.id}`, place.id, `Thích quán: ${place.name}`);
      else { v = cleanWord(v); if (v) add(`like:${norm(v)}`, v, `Thích: ${v}`); }
    }
  }
  const dislike = piiMsg ? null : t.match(/(?:không thích|ghét|không ưa|kỵ|không ăn được|sợ|dị ứng mùi)\s+(?:ăn\s+|món\s+|vị\s+|mùi\s+|con\s+)?([^,.!?;]{2,30})/u);
  if (dislike && !/^\s*(cay|ăn cay)/u.test(dislike[1]) && (SELF.test(n) || /^(không thích|ghét|kỵ)/u.test(t.trim()))) {
    const v = cleanWord(cutFact(dislike[1]));
    if (v) add(`dislike:${norm(v)}`, v, `Không thích: ${v}`);
  }
  // Health / household notes, from a fixed vocabulary (no free text is stored).
  if (SELF.test(n)) for (const [re, code, label] of NOTE_RULES) if (re.test(n)) add(`note:${code}`, true, label);
  const kid = n.match(/\bnha (?:toi |minh |em |anh |chi )?co (\d|mot|hai|ba|bon|nam)?\s*(?:be|chau|con nho|dua nho|em be)(?:\s+(\d{1,2})\s*tuoi)?\b/);
  if (kid) {
    const cnt = kid[1] ? (Number(kid[1]) || NUMW[kid[1]] || 1) : 1;
    add('note:kids', cnt, kid[2] ? `Nhà có ${cnt > 1 ? cnt + ' bé' : 'bé'} ${kid[2]} tuổi` : `Nhà có ${cnt > 1 ? cnt + ' ' : ''}bé nhỏ`);
  }
  // Allergy mention: summary only. The profile hard filter is the source of truth.
  for (const m of n.matchAll(/\bdi ung(?: voi)? (tom|cua|hai san|dau phong|lac|trung|sua|ca|dau nanh|gluten|bot mi)\b/g)) {
    if (/\b(het|khong con|het bi)\s+di ung\b/.test(n)) break; // "hết dị ứng" never relaxes anything
    add(`allergy_note:${m[1]}`, m[1], `Đã nhắc dị ứng: ${m[1]}`);
  }
  // Usual party / budget / region / mode: only values the user stated in a food request with valid options.
  if (kind === 'food_request' && intent) {
    if (explicit.party_size) add('party', intent.party_size, `Thường ăn ${intent.party_size} người`);
    if (explicit.budget && Number.isFinite(intent.per_person_budget_vnd) && intent.per_person_budget_vnd >= 15000 && !intent.wants_drink) {
      add('budget', intent.per_person_budget_vnd, `Ngân sách quen thuộc ~${Math.round(intent.per_person_budget_vnd).toLocaleString('vi-VN')}đ/người`);
    }
    if (intent.region && !out.some(f => f.k === 'region')) add('region', intent.region, `Hay hỏi món miền ${{ bac: 'Bắc', trung: 'Trung', nam: 'Nam' }[intent.region]}`);
    if (explicit.mode && (intent.mode === 'cook' || intent.mode === 'eat_out') && !out.some(f => f.k === 'habit')) add('habit', intent.mode, intent.mode === 'cook' ? 'Hay chọn tự nấu' : 'Hay chọn ăn ngoài');
  }
  return out;
}

/** LLM "memory" object → facts (strings validated; nothing PII-like survives). */
export function validateLlmMemory(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out = [];
  const list = v => (Array.isArray(v) ? v : []).slice(0, 3).map(x => cleanWord(x)).filter(Boolean);
  for (const v of list(raw.likes)) out.push({ k: `like:${norm(v)}`, v, t: `Thích: ${v}`, src: 'llm' });
  for (const v of list(raw.dislikes)) out.push({ k: `dislike:${norm(v)}`, v, t: `Không thích: ${v}`, src: 'llm' });
  for (const v of (Array.isArray(raw.notes) ? raw.notes : []).slice(0, 3)) {
    const s = typeof v === 'string' ? v.replace(/[^\p{L}\s,]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    if (s.length < 4 || piiLike(s) || /di ung/.test(norm(s))) continue;
    // Same note as a local rule → same key (no "Đang giảm cân" twice).
    const rule = NOTE_RULES.find(([re]) => re.test(norm(s)));
    if (rule) out.push({ k: `note:${rule[1]}`, v: true, t: rule[2], src: 'llm' });
    else out.push({ k: `note:${norm(s).replace(/\s+/g, '_').slice(0, 24)}`, v: true, t: s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(), src: 'llm' });
  }
  if (raw.spice_tolerance === 0) out.push({ k: 'spice', v: 0, t: 'Không ăn được cay', src: 'llm' });
  if (raw.spice_tolerance === 3) out.push({ k: 'spice', v: 3, t: 'Ăn cay giỏi', src: 'llm' });
  if (raw.diet === 'vegetarian' || raw.diet === 'vegan') out.push({ k: 'diet', v: raw.diet, t: raw.diet === 'vegan' ? 'Ăn thuần chay' : 'Ăn chay', src: 'llm' });
  if (raw.habit === 'cook' || raw.habit === 'eat_out') out.push({ k: 'habit', v: raw.habit, t: raw.habit === 'cook' ? 'Thường tự nấu ở nhà' : 'Thường ăn ngoài / gọi món', src: 'llm' });
  if (['anh', 'chi', 'ban'].includes(raw.address_form)) out.push({ k: 'address', v: raw.address_form, t: `Xưng hô: ${ADDRESS_LABEL[raw.address_form]}`, src: 'llm' });
  return out;
}

const OPPOSITE = k => (k.startsWith('like:') ? 'dislike:' + k.slice(5) : k.startsWith('dislike:') ? 'like:' + k.slice(8)
  : k.startsWith('dish_liked:') ? 'dish_skipped:' + k.slice(11) : k.startsWith('dish_skipped:') ? 'dish_liked:' + k.slice(13) : null);
const PINNED = new Set(['name', 'address', 'diet', 'spice', 'party', 'budget', 'habit']);
const COUNTED = new Set(['party', 'budget', 'region', 'habit']);

export function emptyMemory() { return { v: 1, facts: [], updated_at: null }; }

/** Dedupe by key (newer wins; a repeated usual value counts up), opposites cancel, cap. */
export function mergeFacts(memory, facts, now = Date.now()) {
  const mem = memory && Array.isArray(memory.facts) ? memory : emptyMemory();
  const at = new Date(now).toISOString();
  const map = new Map(mem.facts.map(f => [f.k, { ...f }]));
  let changed = false;
  for (const f of facts || []) {
    if (!f || !f.k || piiLike(String(f.t || ''))) continue;
    const opp = OPPOSITE(f.k);
    if (opp && map.delete(opp)) changed = true;
    const cur = map.get(f.k);
    if (cur && String(cur.v) === String(f.v) && cur.t === f.t) {
      if (COUNTED.has(f.k)) { cur.n = (cur.n || 1) + 1; changed = true; }
      if (f.at && f.at > (cur.at || '')) cur.at = f.at;
      continue;
    }
    map.set(f.k, { k: f.k, v: f.v, t: f.t, src: f.src || 'chat', n: 1, at: f.at || at });
    changed = true;
  }
  let list = [...map.values()];
  if (list.length > MEMORY_MAX_FACTS) {
    const keep = list.filter(f => PINNED.has(f.k));
    const rest = list.filter(f => !PINNED.has(f.k)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    list = [...keep, ...rest.slice(0, Math.max(0, MEMORY_MAX_FACTS - keep.length))];
    changed = true;
  }
  return { ...mem, v: 1, facts: list, updated_at: changed ? at : mem.updated_at };
}

/** Liked / skipped / eaten dishes from the real feedback history (newest first). */
export function historyFacts(history = [], since = null) {
  const out = [];
  const seen = new Set();
  const counts = { liked: 0, skipped: 0, eaten: 0 };
  for (const h of history) {
    if (!h?.dish_id || !h.dish_name || (since && String(h.created_at) <= since)) continue; // cut-off is exclusive
    const k = h.action === 'liked' ? 'dish_liked' : h.action === 'skipped' ? 'dish_skipped' : h.action === 'eaten' ? 'dish_eaten' : null;
    if (!k || seen.has(`${k}:${h.dish_id}`) || counts[h.action] >= 6) continue;
    seen.add(`${k}:${h.dish_id}`);
    counts[h.action]++;
    const label = { dish_liked: 'Đã thích món', dish_skipped: 'Đã bỏ qua món', dish_eaten: 'Đã ăn gần đây' }[k];
    out.push({ k: `${k}:${h.dish_id}`, v: h.dish_id, t: `${label}: ${h.dish_name}`, src: 'history', at: h.created_at });
  }
  // Oldest first so the newest wins when a dish was both liked and later skipped.
  return out.reverse();
}

/** Soft preferences for the pipeline + templates. Allergies are never here. */
export function memoryPrefs(memory) {
  const facts = memory?.facts || [];
  const get = k => facts.find(f => f.k === k);
  return {
    name: get('name')?.v || null,
    address: get('address')?.v || null,
    party: Number.isFinite(Number(get('party')?.v)) ? Number(get('party').v) : null,
    budget: Number.isFinite(Number(get('budget')?.v)) ? Number(get('budget').v) : null,
    spice: get('spice') ? Number(get('spice').v) : null,
    diet: get('diet')?.v || null,
    habit: get('habit')?.v || null,
    region: get('region')?.v || null,
    likes: facts.filter(f => f.k.startsWith('like:')).map(f => norm(f.v)),
    dislikes: facts.filter(f => f.k.startsWith('dislike:')).map(f => norm(f.v)),
    liked_dish_ids: facts.filter(f => f.k.startsWith('dish_liked:')).map(f => f.v),
    skipped_dish_ids: facts.filter(f => f.k.startsWith('dish_skipped:')).map(f => f.v),
    place_ids: facts.filter(f => f.k.startsWith('place:')).map(f => f.v),
    notes: facts.filter(f => f.k.startsWith('note:')).map(f => f.t)
  };
}

const ORDER = ['address', 'diet', 'spice', 'party', 'budget', 'habit', 'region', 'note:', 'allergy_note:', 'like:', 'dislike:', 'place:', 'habit_', 'dish_liked:', 'dish_skipped:', 'dish_eaten:'];
const rank = k => { const i = ORDER.findIndex(p => k === p || (p.endsWith(':') || p.endsWith('_')) && k.startsWith(p)); return i < 0 ? 99 : i; };

/**
 * Compact text (≤1.5 KB). forLlm: no name (the reply uses {ten}); habit insights appended.
 */
export function memorySummary(memory, { forLlm = false, insights = null } = {}) {
  const facts = [...(memory?.facts || [])].filter(f => !(forLlm && f.k === 'name')).sort((a, b) => rank(a.k) - rank(b.k));
  const parts = facts.map(f => f.t + (f.n > 1 && COUNTED.has(f.k) ? ` (${f.n} lần)` : ''));
  if (insights?.lines?.length) parts.push(...insights.lines.map(l => `Thói quen: ${l}`));
  let s = '';
  for (const p of parts) {
    if ((s + '; ' + p).length > MEMORY_SUMMARY_MAX) break;
    s = s ? `${s}; ${p}` : p;
  }
  return s;
}

/** Public view for GET /chat/memory and the export. */
export function publicMemory(memory) {
  return (memory?.facts || []).sort((a, b) => rank(a.k) - rank(b.k)).map(f => ({ key: f.k, label: f.t, count: f.n || 1, source: f.src, updated_at: f.at }));
}

/** Facts the user said about themself (not usual party/budget from a request, not history). */
export const PERSONAL_KEY = k => ['name', 'address', 'spice', 'diet', 'habit'].includes(k) || /^(like|dislike|note|place|allergy_note):/.test(k);
/** "Không thích: hành" → "không thích hành" for an acknowledgement sentence. */
export function factPhrase(f) {
  if (f.k === 'name' || f.k === 'address') return null;
  if (f.k.startsWith('allergy_note:')) return `dị ứng ${f.v}`;
  const t = String(f.t || '').replace(/:\s*/, ' ');
  return t.charAt(0).toLowerCase() + t.slice(1);
}
