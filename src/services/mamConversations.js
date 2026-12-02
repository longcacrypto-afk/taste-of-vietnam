// =============================================================================
// Măm chat — multi-conversation storage (pure helpers + module_records access).
//
// Signed-in accounts: one module_records row per conversation
//   module 'M3', kind 'conversation', id M3-CONV-<12 hex>, owner = user,
//   data { title, title_source ('auto'|'user'|'none'), message_count, next_seq,
//          last_message_at, turns: [last MAX_TURNS LLM-context turns],
//          messages: [{seq, role ('user'|'assistant'), text (PII-redacted), images (count),
//                      kind, ai_label, ai_source, options[brief], quick_replies[],
//                      vision {type, items[names], summary} | null, dish_ref, suggestions[], at}] }
// No image, no base64, no data URL is ever stored (checked by sanitizeMessage).
// Kept: max MAX_CONVERSATIONS per user and MAX_AGE_DAYS since the last message
// (oldest pruned when a conversation is created and when the list is read).
// Guests: conversations live only in the browser (localStorage, max 10); the server keeps
// just the LLM context turns per local conversation id inside the chat_session row.
// =============================================================================
import crypto from 'node:crypto';
import { redactPii } from './mamAi.js';
import { redactName } from './mamMemory.js';

const num = (k, d) => { const v = Number(process.env[k]); return Number.isFinite(v) && v > 0 ? v : d; };
/** A new conversation starts on its own when the active one has been idle this long. */
export const idleMs = () => num('MAM_CONVERSATION_IDLE_HOURS', 6) * 3600000;
export const MAX_CONVERSATIONS = 50;
export const MAX_AGE_DAYS = 90;
export const GUEST_MAX_CONVERSATIONS = 10;
export const MAX_MESSAGES_PER_CONVERSATION = 400;
export const LIST_PAGE = 20;
export const MESSAGES_PAGE = 30;
export const TITLE_MAX = 40;
export const DEFAULT_TITLE = 'Cuộc trò chuyện mới';
const DAY = 86400000;

