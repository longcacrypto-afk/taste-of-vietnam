/* <mam-chat> Măm chat thread — one conversation shared by the mobile M3-S04 screen and the
 * desktop Live App chat (#lpanel-chat). ChatGPT-like: every message kept in a scrollable
 * thread, typing indicator, retry on error, quick replies under the latest answer, option
 * cards inside Măm's bubble, photos (camera / gallery, ≤3, resized + re-encoded on the device).
 *
 *   MAM_CHAT.threadHtml(variant) / composerHtml(variant)   markup ('mobile' | 'desktop')
 *   MAM_CHAT.send(variant, {text})                        POST /api/v1/chat {query, images?}
 *   MAM_CHAT.newChat()                                    DELETE /api/v1/chat/session + local copy
 *   MAM_CHAT.hooks.reply / hooks.reset                    product_runtime keeps M3-S05 in sync
 * The thread is kept per account in localStorage (thumbnails only, never the photo sent) and
 * restored from GET /api/v1/chat/session when the device has none.
 * Pure helpers are in MAM_CHAT_CORE (unit-tested in tests/mam-chat-ui.test.js).
 */
(function () {
  "use strict";
  const g = typeof window !== "undefined" ? window : globalThis;
  const MAX_MSGS = 60, MAX_IMAGES = 3, MAX_SIDE = 1024, QUALITY = 0.8, THUMB_SIDE = 160, MAX_BYTES = 1.5 * 1024 * 1024;
  const CONSENT_KEY = "tov_mam_photo_consent";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let seq = 0;
  const uid = () => "m" + Date.now().toString(36) + (seq++).toString(36);
  const money = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v).toLocaleString("vi-VN") + "đ" : "");

  // ── pure core ──────────────────────────────────────────────────────────────
  /** Reply text → safe HTML: one <p> per line, "1) …" / "- …" runs become lists. */
  function formatReply(text) {
    const lines = String(text ?? "").replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
    let html = "", list = null;
    const close = () => { if (list) { html += `</${list}>`; list = null; } };
    for (const l of lines) {
      const num = l.match(/^(\d{1,2})[).]\s+(.*)$/), bul = l.match(/^[-•*]\s+(.*)$/);
      if (num) { if (list !== "ol") { close(); html += '<ol class="list-decimal pl-4 space-y-0.5">'; list = "ol"; } html += `<li>${esc(num[2])}</li>`; }
      else if (bul) { if (list !== "ul") { close(); html += '<ul class="list-disc pl-4 space-y-0.5">'; list = "ul"; } html += `<li>${esc(bul[1])}</li>`; }
      else { close(); html += `<p>${esc(l)}</p>`; }
    }
    close();
    return html;
  }
  /** Server option (or brief) → the fields a card shows. */
  function slimOption(o) {
    if (!o || typeof o !== "object") return null;
    return { dish_id: String(o.dish_id || ""), dish_name: String(o.dish_name || o.name || ""), img_key: /^\d+$/.test(o.img_key || "") ? o.img_key : null,
      place_id: o.place?.place_id ?? o.place_id ?? null, place_name: o.place?.place_name ?? o.place_name ?? null,
      distance_m: Number.isFinite(Number(o.place?.distance_m ?? o.distance_m)) && (o.place || o.place_name) ? Math.round(Number(o.place?.distance_m ?? o.distance_m)) : null,
      price_per_person_vnd: Number(o.price_per_person_vnd) || null, estimated_group_cost_vnd: Number(o.estimated_group_cost_vnd) || null,
      is_sponsored: o.is_sponsored === true, prep_minutes: Number.isFinite(Number(o.prep_minutes)) ? Number(o.prep_minutes) : null,
      liked: o.liked === true, eaten: o.eaten === true };
  }
  function createThread() { return { v: 1, msgs: [] }; }
  function appendUser(th, { text = "", images = [] } = {}) {
    const m = { id: uid(), role: "user", text: String(text || ""), images: images.slice(0, MAX_IMAGES), at: Date.now() };
    th.msgs.push(m);
    return m;
  }
  function appendPending(th) {
    const m = { id: uid(), role: "mam", status: "pending", text: "", at: Date.now() };
    th.msgs.push(m);
    return m;
  }
  const find = (th, id) => th.msgs.find((m) => m.id === id) || null;
  /** Fill a pending Măm message from an API answer (/chat or /chat/ingredients). */
  function resolve(th, id, d) {
    const m = find(th, id);
    if (!m) return null;
    const vision = d.vision && typeof d.vision === "object" ? d.vision : null;
    Object.assign(m, { status: "ok", text: String(d.reply || d.assistant_message || ""), kind: d.kind || null,
      ai_label: d.ai_label || null, ai_source: d.ai_source || null,
      options: (Array.isArray(d.options) ? d.options : []).map(slimOption).filter((o) => o && o.dish_id).slice(0, 3),
      quick_replies: (Array.isArray(d.quick_replies) ? d.quick_replies : []).filter((c) => c && c.label).slice(0, 4).map((c) => ({ label: String(c.label), query: c.query || null, action: c.action || null, dish_id: c.dish_id || null })),
      dish_ref: d.dish_ref && d.dish_ref.dish_id ? { dish_id: d.dish_ref.dish_id, dish_name: d.dish_ref.dish_name, img_key: d.dish_ref.img_key || null, has_recipe: d.dish_ref.has_recipe === true } : null,
      suggestions: Array.isArray(d.suggestions) ? d.suggestions.slice(0, 5).map((s) => ({ dish_id: s.dish_id, dish_name: s.dish_name, img_key: /^\d+$/.test(s.img_key || "") ? s.img_key : null,
        matched: (s.matched || []).length, total: (s.matched || []).length + (s.missing_count ?? (s.missing || []).length), missing: (s.missing || []).slice(0, 4), prep_minutes: s.prep_minutes ?? null, has_recipe: s.has_recipe === true })) : null,
      edit: vision && vision.needs_confirm ? { type: vision.type, confirmed: false, items: (vision.items || []).slice(0, 30).map((i) => ({ name: String(i.name_vi || i.name || ""), qty: i.qty_estimate ?? null, unit: i.unit || null, allergy: (i.allergy || []).slice(0, 3) })) } : null,
      retry: null, error: null });
    if (d.fridge_items) m.fridge = { items: d.fridge_items, saved: false, saving: false };
    return m;
  }
  function fail(th, id, error, retry) {
    const m = find(th, id);
    if (!m) return null;
    Object.assign(m, { status: "error", error: String(error || "Chưa gửi được"), retry: retry || null });
    return m;
  }
  /** The latest answered Măm message (its quick replies are the ones shown). */
  function latestReply(th) {
    for (let i = th.msgs.length - 1; i >= 0; i--) if (th.msgs[i].role === "mam") return th.msgs[i].status === "ok" ? th.msgs[i] : null;
    return null;
  }
  /** Device copy: last 60 messages, thumbnails only; a pending answer becomes retryable. */
  function serialize(th) {
    const msgs = th.msgs.slice(-MAX_MSGS).map((m) => {
      const c = { ...m };
      if (c.retry) c.retry = { text: c.retry.text || "", had_images: Boolean(c.retry.had_images || (c.retry.fulls || []).length) };
      if (c.status === "pending") { c.status = "error"; c.error = "Bị gián đoạn trước khi Măm trả lời"; c.retry = c.retry || { text: "", had_images: false }; }
      if (c.fridge) c.fridge = { ...c.fridge, saving: false };
      return c;
    });
    // a pending answer's question is the user message right before it
    msgs.forEach((m, i) => { if (m.status === "error" && m.retry && !m.retry.text && msgs[i - 1]?.role === "user") m.retry = { text: msgs[i - 1].text, had_images: (msgs[i - 1].images || []).length > 0 }; });
    return JSON.stringify({ v: 1, saved_at: Date.now(), msgs });
  }
  function deserialize(str) {
    try {
      const d = JSON.parse(str);
      if (!d || d.v !== 1 || !Array.isArray(d.msgs)) return null;
      return { v: 1, msgs: d.msgs.filter((m) => m && (m.role === "user" || m.role === "mam") && typeof m.id === "string").slice(-MAX_MSGS) };
    } catch (_) { return null; }
  }
  /** GET /chat/session turns → a thread (only turns with Măm's answer kept). */
  function fromSessionTurns(turns) {
    const th = createThread();
    for (const t of Array.isArray(turns) ? turns : []) {
      if (!t || !t.reply) continue;
      th.msgs.push({ id: uid(), role: "user", text: t.query === "[ảnh]" ? "" : String(t.query || ""), images: [], image_count: Number(t.images) || 0, at: Date.parse(t.at) || Date.now() });
      th.msgs.push({ id: uid(), role: "mam", status: "ok", text: String(t.reply), kind: t.kind || null, options: (t.options || []).map(slimOption).filter((o) => o && o.dish_id), quick_replies: [], restored: true, at: Date.parse(t.at) || Date.now() });
    }
    return th;
  }
  /** One thread per account: the token's subject (guest or user id). */
  function storageKey(token) {
    let sub = "anon";
    try {
      const p = String(token || "").split(".")[1];
      if (p) {
        const json = JSON.parse(typeof atob === "function" ? atob(p.replace(/-/g, "+").replace(/_/g, "/")) : Buffer.from(p, "base64url").toString("utf8"));
        if (json && json.sub) sub = String(json.sub).replace(/[^\w-]/g, "_").slice(0, 80);
      }
    } catch (_) {}
    return "tov_mam_thread_v1:" + sub;
  }
  function welcomeText(date = new Date()) {
    const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", hourCycle: "h23" }).format(date));
    const [hi, meal] = h >= 5 && h < 10 ? ["Chào buổi sáng", "bữa sáng"] : h >= 10 && h < 14 ? ["Chào buổi trưa", "bữa trưa"]
      : h >= 14 && h < 17 ? ["Chào buổi chiều", "bữa xế"] : h >= 17 && h < 22 ? ["Chào buổi tối", "bữa tối"] : ["Khuya rồi", "bữa khuya nhẹ"];
    return { hi, text: `Măm đây. ${meal.charAt(0).toUpperCase() + meal.slice(1)} nay bạn muốn ăn gì? Cho Măm biết mấy người ăn và ngân sách, hoặc chụp ảnh nguyên liệu để Măm gợi ý món nhé.` };
  }
  /** Contain the box inside max×max (never upscale). */
  function fitSize(w, h, max = MAX_SIDE) {
    const s = Math.min(1, max / Math.max(w, h));
    return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
  }
  const dataUrlBytes = (u) => { const b = String(u).split(",")[1] || ""; return Math.floor(b.length * 3 / 4) - (b.endsWith("==") ? 2 : b.endsWith("=") ? 1 : 0); };

  const core = { formatReply, slimOption, createThread, appendUser, appendPending, resolve, fail, latestReply, serialize, deserialize,
    fromSessionTurns, storageKey, welcomeText, fitSize, dataUrlBytes, esc, MAX_IMAGES, MAX_MSGS, MAX_BYTES };
  g.MAM_CHAT_CORE = core;
  if (typeof module === "object" && module && module.exports) module.exports = core;
  if (!g.document || typeof g.document.addEventListener !== "function") return;

  // ── browser runtime ────────────────────────────────────────────────────────
  const doc = g.document;
  const ls = {
    get(k) { try { return g.localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { g.localStorage.setItem(k, v); return true; } catch (_) { return false; } },
    del(k) { try { g.localStorage.removeItem(k); } catch (_) {} },
  };
  const S = { th: createThread(), key: null, loaded: false, loading: false, busy: false,
    drafts: { mobile: "", desktop: "" }, att: { mobile: [], desktop: [] }, menu: { mobile: false, desktop: false },
    consent: { mobile: false, desktop: false }, note: { mobile: "", desktop: "" }, pendingPick: { mobile: null, desktop: null } };
  const VARIANTS = ["mobile", "desktop"];
  const IDS = { mobile: "mam-chat-inp", desktop: "live-chat-input" };
  const hooks = { reply: [], reset: [] };
  const ICON = {
    plus: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    send: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>',
    camera: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    image: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>',
    newChat: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  };
  const mascot = (size) => (g.UI_KIT?.mascotSVG ? g.UI_KIT.mascotSVG("mam", size) : '<span class="text-lg">🧑‍🍳</span>');
  const isDesk = (v) => v === "desktop";

  // ── persistence ──
  const currentKey = () => storageKey(ls.get("tov_token"));
  function persist() {
    if (!S.key) return;
    let str = serialize(S.th);
    if (ls.set(S.key, str)) return;
    // quota: drop the oldest thumbnails first, then old messages
    const th = deserialize(str) || createThread();
    th.msgs.forEach((m) => { if (m.images?.length) { m.image_count = m.images.length; m.images = []; } });
    str = serialize(th);
    if (!ls.set(S.key, str)) ls.set(S.key, serialize({ msgs: th.msgs.slice(-20) }));
  }
  let loadPromise = null;
  function load() {
    const key = currentKey();
    if (S.loading && loadPromise) return loadPromise;
    if (S.loaded && S.key === key) return Promise.resolve();
    return (loadPromise = doLoad(key));
  }
  async function doLoad(key) {
    S.loading = true; S.key = key;
    const saved = deserialize(ls.get(key) || "");
    if (saved && saved.msgs.length) S.th = saved;
    else {
      S.th = createThread();
      try {
        const r = await fetch("/api/v1/chat/session");
        const d = r.ok ? await r.json() : null;
        if (d && Array.isArray(d.turns) && S.th.msgs.length === 0) S.th = fromSessionTurns(d.turns);
        S.key = currentKey(); // a guest token may have been issued by that call
      } catch (_) {}
    }
    S.loaded = true; S.loading = false;
    refresh();
  }

  // ── markup ──
  const pill = (m) => m.ai_label ? `<span class="px-1.5 py-0.5 rounded-full text-[9px] font-bold ${m.ai_source === "llm" ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#F1F5F9] text-[#64748B]"}">${esc(m.ai_label)}</span>` : "";
  const btn = (act, label, id, arg2, cls) => `<button type="button" data-mam-act="${act}" data-arg="${esc(id)}"${arg2 != null ? ` data-arg2="${esc(arg2)}"` : ""} class="${cls}">${label}</button>`;
  const smallBtn = "px-2 py-1 rounded-lg border border-[#E2E8F0] bg-white text-[10px] font-bold text-[#334155] hover:border-[#FBBF24] disabled:opacity-50";
  // img[data-img="034"] is styled as the 36px logo by the original stylesheet: use src for that one.
  const thumb = (key, cls) => key === "034" && g.CHATGPT_IMAGES?.[key] ? `<img src="${g.CHATGPT_IMAGES[key]}" alt="" class="${cls} object-cover shrink-0 bg-[#FEF3C7]">`
    : key ? `<img data-img="${esc(key)}" alt="" class="${cls} object-cover shrink-0 bg-[#FEF3C7]">` : `<div class="${cls} shrink-0 bg-[#FEF3C7] flex items-center justify-center text-base" aria-hidden="true">🍲</div>`;

  function optionCard(m, o) {
    const where = o.place_name ? esc(o.place_name) + (o.distance_m != null ? ` · ${o.distance_m < 1000 ? o.distance_m + "m" : (o.distance_m / 1000).toFixed(1).replace(".", ",") + "km"}` : "")
      : "Tự nấu" + (o.prep_minutes ? ` · ${o.prep_minutes} phút` : "");
    const price = money(o.price_per_person_vnd) ? `${money(o.price_per_person_vnd)}/người${money(o.estimated_group_cost_vnd) ? ` · tổng ~${money(o.estimated_group_cost_vnd)}` : ""}` : "";
    return `<div data-mam-option="${esc(o.dish_id)}" class="bg-white p-2 rounded-2xl border border-[#F1F5F9] shadow-sm space-y-1.5">
      <button type="button" data-mam-act="open" data-arg="${esc(o.dish_id)}" data-arg2="${esc(o.place_id || "")}" class="w-full flex items-center gap-2.5 text-left">
        ${thumb(o.img_key, "w-12 h-12 rounded-xl")}
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-1"><span class="font-extrabold text-[11px] text-[#0F172A] truncate">${esc(o.dish_name)}</span>${o.is_sponsored ? '<span class="shrink-0 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#FFEDD5] text-[#C2410C]">Tài trợ</span>' : ""}</div>
          <div class="text-[10px] text-[#64748B] truncate">${where}</div>
          ${price ? `<div class="text-[10px] font-bold text-[#B45309]">${price}</div>` : ""}
        </div>
      </button>
      <div class="flex gap-1">
        ${btn("like", o.liked ? "♥ Đã thích" : "♡ Thích", m.id, o.dish_id, smallBtn)}
        ${btn("swap", "↻ Đổi món", m.id, o.dish_id, smallBtn)}
        ${btn("eaten", o.eaten ? "✓ Đã ghi" : "✓ Đã ăn", m.id, o.dish_id, smallBtn)}
      </div>
    </div>`;
  }
  function suggestionCard(m, s) {
    return `<button type="button" data-mam-act="recipe" data-arg="${esc(s.dish_id)}" class="w-full bg-white p-2 rounded-2xl border border-[#F1F5F9] shadow-sm flex items-center gap-2.5 text-left hover:border-[#FBBF24]">
      ${thumb(s.img_key, "w-12 h-12 rounded-xl")}
      <div class="flex-1 min-w-0">
        <div class="font-extrabold text-[11px] text-[#0F172A] truncate">${esc(s.dish_name)}</div>
        <div class="text-[10px] text-[#15803D] font-bold">Có ${s.matched}/${s.total} nguyên liệu${s.prep_minutes ? ` · ${s.prep_minutes} phút` : ""}</div>
        ${s.missing.length ? `<div class="text-[10px] text-[#64748B] truncate">thiếu: ${esc(s.missing.join(", "))}</div>` : '<div class="text-[10px] text-[#64748B]">đủ nguyên liệu</div>'}
      </div>
    </button>`;
  }
  function editBlock(m) {
    const e = m.edit;
    const chips = e.items.map((it, i) => `<span class="inline-flex items-center gap-1 pl-2 pr-1 py-1 rounded-full ${it.allergy?.length ? "bg-[#FFF1F2] border-[#FDA4AF]" : "bg-white border-[#E2E8F0]"} border text-[10px] font-bold text-[#1E293B]">${it.allergy?.length ? '<span title="Trùng dị ứng trong hồ sơ">⚠️</span>' : ""}${esc(it.name)}${it.qty ? ` <span class="font-normal text-[#64748B]">· ${esc(it.qty)}${it.unit ? " " + esc(it.unit) : ""}</span>` : ""}${e.confirmed ? "" : `<button type="button" data-mam-act="edit-rm" data-arg="${esc(m.id)}" data-arg2="${i}" aria-label="Bỏ ${esc(it.name)}" class="w-4 h-4 rounded-full text-[#64748B] hover:bg-[#F1F5F9] leading-none">✕</button>`}</span>`).join("");
    if (e.confirmed) return `<div class="flex flex-wrap gap-1">${chips}</div><div class="text-[10px] font-bold text-[#15803D]">✓ Đã xác nhận ${e.items.length} nguyên liệu</div>`;
    return `<div class="space-y-1.5" data-mam-edit="${esc(m.id)}">
      <div class="flex flex-wrap gap-1">${chips || '<span class="text-[10px] text-[#64748B]">Chưa có nguyên liệu nào.</span>'}</div>
      <div class="flex gap-1"><input type="text" data-mam-edit-add="${esc(m.id)}" maxlength="40" placeholder="Thêm nguyên liệu…" aria-label="Thêm nguyên liệu" class="flex-1 min-w-0 px-2 py-1 rounded-lg border border-[#E2E8F0] bg-white text-[11px] focus:outline-none focus:border-[#FBBF24]">${btn("edit-add", "Thêm", m.id, null, smallBtn)}</div>
      <button type="button" data-mam-act="confirm" data-arg="${esc(m.id)}" ${e.items.length ? "" : "disabled"} class="w-full py-1.5 rounded-xl bg-[#FBBF24] text-[#0F172A] text-[11px] font-extrabold disabled:opacity-50">Xác nhận${e.items.length ? ` (${e.items.length})` : ""}</button>
    </div>`;
  }
  function fridgeBlock(m) {
    const f = m.fridge;
    if (f.saved) return `<div class="flex items-center justify-between gap-2 text-[10px] font-bold text-[#15803D]"><span>✓ Đã lưu ${f.count} nguyên liệu vào tủ lạnh</span>${btn("open-fridge", "Xem tủ lạnh →", m.id, null, "text-[#B45309] font-extrabold")}</div>`;
    return `${btn("save-fridge", f.saving ? "Đang lưu…" : `🧊 Lưu ${f.items.length} nguyên liệu vào tủ lạnh`, m.id, null, "w-full py-1.5 rounded-xl border border-[#FBBF24] bg-[#FEF9C3] text-[11px] font-extrabold text-[#0F172A] disabled:opacity-50")}${f.error ? `<div role="alert" class="text-[10px] text-[#BE123C]">${esc(f.error)}</div>` : ""}`;
  }
  function mamBody(m, v) {
    if (m.status === "pending") return `<div class="flex items-center gap-2 text-[#64748B]" role="status"><span class="mam-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>Măm đang soạn…</span></div>`;
    if (m.status === "error") {
      const canRetry = m.retry && (m.retry.text || (m.retry.fulls || []).length);
      return `<div role="alert" class="space-y-1.5"><p class="text-[#BE123C] font-semibold">${esc(m.error || "Chưa gửi được")}</p>${m.retry?.had_images && !(m.retry.fulls || []).length ? '<p class="text-[10px] text-[#64748B]">Ảnh không còn trên trang này, bạn chọn lại ảnh nhé.</p>' : ""}${canRetry ? btn("retry", "↻ Thử lại", m.id, null, "px-3 py-1 rounded-lg bg-[#FBBF24] text-[#0F172A] text-[10px] font-extrabold") : ""}</div>`;
    }
    const head = `<div class="flex items-center gap-1.5"><span class="font-extrabold ${isDesk(v) ? "text-[11px]" : "text-xs"}">Măm</span>${pill(m)}</div>`;
    const opts = (m.options || []).length ? `<div class="space-y-1.5 pt-1">${m.options.map((o) => optionCard(m, o)).join("")}${isDesk(v) ? "" : `<button type="button" data-mam-act="all" class="text-[10px] font-bold text-[#64748B]">Xem tất cả phương án →</button>`}</div>` : "";
    const sugg = (m.suggestions || []).length ? `<div class="space-y-1.5 pt-1">${m.suggestions.map((s) => suggestionCard(m, s)).join("")}</div>` : "";
    const dish = m.dish_ref?.has_recipe && !(m.quick_replies || []).some((c) => c.action === "open_dish") ? btn("recipe", `Xem công thức ${esc(m.dish_ref.dish_name)} →`, m.dish_ref.dish_id, null, "text-[10px] font-extrabold text-[#B45309]") : "";
    // The cards already show the options: drop the reply's "1) <dish> tại …" lines that name one.
    const names = [...(m.options || []), ...(m.suggestions || [])].map((o) => String(o.dish_name || "").toLowerCase()).filter(Boolean);
    const text = names.length ? String(m.text || "").split("\n").filter((l) => !(/^\s*\d{1,2}[).]\s/.test(l) && names.some((n) => l.toLowerCase().includes(n)))).join("\n") : m.text;
    return `${head}<div class="space-y-1">${formatReply(text)}</div>${m.edit ? editBlock(m) : ""}${opts}${sugg}${m.fridge ? fridgeBlock(m) : ""}${dish}`;
  }
  function userBubble(m, v) {
    const imgs = (m.images || []).length ? `<div class="flex gap-1 justify-end flex-wrap">${m.images.map((src) => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(src) ? `<img src="${src}" alt="Ảnh đã gửi" class="w-20 h-20 rounded-xl object-cover border border-white/40">` : "").join("")}</div>`
      : m.image_count ? `<div class="text-[10px] opacity-80">📷 ${m.image_count} ảnh</div>` : "";
    const txt = m.text ? `<div class="whitespace-pre-wrap break-words">${esc(m.text)}</div>` : "";
    const cls = isDesk(v) ? "bg-[#18181B] text-white p-3 rounded-2xl rounded-br-sm max-w-lg text-xs shadow-sm space-y-1.5" : "bg-[#FEF3C7] border border-[#FDE68A] text-[#0F172A] px-3 py-2 rounded-2xl rounded-br-sm max-w-[80%] text-[11px] leading-relaxed space-y-1.5";
    return `<div class="flex justify-end" data-mam-msg="${esc(m.id)}"><div class="${cls}">${imgs}${txt}</div></div>`;
  }
  function mamBubble(m, v) {
    const err = m.status === "error";
    if (isDesk(v)) return `<div class="flex items-start gap-3" data-mam-msg="${esc(m.id)}"><div class="w-9 h-9 rounded-xl bg-[#FBBF24] text-[#0F172A] font-extrabold flex items-center justify-center shrink-0 text-[10px] leading-none" aria-hidden="true">Măm</div><div class="bg-[var(--bg-card)] border ${err ? "border-[#FDA4AF]" : "border-[var(--border-subtle)]"} p-3.5 rounded-2xl rounded-tl-sm max-w-lg text-xs space-y-2 shadow-sm text-[var(--text-main)]">${mamBody(m, v)}</div></div>`;
    return `<div class="flex items-end gap-1.5" data-mam-msg="${esc(m.id)}"><div class="shrink-0 w-8 -mb-1" aria-hidden="true">${mascot("w-8 h-9")}</div><div class="max-w-[86%] min-w-0 ${err ? "bg-[#FFF1F2] border-[#FDA4AF]" : "bg-[#EFF6FF] border-[#DBEAFE]"} border rounded-2xl rounded-bl-sm p-3 text-[11px] text-[#1E293B] leading-relaxed shadow-sm space-y-2">${mamBody(m, v)}</div></div>`;
  }
  function chipsRow(m, v) {
    const qr = m?.quick_replies || [];
    if (!qr.length) return "";
    const cls = isDesk(v) ? "px-2.5 py-1 rounded-xl bg-[#FBBF24]/20 hover:bg-[#FBBF24]/40 text-[11px] font-bold whitespace-nowrap" : "px-3 py-1.5 rounded-full border border-[#FBBF24] text-[10px] font-bold text-[#1E293B] bg-[#FEF9C3]";
    return `<div data-mam-qr class="flex flex-wrap gap-1.5 ${isDesk(v) ? "pl-12" : "pl-9"}">${qr.map((c, i) => `<button type="button" data-mam-act="qr" data-arg="${esc(m.id)}" data-arg2="${i}" class="${cls}">${esc(c.label)}</button>`).join("")}</div>`;
  }
  function welcomeHtml(v) {
    const w = welcomeText();
    if (isDesk(v)) return `<div class="flex items-start gap-3"><div class="w-9 h-9 rounded-xl bg-[#FBBF24] text-[#0F172A] font-extrabold flex items-center justify-center shrink-0 text-[10px] leading-none" aria-hidden="true">Măm</div><div class="bg-[var(--bg-card)] border border-[var(--border-subtle)] p-3.5 rounded-2xl rounded-tl-sm max-w-lg text-xs space-y-1.5 shadow-sm"><p data-mam-welcome class="font-medium text-[var(--text-main)]">${esc(w.hi)}! ${esc(w.text)}</p></div></div>`;
    const starters = S.th.msgs.length ? "" : `<div class="flex flex-wrap gap-1.5 justify-center pt-1">
        <button type="button" data-mam-act="ask" data-arg="Tối nay 4 người ngân sách 300k có trẻ nhỏ" class="px-3 py-1.5 rounded-full border border-[#E2E8F0] hover:border-[#FBBF24] text-[10px] font-bold text-[#1E293B] bg-white">4 người 300k</button>
        <button type="button" data-mam-act="go" data-arg="M3-S03" class="px-3 py-1.5 rounded-full border border-[#E2E8F0] hover:border-[#FBBF24] text-[10px] font-bold text-[#1E293B] bg-white">Quay món ngẫu nhiên</button>
        <button type="button" data-mam-act="ask" data-arg="Món chay thanh đạm" class="px-3 py-1.5 rounded-full border border-[#E2E8F0] hover:border-[#22C55E] text-[10px] font-bold text-[#15803D] bg-white">🌿 Món Healthy</button>
        <button type="button" data-mam-act="attach" data-v="mobile" class="px-3 py-1.5 rounded-full border border-[#E2E8F0] hover:border-[#FBBF24] text-[10px] font-bold text-[#1E293B] bg-white">📷 Chụp nguyên liệu</button>
      </div>`;
    return `<div class="flex items-center gap-2"><div class="shrink-0 -ml-1" aria-hidden="true">${mascot("w-16 h-20")}</div><div class="flex-1 bg-[#EFF6FF] border border-[#DBEAFE] rounded-2xl rounded-bl-sm p-3 text-[11px] text-[#1E293B] leading-relaxed shadow-sm"><div class="font-extrabold text-xs mb-0.5">${esc(w.hi)}! 👋</div><span data-mam-welcome>${esc(w.text)}</span></div></div>${starters}`;
  }
  function threadInner(v) {
    const last = latestReply(S.th);
    return welcomeHtml(v) + S.th.msgs.map((m) => (m.role === "user" ? userBubble(m, v) : mamBubble(m, v)) + (m === last ? chipsRow(m, v) : "")).join("");
  }
  function threadHtml(v = "mobile") {
    return `<div data-mam-thread="${v}" role="log" aria-live="polite" aria-label="Cuộc trò chuyện với Măm" class="flex-1 space-y-3 pb-1">${threadInner(v)}</div>`;
  }
  function trayHtml(v) {
    let h = "";
    if (S.consent[v]) h += `<div role="dialog" aria-label="Đồng ý gửi ảnh" class="mb-2 p-3 rounded-2xl bg-[#FEF9C3] border border-[#FDE68A] text-[11px] text-[#334155] space-y-2">
        <div><b>Gửi ảnh cho Măm?</b> Ảnh chỉ dùng để nhận diện món / nguyên liệu: được thu nhỏ và xoá thông tin vị trí trên máy bạn, gửi tới nhà cung cấp AI để nhận diện và <b>không lưu trên máy chủ</b>. Tránh chụp mặt người hoặc giấy tờ.</div>
        <div class="flex gap-2"><button type="button" data-mam-act="consent-yes" data-v="${v}" class="px-3 py-1 rounded-lg bg-[#FBBF24] text-[#0F172A] font-extrabold">Đồng ý</button><button type="button" data-mam-act="consent-no" data-v="${v}" class="px-3 py-1 rounded-lg border border-[#E2E8F0] bg-white font-bold">Để sau</button></div>
      </div>`;
    if (S.menu[v]) h += `<div role="menu" class="mb-2 flex gap-2">
        <button type="button" role="menuitem" data-mam-act="pick" data-arg="camera" data-v="${v}" class="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white border border-[#E2E8F0] text-[11px] font-bold text-[#0F172A] hover:border-[#FBBF24]">${ICON.camera} Chụp ảnh</button>
        <button type="button" role="menuitem" data-mam-act="pick" data-arg="gallery" data-v="${v}" class="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white border border-[#E2E8F0] text-[11px] font-bold text-[#0F172A] hover:border-[#FBBF24]">${ICON.image} Chọn ảnh</button>
      </div>`;
    if (S.att[v].length) h += `<div class="mb-2 flex gap-2" aria-label="Ảnh sẽ gửi">${S.att[v].map((a) => `<div class="relative"><img src="${a.thumb}" alt="Ảnh đính kèm" class="w-14 h-14 rounded-xl object-cover border border-[#E2E8F0]"><button type="button" data-mam-act="rm-att" data-arg="${esc(a.id)}" data-v="${v}" aria-label="Bỏ ảnh" class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#0F172A] text-white text-[10px] leading-none">✕</button></div>`).join("")}${S.att[v].length < MAX_IMAGES ? `<button type="button" data-mam-act="pick" data-arg="gallery" data-v="${v}" aria-label="Thêm ảnh" class="w-14 h-14 rounded-xl border border-dashed border-[#CBD5E1] text-[#64748B] flex items-center justify-center">${ICON.plus}</button>` : ""}</div>`;
    if (S.note[v]) h += `<div role="status" class="mb-1.5 text-[10px] text-[#BE123C]">${esc(S.note[v])}</div>`;
    return h;
  }
  const canSend = (v) => !S.busy && (S.drafts[v].trim().length > 0 || S.att[v].length > 0);
  function composerHtml(v = "mobile") {
    const desk = isDesk(v);
    const wrap = desk ? "p-3 bg-[var(--bg-card)] border-t border-[var(--border-subtle)]" : "sticky bottom-0 z-10 bg-white pt-2 pb-1";
    const bar = desk ? "flex items-end gap-2 px-2 py-1.5 rounded-2xl bg-[var(--bg-elevated)] border border-transparent focus-within:border-[#FBBF24]" : "flex items-end gap-1.5 px-1.5 py-1.5 rounded-3xl bg-[#F8FAFC] border border-[#E2E8F0] shadow-inner focus-within:border-[#FBBF24]";
    return `<div data-mam-composer="${v}" class="${wrap}">
      <div data-mam-tray="${v}">${trayHtml(v)}</div>
      <div class="${bar}">
        <button type="button" data-mam-act="attach" data-v="${v}" aria-label="Đính kèm ảnh" aria-haspopup="menu" title="Chụp hoặc chọn ảnh" class="w-8 h-8 shrink-0 rounded-full bg-white border border-[#E2E8F0] text-[#334155] flex items-center justify-center hover:border-[#FBBF24]">${ICON.plus}</button>
        <textarea id="${IDS[v]}" data-mam-input="${v}" name="chat-message" rows="1" maxlength="500" enterkeyhint="send" aria-label="Tin nhắn cho Măm" placeholder="${desk ? "Nhắn Măm (VD: Gợi ý món ít cay cho 2 người)… Enter để gửi, Shift+Enter xuống dòng" : "Hỏi Măm bất cứ điều gì..."}" style="outline:none;box-shadow:none" class="flex-1 min-w-0 resize-none bg-transparent border-0 ${desk ? "text-xs" : "text-[12px]"} leading-5 py-1.5 px-1 max-h-32 text-[#0F172A] focus:outline-none">${esc(S.drafts[v])}</textarea>
        <button type="button" data-mam-act="send" data-v="${v}" aria-label="Gửi" title="Gửi" ${canSend(v) ? "" : "disabled"} class="w-8 h-8 shrink-0 rounded-full ${desk ? "bg-[#FBBF24] text-[#0F172A]" : "bg-[#22C55E] text-white"} flex items-center justify-center shadow disabled:opacity-40 disabled:shadow-none">${ICON.send}</button>
      </div>
      <input type="file" accept="image/*" capture="environment" data-mam-file="camera" data-v="${v}" class="hidden" tabindex="-1" aria-hidden="true">
      <input type="file" accept="image/*" multiple data-mam-file="gallery" data-v="${v}" class="hidden" tabindex="-1" aria-hidden="true">
    </div>`;
  }

  // ── DOM refresh (never touches the textarea's text) ──
  function scrollParent(el) {
    for (let n = el; n && n !== doc.body; n = n.parentElement) {
      const oy = g.getComputedStyle(n).overflowY;
      if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight) return n;
    }
    return doc.scrollingElement || doc.documentElement;
  }
  function toBottom(el) {
    const run = () => { const p = scrollParent(el); p.scrollTop = p.scrollHeight; };
    run(); g.requestAnimationFrame?.(run);
  }
  function hydrate(el) { if (typeof g.hydrateImages === "function") { try { g.hydrateImages(el); } catch (_) {} } }
  function refresh({ scroll = true } = {}) {
    doc.querySelectorAll("[data-mam-thread]").forEach((el) => {
      const v = el.getAttribute("data-mam-thread");
      el.innerHTML = threadInner(v);
      hydrate(el);
      if (scroll) toBottom(el);
    });
    doc.querySelectorAll("[data-mam-tray]").forEach((el) => { el.innerHTML = trayHtml(el.getAttribute("data-mam-tray")); });
    syncSend();
    const last = latestReply(S.th);
    const badge = doc.querySelector("#lpanel-chat [data-ai-label]");
    if (badge && last?.ai_label) badge.textContent = last.ai_label;
  }
  function syncSend() {
    doc.querySelectorAll('[data-mam-act="send"]').forEach((b) => { b.disabled = !canSend(b.getAttribute("data-v")); });
  }
  function autosize(t) { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 128) + "px"; }
  const input = (v) => doc.querySelector(`[data-mam-input="${v}"]`);

  // ── network ──
  async function postJson(url, body) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, d };
  }
  async function request(pend, payload) {
    S.busy = true; refresh(); persist();
    try {
      const body = {};
      if (payload.text) body.query = payload.text;
      if ((payload.fulls || []).length) body.images = payload.fulls;
      const { ok, status, d } = await postJson("/api/v1/chat", body);
      if (d && (d.reply || d.assistant_message) && (ok || d.kind)) {
        resolve(S.th, pend.id, d);
        hooks.reply.forEach((f) => { try { f(d, payload); } catch (_) {} });
      } else {
        const msg = d?.error ? `Chưa gửi được: ${d.error}` : status >= 500 ? "Máy chủ đang bận, Măm chưa trả lời được." : "Chưa gửi được tin nhắn.";
        fail(S.th, pend.id, msg, status === 413 || status === 415 ? null : { text: payload.text, fulls: payload.fulls || [] });
      }
    } catch (_) {
      fail(S.th, pend.id, "Mất kết nối, tin nhắn chưa tới Măm.", { text: payload.text, fulls: payload.fulls || [] });
    } finally {
      S.busy = false; refresh(); persist();
    }
  }
  async function send(v = "mobile", opts = {}) {
    if (!S.loaded) await load();
    if (S.busy) return;
    const t = input(v);
    const text = String(opts.text ?? (t ? t.value : S.drafts[v]) ?? "").trim().slice(0, 500);
    const atts = opts.text != null ? [] : S.att[v].slice();
    if (!text && !atts.length) return;
    appendUser(S.th, { text, images: atts.map((a) => a.thumb) });
    const pend = appendPending(S.th);
    if (opts.text == null) { S.drafts[v] = ""; S.att[v] = []; S.menu[v] = false; S.note[v] = ""; if (t) { t.value = ""; autosize(t); } }
    await request(pend, { text, fulls: atts.map((a) => a.full) });
    const t2 = input(v);
    if (t2 && opts.focus !== false && doc.activeElement !== t2 && !g.matchMedia?.("(pointer: coarse)").matches) t2.focus();
  }
  async function retry(id) {
    const m = S.th.msgs.find((x) => x.id === id);
    if (!m || m.status !== "error" || S.busy || !m.retry) return;
    const payload = { text: m.retry.text || "", fulls: m.retry.fulls || [] };
    if (!payload.text && !payload.fulls.length) return;
    Object.assign(m, { status: "pending", error: null });
    await request(m, payload);
  }
  async function newChat() {
    try { await fetch("/api/v1/chat/session", { method: "DELETE" }); } catch (_) {}
    S.th = createThread();
    if (S.key) ls.del(S.key);
    VARIANTS.forEach((v) => { S.att[v] = []; S.menu[v] = false; S.consent[v] = false; S.note[v] = ""; });
    hooks.reset.forEach((f) => { try { f(); } catch (_) {} });
    refresh();
  }

  // ── photos ──
  const hasConsent = () => Boolean(ls.get(CONSENT_KEY));
  function decode(file) {
    if (typeof g.createImageBitmap === "function") return g.createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => g.createImageBitmap(file));
    return new Promise((res, rej) => { const u = URL.createObjectURL(file); const im = new Image(); im.onload = () => { res(im); URL.revokeObjectURL(u); }; im.onerror = () => { rej(new Error("decode")); URL.revokeObjectURL(u); }; im.src = u; });
  }
  function encode(src, max, q) {
    const { w, h } = fitSize(src.width, src.height, max);
    const c = doc.createElement("canvas");
    c.width = w; c.height = h;
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
    x.drawImage(src, 0, 0, w, h);
    return c.toDataURL("image/jpeg", q); // re-encoded: no EXIF / GPS survives
  }
  /** File → { full ≤1024px JPEG ~0.8 (≤1.5 MB), thumb 160px } — all on the device. */
  async function processFile(file) {
    if (!file || !/^image\//.test(file.type || "image/")) throw new Error("type");
    const img = await decode(file);
    let full = encode(img, MAX_SIDE, QUALITY);
    if (dataUrlBytes(full) > MAX_BYTES) full = encode(img, MAX_SIDE, 0.6);
    if (dataUrlBytes(full) > MAX_BYTES) full = encode(img, 768, 0.6);
    const thumb = encode(img, THUMB_SIDE, 0.7);
    img.close?.();
    return { id: uid(), full, thumb };
  }
  async function addFiles(v, files) {
    S.note[v] = "";
    const room = MAX_IMAGES - S.att[v].length;
    const list = [...files].slice(0, Math.max(0, room));
    if (files.length > room) S.note[v] = `Mỗi tin nhắn tối đa ${MAX_IMAGES} ảnh.`;
    for (const f of list) {
      try { S.att[v].push(await processFile(f)); } catch (_) { S.note[v] = "Không đọc được một ảnh (chỉ nhận JPG, PNG, WebP, HEIC từ máy ảnh)."; }
    }
    S.menu[v] = false;
    refresh({ scroll: false });
    const t = input(v);
    if (t) t.focus();
  }

  // ── card actions ──
  const optionOf = (msgId, dishId) => S.th.msgs.find((m) => m.id === msgId)?.options?.find((o) => o.dish_id === dishId) || null;
  async function feedback(msgId, dishId, action) {
    const o = optionOf(msgId, dishId);
    if (!o) return;
    const flag = action === "liked" ? "liked" : "eaten";
    if (o[flag]) return;
    o[flag] = true; refresh({ scroll: false }); persist();
    try {
      const r = await postJson("/api/v1/suggestions/feedback", { dish_id: dishId, action, ...(o.place_id ? { place_id: o.place_id } : {}) });
      if (!r.ok) throw new Error();
    } catch (_) { o[flag] = false; refresh({ scroll: false }); persist(); g.alert?.("Chưa ghi được. Kiểm tra mạng rồi thử lại."); }
  }
  function openDish(v, dishId, placeId) {
    if (isDesk(v) && typeof g.openLiveRecipe === "function") return g.openLiveRecipe(dishId);
    if (!g.P2) return;
    if (placeId) { g.P2.dish(dishId, "M4-S03"); g.P2.place(placeId); } else g.P2.dish(dishId, "M2-S06");
  }
  function openRecipe(v, dishId) {
    if (isDesk(v) && typeof g.openLiveRecipe === "function") return g.openLiveRecipe(dishId);
    g.P2?.dish(dishId, "M2-S04");
  }
  async function confirmItems(v, msgId) {
    const m = S.th.msgs.find((x) => x.id === msgId);
    if (!m?.edit || m.edit.confirmed || !m.edit.items.length || S.busy) return;
    m.edit.confirmed = true;
    const items = m.edit.items.map((i) => ({ ...i }));
    const pend = appendPending(S.th);
    S.busy = true; refresh(); persist();
    try {
      const { ok, d } = await postJson("/api/v1/chat/ingredients", { items: items.map((i) => i.name) });
      if (!ok || !d?.reply) throw new Error(d?.error || "");
      resolve(S.th, pend.id, { ...d, fridge_items: items });
    } catch (e) {
      m.edit.confirmed = false;
      fail(S.th, pend.id, e.message ? `Chưa gợi ý được: ${e.message}` : "Chưa gợi ý được món. Kiểm tra mạng rồi thử lại.", null);
    } finally { S.busy = false; refresh(); persist(); }
  }
  async function saveFridge(msgId) {
    const m = S.th.msgs.find((x) => x.id === msgId);
    const f = m?.fridge;
    if (!f || f.saved || f.saving) return;
    f.saving = true; f.error = null; refresh({ scroll: false });
    let n = 0;
    for (const it of f.items) {
      try {
        const qty = Number(it.qty) > 0 ? Number(it.qty) : 1;
        const r = await postJson("/api/v1/fridge/inventory", { name: it.name, quantity: qty, unit: it.unit || "phần", compartment: "chill" });
        if (r.ok) n++;
      } catch (_) {}
    }
    f.saving = false;
    if (n) { f.saved = true; f.count = n; } else f.error = "Chưa lưu được vào tủ lạnh. Kiểm tra mạng rồi thử lại.";
    refresh({ scroll: false }); persist();
  }
  async function showMemory() {
    const pend = appendPending(S.th);
    refresh();
    try {
      const r = await fetch("/api/v1/chat/memory");
      const d = await r.json();
      if (!r.ok) throw new Error();
      const items = [...(d.facts || []).map((f) => f.label), ...(d.habit_lines || [])];
      resolve(S.th, pend.id, { reply: items.length ? "Măm đang nhớ về bạn:\n" + items.map((t) => "- " + t).join("\n") + (d.note ? "\n" + d.note : "") : d.note || "Măm chưa ghi nhớ gì về bạn. Cứ kể Măm nghe bạn thích hay không ăn được món gì nhé." });
    } catch (_) { fail(S.th, pend.id, "Chưa xem được trí nhớ của Măm.", null); }
    refresh(); persist();
  }

  // ── events (delegated: survive every re-render of the screen) ──
  doc.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-mam-act]");
    if (!b || b.disabled) return;
    const act = b.getAttribute("data-mam-act"), a = b.getAttribute("data-arg"), a2 = b.getAttribute("data-arg2");
    const v = b.getAttribute("data-v") || (b.closest("[data-mam-thread]")?.getAttribute("data-mam-thread")) || (b.closest("#lpanel-chat") ? "desktop" : "mobile");
    e.preventDefault(); e.stopPropagation();
    if (act === "send") return send(v);
    if (act === "attach") {
      if (!hasConsent()) { S.consent[v] = !S.consent[v]; S.menu[v] = false; } else S.menu[v] = !S.menu[v];
      return refresh({ scroll: false });
    }
    if (act === "consent-yes") { ls.set(CONSENT_KEY, JSON.stringify({ at: new Date().toISOString(), v: 1 })); S.consent[v] = false; S.menu[v] = true; return refresh({ scroll: false }); }
    if (act === "consent-no") { S.consent[v] = false; return refresh({ scroll: false }); }
    if (act === "pick") { const f = doc.querySelector(`[data-mam-file="${a}"][data-v="${v}"]`); if (f) { f.value = ""; f.click(); } return; }
    if (act === "rm-att") { S.att[v] = S.att[v].filter((x) => x.id !== a); S.note[v] = ""; return refresh({ scroll: false }); }
    if (act === "retry") return retry(a);
    if (act === "ask") return send(v, { text: a });
    if (act === "go") return g.goScreen?.(a);
    if (act === "all") return g.goScreen?.("M3-S05");
    if (act === "new") return newChat();
    if (act === "qr") {
      const c = S.th.msgs.find((m) => m.id === a)?.quick_replies?.[Number(a2)];
      if (!c) return;
      if (c.action === "show_memory") return showMemory();
      if (c.action === "open_dish" && c.dish_id) return openRecipe(v, c.dish_id);
      return send(v, { text: c.query || c.label });
    }
    if (act === "like") return feedback(a, a2, "liked");
    if (act === "eaten") return feedback(a, a2, "eaten");
    if (act === "swap") return send(v, { text: "Đổi món khác" });
    if (act === "open") return openDish(v, a, a2 || null);
    if (act === "recipe") return openRecipe(v, a);
    if (act === "edit-rm") { const m = S.th.msgs.find((x) => x.id === a); if (m?.edit && !m.edit.confirmed) { m.edit.items.splice(Number(a2), 1); refresh({ scroll: false }); persist(); } return; }
    if (act === "edit-add") return addEditItem(a, b.closest("[data-mam-edit]")?.querySelector("[data-mam-edit-add]"), v);
    if (act === "confirm") return confirmItems(v, a);
    if (act === "save-fridge") return saveFridge(a);
    if (act === "open-fridge") return isDesk(v) && typeof g.setLiveAppTab === "function" ? g.setLiveAppTab("fridge") : g.goScreen?.("M18-S01");
  }, true);
  function addEditItem(msgId, box, v) {
    const m = S.th.msgs.find((x) => x.id === msgId);
    const name = String(box?.value || "").replace(/[<>{}\[\]"`\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!m?.edit || m.edit.confirmed || name.length < 2) return;
    if (!m.edit.items.some((i) => i.name.toLowerCase() === name.toLowerCase()) && m.edit.items.length < 30) m.edit.items.push({ name, qty: null, unit: null, allergy: [] });
    refresh({ scroll: false }); persist();
    doc.querySelector(`[data-mam-thread="${v}"] [data-mam-edit-add="${msgId}"]`)?.focus();
  }
  doc.addEventListener("keydown", (e) => {
    const t = e.target;
    if (t?.matches?.("[data-mam-input]") && e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault(); e.stopPropagation();
      send(t.getAttribute("data-mam-input"));
    } else if (t?.matches?.("[data-mam-edit-add]") && e.key === "Enter" && !e.isComposing) {
      e.preventDefault(); addEditItem(t.getAttribute("data-mam-edit-add"), t, t.closest("[data-mam-thread]")?.getAttribute("data-mam-thread") || "mobile");
    }
  }, true);
  doc.addEventListener("input", (e) => {
    const t = e.target;
    if (!t?.matches?.("[data-mam-input]")) return;
    S.drafts[t.getAttribute("data-mam-input")] = t.value;
    autosize(t); syncSend();
  });
  doc.addEventListener("change", (e) => {
    const t = e.target;
    if (t?.matches?.("[data-mam-file]") && t.files?.length) addFiles(t.getAttribute("data-v"), t.files);
  });

  // ── mount: any new thread / composer in the page (stage re-renders, desktop panel) ──
  function mount() {
    if (currentKey() !== S.key && S.loaded) { S.loaded = false; }
    if (!S.loaded) load();
    doc.querySelectorAll("[data-mam-composer-slot]").forEach((slot) => {
      const v = slot.getAttribute("data-mam-composer-slot");
      slot.outerHTML = composerHtml(v);
    });
    doc.querySelectorAll("[data-mam-thread]:not([data-mam-mounted])").forEach((el) => {
      el.setAttribute("data-mam-mounted", "");
      el.innerHTML = threadInner(el.getAttribute("data-mam-thread"));
      hydrate(el); toBottom(el);
    });
    doc.querySelectorAll("[data-mam-input]:not([data-mam-mounted])").forEach((t) => {
      t.setAttribute("data-mam-mounted", "");
      const v = t.getAttribute("data-mam-input");
      if (!t.value && S.drafts[v]) t.value = S.drafts[v];
      autosize(t);
    });
    doc.querySelectorAll("[data-mam-tray]:not([data-mam-mounted])").forEach((el) => { el.setAttribute("data-mam-mounted", ""); el.innerHTML = trayHtml(el.getAttribute("data-mam-tray")); });
    syncSend();
  }
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; Promise.resolve().then(() => { queued = false; mount(); }); };
  const style = doc.createElement("style");
  style.textContent = ".mam-dots{display:inline-flex;gap:3px}.mam-dots i{width:6px;height:6px;border-radius:9999px;background:#94A3B8;animation:mamDot 1s infinite ease-in-out}.mam-dots i:nth-child(2){animation-delay:.15s}.mam-dots i:nth-child(3){animation-delay:.3s}@keyframes mamDot{0%,80%,100%{opacity:.3;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}";
  (doc.head || doc.documentElement).appendChild(style);
  const start = () => { mount(); new MutationObserver(schedule).observe(doc.body, { childList: true, subtree: true }); };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start); else start();

  g.MAM_CHAT = { core, state: S, hooks, threadHtml, composerHtml, send, retry, newChat, refresh, load, processFile, mount };
})();