export const newConversationId = () => `M3-CONV-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
export const newGuestConversationId = () => `L-${crypto.randomBytes(6).toString('hex')}`;
export const isConversationId = id => typeof id === 'string' && /^M3-CONV-[0-9A-F]{12}$/.test(id);
export const isGuestConversationId = id => typeof id === 'string' && /^L-[a-z0-9]{6,24}$/i.test(id);

const VISION_TITLES = { ingredients: 'Ảnh nguyên liệu', fridge: 'Ảnh tủ lạnh', dish: 'Ảnh món ăn', menu: 'Ảnh thực đơn', receipt: 'Ảnh hoá đơn', other: 'Ảnh đã gửi' };

/** First user message → short title: PII and the name removed, ≤ TITLE_MAX chars at a word boundary. */
export function autoTitle(text, { visionType = null, images = 0 } = {}) {
  let t = redactPii(redactName(String(text || '')))
    .replace(/\[(email|sđt|số|tên)\]/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[<>{}\[\]`"\\]/g, ' ')
    .replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim()
    .replace(/^[,.;:!?\-–\s]+|[,;:\-–\s]+$/g, '');
  if (!t) return images > 0 ? (VISION_TITLES[visionType] || VISION_TITLES.other) : null;
  if (t.length > TITLE_MAX) {
    const cut = t.slice(0, TITLE_MAX);
    const sp = cut.lastIndexOf(' ');
    t = (sp >= 20 ? cut.slice(0, sp) : cut).replace(/[,.;:\-–\s]+$/, '') + '…';
  }
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function cleanTitle(raw) {
  const t = String(raw ?? '').replace(/[\u0000-\u001f<>{}`\\]/g, ' ').replace(/\s+/g, ' ').trim();
  return redactPii(t).slice(0, 60);
}

const lastAt = c => c.last_message_at || c.created_at;
/** Newest activity first (ties: id). */
export const byNewest = (a, b) => String(lastAt(b)).localeCompare(String(lastAt(a))) || String(b.id).localeCompare(String(a.id));
const cursorOf = c => `${lastAt(c)}|${c.id}`;

/** Public list row: no content. */
export const listRow = c => ({ id: c.id, title: c.title || DEFAULT_TITLE, title_source: c.title_source || 'none',
  updated_at: lastAt(c), created_at: c.created_at, message_count: c.message_count || 0 });

export function paginate(rows, cursor, limit = LIST_PAGE) {
  const sorted = [...rows].sort(byNewest);
  let start = 0;
  if (cursor) {
    const i = sorted.findIndex(c => cursorOf(c) === cursor);
    start = i >= 0 ? i + 1 : sorted.findIndex(c => cursorOf(c) < cursor);
    if (start < 0) start = sorted.length;
  }
  const page = sorted.slice(start, start + limit);
  return { items: page.map(listRow), next_cursor: start + limit < sorted.length && page.length ? cursorOf(page[page.length - 1]) : null, total: sorted.length };
}

/** Which conversations to delete so that, after `adding` new ones, the user keeps ≤ max and none older than maxAge. */
export function pruneList(rows, { now = Date.now(), adding = 0, max = MAX_CONVERSATIONS, maxAgeDays = MAX_AGE_DAYS } = {}) {
  const sorted = [...rows].sort(byNewest);
  const drop = new Set(sorted.filter(c => now - Date.parse(lastAt(c)) > maxAgeDays * DAY).map(c => c.id));
  const keep = sorted.filter(c => !drop.has(c.id));
  for (const c of keep.slice(Math.max(0, max - adding))) drop.add(c.id);
  return [...drop];
}

const IMAGEY = /data:image|base64,|\/9j\/|iVBORw0K/i;
const safeStr = (v, n) => { const s = String(v ?? ''); return IMAGEY.test(s) ? '' : s.slice(0, n); };

/** A message as stored: text redacted, never an image. */
export function sanitizeMessage(m) {
  const out = {
    role: m.role === 'user' ? 'user' : 'assistant',
    text: safeStr(redactPii(m.role === 'user' ? redactName(m.text || '') : m.text || ''), 900),
    images: Math.max(0, Math.min(3, Number(m.images) || 0)),
    kind: m.kind ? safeStr(m.kind, 30) : null,
    at: m.at || new Date().toISOString()
  };
  if (out.role === 'assistant') {
    out.ai_label = m.ai_label ? safeStr(m.ai_label, 40) : null;
    out.ai_source = m.ai_source === 'llm' ? 'llm' : m.ai_source === 'local' ? 'local' : null;
    out.options = (Array.isArray(m.options) ? m.options : []).slice(0, 3).map(o => ({ ...o, img_key: /^\d+$/.test(o?.img_key || '') ? o.img_key : null }));
    out.quick_replies = (Array.isArray(m.quick_replies) ? m.quick_replies : []).filter(c => c && c.label).slice(0, 4)
      .map(c => ({ label: safeStr(c.label, 60), query: c.query ? safeStr(c.query, 120) : null, action: c.action ? safeStr(c.action, 30) : null, dish_id: c.dish_id ? safeStr(c.dish_id, 32) : null }));
    const v = m.vision && typeof m.vision === 'object' && m.vision.type ? m.vision : null;
    out.vision = v ? { type: safeStr(v.type, 20), needs_confirm: v.needs_confirm === true,
      items: (v.items || []).slice(0, 30).map(i => ({ name_vi: safeStr(i.name_vi || i.name, 60), qty_estimate: Number.isFinite(Number(i.qty_estimate)) ? Number(i.qty_estimate) : null,
        unit: i.unit ? safeStr(i.unit, 20) : null, allergy: (i.allergy || []).slice(0, 3).map(a => safeStr(a, 30)), ...(i.maybe_empty === true ? { maybe_empty: true } : {}) })),
      summary: v.summary ? safeStr(v.summary, 200) : null } : null;
    out.dish_ref = m.dish_ref?.dish_id ? { dish_id: safeStr(m.dish_ref.dish_id, 32), dish_name: safeStr(m.dish_ref.dish_name, 80), img_key: /^\d+$/.test(m.dish_ref.img_key || '') ? m.dish_ref.img_key : null, has_recipe: m.dish_ref.has_recipe === true } : null;
    out.suggestions = (Array.isArray(m.suggestions) ? m.suggestions : []).slice(0, 5).map(s => ({ dish_id: safeStr(s.dish_id, 32), dish_name: safeStr(s.dish_name, 80),
      img_key: /^\d+$/.test(s.img_key || '') ? s.img_key : null, matched: (s.matched || []).slice(0, 10).map(x => safeStr(x, 40)), missing: (s.missing || []).slice(0, 6).map(x => safeStr(x, 40)),
      missing_count: Number(s.missing_count) || 0, prep_minutes: s.prep_minutes ?? null, has_recipe: s.has_recipe === true }));
  }
  return out;
}

/** Public message (what GET …/messages returns). */
export const publicMessage = m => ({ ...m, id: `${m.seq}` });

/** Messages page: latest `limit` before seq `before` (exclusive), chronological. */
export function messagesPage(messages, { before = null, limit = MESSAGES_PAGE } = {}) {
  const list = (messages || []).filter(m => before == null || m.seq < before);
  const page = list.slice(-limit);
  return { items: page.map(publicMessage), has_more: list.length > page.length, next_before: list.length > page.length && page.length ? page[0].seq : null };
}

// ── module_records access ───────────────────────────────────────────────────
export const listConversations = (ms, userId) => ms.list('M3', 'conversation', { ownerId: userId });

export async function getOwnConversation(ms, userId, id) {
  if (!userId || !isConversationId(id)) return null;
  const c = await ms.get(id);
  return c && c.module === 'M3' && c.kind === 'conversation' && c.owner_id === userId ? c : null;
}

export async function pruneConversations(ms, userId, { now = Date.now(), adding = 0 } = {}) {
  const ids = pruneList(await listConversations(ms, userId), { now, adding });
  for (const id of ids) await ms.remove(id);
  return ids;
}

export async function createConversation(ms, userId, { now = Date.now(), title = null } = {}) {
  const pruned = await pruneConversations(ms, userId, { now, adding: 1 });
  const at = new Date(now).toISOString();
  const t = title ? cleanTitle(title) : '';
  const row = await ms.insert({ module: 'M3', kind: 'conversation', id: newConversationId(), ownerId: userId,
    data: { title: t || null, title_source: t ? 'user' : 'none', message_count: 0, next_seq: 1, last_message_at: null, started_at: at, turns: [], messages: [] } });
  return { row, pruned };
}

/** Append messages (+ the new LLM context turns) and set the auto title once. */
export async function appendMessages(ms, convId, msgs, { turns, now = Date.now(), visionType = null } = {}) {
  return ms.update(convId, cur => {
    let seq = cur.next_seq || (cur.messages || []).length + 1;
    const add = msgs.map(m => ({ ...sanitizeMessage({ at: new Date(now).toISOString(), ...m }), seq: seq++ }));
    const messages = [...(cur.messages || []), ...add].slice(-MAX_MESSAGES_PER_CONVERSATION);
    const next = { ...cur, messages, next_seq: seq, message_count: (cur.message_count || 0) + add.length, last_message_at: add.at(-1)?.at || cur.last_message_at };
    if (turns) next.turns = turns;
    if (!cur.title || cur.title_source === 'none') {
      const first = msgs.find(m => m.role === 'user');
      const t = first ? autoTitle(first.text, { visionType, images: first.images }) : null;
      if (t) { next.title = t; next.title_source = 'auto'; }
    }
    return next;
  });
}

/** The conversation is idle (→ a new one starts) when its last message is older than idleMs(). */
export const isIdle = (conv, now = Date.now()) => Boolean(conv?.last_message_at) && now - Date.parse(conv.last_message_at) > idleMs();
