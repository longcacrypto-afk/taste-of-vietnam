/* <mam-chat> Măm chat thread — one conversation shared by the mobile M3-S04 screen and the
 * desktop Live App chat (#lpanel-chat). ChatGPT-like: every message kept in a scrollable
 * thread, typing indicator, retry on error, quick replies under the latest answer, option
 * cards inside Măm's bubble, photos (camera / gallery, ≤3, resized + re-encoded on the device).
 *
 *   MAM_CHAT.threadHtml(variant) / composerHtml(variant)   markup ('mobile' | 'desktop')
 *   MAM_CHAT.send(variant, {text})                        POST /api/v1/chat {query, images?}
 *   MAM_CHAT.newChat()                                    "+ Cuộc trò chuyện mới" (empty thread; created on the first message)
 *   MAM_CHAT.drawerHtml(variant) / openConversation(id)   "☰ Lịch sử" drawer: conversations grouped by day, rename, delete
 *   MAM_CHAT.hooks.reply / hooks.reset                    product_runtime keeps M3-S05 in sync
 * Accounts: conversations live on the server (GET /api/v1/chat/conversations, …/:id/messages 30 at a
 * time, older ones when scrolled to the top); the device keeps the 160 px thumbnails per conversation.
 * Guests: up to 10 conversations in localStorage only. A conversation idle > 6 h → a new empty one.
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
  const money = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)).toLocaleString("vi-VN") + "đ" : "");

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
      liked: o.liked === true, eaten: o.eaten === true, ...(isDemoOption(o) ? { is_demo: true } : {}) };
  }
  // Cleanup 03/12 (SWEEP_CORE M3-S05 "còn lại"): an option built on a demo catalogue dish (is_demo from
  // the API) or one of the 8 seeded demo places PLACE-401..408 (docs/DEMO_CATALOG.md, places have no
  // is_demo column yet) carries the "Dữ liệu demo" pill in the chat bubble too, as on M3-S05.
  const DEMO_PLACES = new Set(["PLACE-401", "PLACE-402", "PLACE-403", "PLACE-404", "PLACE-405", "PLACE-406", "PLACE-407", "PLACE-408"]);
  function isDemoOption(o) {
    if (!o || typeof o !== "object") return false;
    return o.is_demo === true || DEMO_PLACES.has(String(o.place?.place_id ?? o.place_id ?? ""));
  }
  const DEMO_PILL_HTML = '<span data-demo-pill class="shrink-0 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#E0F2FE] text-[#075985]">Dữ liệu demo</span>';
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
        matched: (s.matched || []).length, total: (s.matched || []).length + (s.missing_count ?? (s.missing || []).length), missing: (s.missing || []).slice(0, 4), prep_minutes: s.prep_minutes ?? null, has_recipe: s.has_recipe === true,
        uses_expiring: (Array.isArray(s.uses_expiring) ? s.uses_expiring : []).slice(0, 4).map(String), market_cost_label: s.market_cost_label ? String(s.market_cost_label) : null })) : null,
      edit: vision && vision.needs_confirm ? { type: vision.type, confirmed: false, items: (vision.items || []).slice(0, 30).map((i) => ({ name: String(i.name_vi || i.name || ""), qty: i.qty_estimate ?? null, unit: i.unit || null, allergy: (i.allergy || []).slice(0, 3), ...(i.maybe_empty === true ? { maybe_empty: true } : {}) })) } : null,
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

  // ── conversations (pure) ──
  const IDLE_MS = 6 * 3600000, GUEST_MAX = 10, PAGE = 30, TITLE_MAX = 40, DEFAULT_TITLE = "Cuộc trò chuyện mới";
  const VISION_TITLES = { ingredients: "Ảnh nguyên liệu", fridge: "Ảnh tủ lạnh", dish: "Ảnh món ăn", menu: "Ảnh thực đơn", receipt: "Ảnh hoá đơn", other: "Ảnh đã gửi" };
  /** Same rules as the server (mamConversations.autoTitle): no e-mail / phone / long numbers / stated name, ≤40 chars at a word. */
  function localTitle(text, visionType = null, images = 0) {
    let t = String(text || "").replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, " ").replace(/(\+?84|0)(?:[\s.-]?\d){8,10}\b/g, " ").replace(/\d{7,}/g, " ")
      .replace(/(tên(?:\s+là)?|gọi\s+(?:tôi|mình|em)\s+là)\s+[^\s,.!?]+/giu, " ").replace(/https?:\/\/\S+/g, " ").replace(/[<>{}\[\]`"\\]/g, " ")
      .replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim().replace(/^[,.;:!?\-–\s]+|[,;:\-–\s]+$/g, "");
    if (!t) return images > 0 ? (VISION_TITLES[visionType] || VISION_TITLES.other) : null;
    if (t.length > TITLE_MAX) { const cut = t.slice(0, TITLE_MAX); const sp = cut.lastIndexOf(" "); t = (sp >= 20 ? cut.slice(0, sp) : cut).replace(/[,.;:\-–\s]+$/, "") + "…"; }
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  const vnDay = (ts) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
  const tsOf = (v) => (typeof v === "number" ? v : Date.parse(v) || 0);
  /** Newest first, grouped Hôm nay / Hôm qua / 7 ngày trước / Cũ hơn (Asia/Ho_Chi_Minh days). */
  function groupConversations(list, now = Date.now()) {
    const today = vnDay(now), yest = vnDay(now - 86400000);
    const groups = [["Hôm nay", []], ["Hôm qua", []], ["7 ngày trước", []], ["Cũ hơn", []]];
    [...(list || [])].sort((a, b) => tsOf(b.updated_at) - tsOf(a.updated_at)).forEach((c) => {
      const t = tsOf(c.updated_at), d = vnDay(t);
      groups[d === today ? 0 : d === yest ? 1 : now - t < 7 * 86400000 ? 2 : 3][1].push(c);
    });
    return groups.filter((x) => x[1].length).map(([label, items]) => ({ label, items }));
  }
  /** Row time: HH:mm today / yesterday, dd/MM otherwise (+ year when not this year). */
  function timeLabel(v, now = Date.now()) {
    const t = tsOf(v);
    if (!t) return "";
    const d = vnDay(t);
    if (d === vnDay(now) || d === vnDay(now - 86400000)) return new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(t));
    const [y, m, dd] = d.split("-");
    return `${dd}/${m}${y !== vnDay(now).slice(0, 4) ? "/" + y : ""}`;
  }
  /** The active conversation is stale (→ a new empty one) when its last message is older than idleMs. */
  const shouldStartNew = (lastAt, now = Date.now(), idleMs = IDLE_MS) => Boolean(lastAt) && now - tsOf(lastAt) > idleMs;
  /** GET …/messages items → thread messages (thumbs: {seq: [160px data URLs]} kept on this device). */
  function fromServerMessages(items, thumbs = {}) {
    const th = createThread();
    const list = Array.isArray(items) ? items : [];
    list.forEach((m, i) => {
      if (!m || !Number.isFinite(Number(m.seq))) return;
      const at = Date.parse(m.at) || Date.now();
      if (m.role === "user") {
        const imgs = (thumbs[m.seq] || []).filter((x) => /^data:image\/(jpeg|png|webp);base64,/.test(x));
        th.msgs.push({ id: "s" + m.seq, seq: Number(m.seq), role: "user", text: String(m.text || ""), images: imgs, image_count: imgs.length ? 0 : Number(m.images) || 0, at });
      } else {
        const msg = { id: "s" + m.seq, seq: Number(m.seq), role: "mam", status: "pending", at };
        th.msgs.push(msg);
        resolve(th, msg.id, { reply: m.text, kind: m.kind, ai_label: m.ai_label, ai_source: m.ai_source, options: m.options, quick_replies: m.quick_replies,
          dish_ref: m.dish_ref, suggestions: m.kind === "ingredient_dishes" || m.kind === "fridge_dishes" ? m.suggestions || [] : null, vision: m.vision });
        msg.restored = true;
        if (msg.edit) msg.edit.confirmed = list.slice(i + 1).some((x) => x && x.kind === "ingredient_dishes");
      }
    });
    return th;
  }
  /** Guest index (device only): upsert + keep the newest GUEST_MAX; returns the dropped ids. */
  function guestUpsert(index, conv, max = GUEST_MAX) {
    const convs = (index.convs || []).filter((c) => c.id !== conv.id);
    const prev = (index.convs || []).find((c) => c.id === conv.id) || {};
    convs.unshift({ ...prev, ...conv });
    convs.sort((a, b) => tsOf(b.updated_at) - tsOf(a.updated_at));
    const dropped = convs.slice(max).map((c) => c.id);
    index.convs = convs.slice(0, max);
    if (dropped.includes(index.active_id)) index.active_id = null;
    return dropped;
  }
  const subOf = (key) => String(key || "").split(":").slice(1).join(":") || "anon";
  const guestIndexKey = (sub) => "tov_mam_convs_v1:" + sub;
  const threadKey = (sub, id) => "tov_mam_thread_v2:" + sub + ":" + id;
  const thumbsKey = (sub, id) => "tov_mam_thumbs_v1:" + sub + ":" + id;
  const newLocalId = () => "L-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // ── voice (browser Web Speech API only: no server STT/TTS, no cost) ──
  const SPEAK_KEY = "tov_mam_speak";
  /** What the browser offers: stt = SpeechRecognition (Chrome/Edge/Safari), tts = speechSynthesis. */
  function voiceSupport(w) {
    const SR = w && (w.SpeechRecognition || w.webkitSpeechRecognition);
    return { stt: typeof SR === "function", tts: Boolean(w && w.speechSynthesis && typeof w.SpeechSynthesisUtterance === "function"), SR: typeof SR === "function" ? SR : null };
  }
  /** A Vietnamese voice: vi-VN first, then any vi-*; null → the "Đọc trả lời" toggle stays hidden. */
  function pickViVoice(voices) {
    const list = Array.from(voices || []).filter((x) => x && typeof x.lang === "string");
    const norm = (l) => l.toLowerCase().replace("_", "-");
    return list.find((x) => norm(x.lang) === "vi-vn") || list.find((x) => /^vi(-|$)/.test(norm(x.lang))) || null;
  }
  /** Reply text for speech: no emoji, no markdown marks, no links/urls, one line. */
  function speechText(text, max = 600) {
    let t = String(text ?? "");
    t = t.replace(/```[\s\S]*?```/g, " ").replace(/`([^`]*)`/g, "$1")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, " ")
      .replace(/^\s{0,3}#{1,6}\s+/gm, "").replace(/^\s*>\s?/gm, "").replace(/^\s*(?:[-*+•]|\d+[.)])\s+/gm, "")
      .replace(/(\*\*|__|\*|_|~~)(?=\S)([^*_~]*?\S)\1/g, "$2").replace(/[*_~#|]+/g, " ")
      .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D\u20E3]/gu, "")
      .replace(/[ \t]+\n/g, "\n").replace(/([.!?…:;,])\s*\n+\s*/g, "$1 ").replace(/\s*\n+\s*/g, ". ").replace(/\.(\s*\.)+/g, ".").replace(/\s+([.,!?;:])/g, "$1").replace(/\s{2,}/g, " ").trim();
    t = t.replace(/^[.\s]+/, "");
    if (t.length > max) { const cut = t.slice(0, max); const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? ")); t = (end > max / 2 ? cut.slice(0, end + 1) : cut.trim() + "…"); }
    return t;
  }
  /** Mic error code (SpeechRecognitionErrorEvent.error) → what the user reads; aborted → none. */
  function voiceErrorText(code) {
    if (code === "aborted") return "";
    if (code === "not-allowed" || code === "service-not-allowed") return "Chưa có quyền dùng micro. Hãy cho phép micro cho trang này trong trình duyệt rồi bấm lại.";
    if (code === "no-speech") return "Măm chưa nghe thấy gì. Bấm micro rồi nói lại nhé.";
    if (code === "audio-capture") return "Không tìm thấy micro trên máy này.";
    if (code === "network") return "Mất kết nối khi nhận giọng nói. Kiểm tra mạng rồi thử lại.";
    if (code === "language-not-supported") return "Trình duyệt chưa nhận giọng nói tiếng Việt.";
    return "Chưa nhận được giọng nói. Bấm micro để thử lại.";
  }
  /** Mic state machine: idle → listening → (final → sending) | idle | error. */
  function voiceStep(st, ev) {
    const s0 = st || { status: "idle", base: "", interim: "", final: "", error: "" };
    const join = (a, b) => [a, b].map((x) => String(x || "").trim()).filter(Boolean).join(" ");
    switch (ev && ev.type) {
      case "start": return { status: "listening", base: String(ev.base || "").trim(), interim: "", final: "", error: "" };
      case "result": {
        if (s0.status !== "listening") return s0;
        const final = join(s0.final, ev.final);
        return { ...s0, final, interim: String(ev.interim || "").trim() };
      }
      case "error": { const error = voiceErrorText(ev.code); return { ...s0, status: error ? "error" : "idle", interim: "", error }; }
      case "end": {
        if (s0.status === "error") return s0;
        const text = join(s0.base, s0.final);
        return s0.final ? { ...s0, status: "sending", interim: "", text } : { ...s0, status: "idle", interim: "", text: join(s0.base, s0.interim) };
      }
      case "reset": return { status: "idle", base: "", interim: "", final: "", error: "" };
      default: return s0;
    }
  }
  /** Text shown in the composer while listening. */
  const voiceInputText = (st) => [st.base, st.final, st.interim].map((x) => String(x || "").trim()).filter(Boolean).join(" ").slice(0, 500);

  const core = { formatReply, slimOption, isDemoOption, DEMO_PLACES, createThread, appendUser, appendPending, resolve, fail, latestReply, serialize, deserialize,
    fromSessionTurns, storageKey, welcomeText, fitSize, dataUrlBytes, esc, MAX_IMAGES, MAX_MSGS, MAX_BYTES,
    localTitle, groupConversations, timeLabel, shouldStartNew, fromServerMessages, guestUpsert, subOf, guestIndexKey, threadKey, thumbsKey, newLocalId,
    IDLE_MS, GUEST_MAX, PAGE, DEFAULT_TITLE, voiceSupport, pickViVoice, speechText, voiceErrorText, voiceStep, voiceInputText, SPEAK_KEY };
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
    mode: null, activeId: null, activeMeta: null, convs: [], convCursor: null, convLoaded: false, convLoading: false, listError: null, gidx: null,
    hasMore: false, before: null, loadingOlder: false, opening: false, openError: null, idleMs: IDLE_MS,
    drawer: { mobile: false, desktop: false }, renaming: null, renameDraft: "", confirmDel: null,
    drafts: { mobile: "", desktop: "" }, att: { mobile: [], desktop: [] }, menu: { mobile: false, desktop: false },
    voice: { v: null, rec: null, st: voiceStep(null, { type: "reset" }) }, speakOn: false, viVoice: null,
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
  ICON.mic = '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="22"/></svg>';
  ICON.speaker = '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
  const mascot = (size) => (g.UI_KIT?.mascotSVG ? g.UI_KIT.mascotSVG("mam", size) : '<span class="text-lg">🧑‍🍳</span>');
  const isDesk = (v) => v === "desktop";

  // ── persistence ──
  // Accounts: conversations + messages on the server (GET /chat/conversations, …/messages
  // lazily, 30 at a time); the device keeps only the 160 px thumbnails per conversation.
  // Guests: everything on the device — an index (≤10 conversations) + one thread per conversation.
  const currentKey = () => storageKey(ls.get("tov_token"));
  const sub = () => subOf(S.key);
  const jget = (k) => { try { return JSON.parse(ls.get(k) || "null"); } catch (_) { return null; } };
  function guestIndex() {
    if (!S.gidx) { const d = jget(guestIndexKey(sub())); S.gidx = d && d.v === 1 && Array.isArray(d.convs) ? d : { v: 1, active_id: null, convs: [] }; }
    return S.gidx;
  }
  const saveGuestIndex = () => ls.set(guestIndexKey(sub()), JSON.stringify(guestIndex()));
  function dropLocal(id) { ls.del(threadKey(sub(), id)); ls.del(thumbsKey(sub(), id)); }
  function persistThread(th, id) {
    if (S.mode !== "guest" || !id) return;
    const key = threadKey(sub(), id);
    let str = serialize(th);
    if (ls.set(key, str)) return;
    // quota: drop thumbnails first, then old messages
    const copy = deserialize(str) || createThread();
    copy.msgs.forEach((m) => { if (m.images?.length) { m.image_count = m.images.length; m.images = []; } });
    str = serialize(copy);
    if (!ls.set(key, str)) ls.set(key, serialize({ msgs: copy.msgs.slice(-20) }));
  }
  function persist() { persistThread(S.th, S.activeId); }
  const thumbsOf = (id) => (id && jget(thumbsKey(sub(), id))) || {};
  function saveThumbs(id, seq, thumbs) {
    if (!id || seq == null || !thumbs.length) return;
    const t = thumbsOf(id); t[seq] = thumbs.slice(0, MAX_IMAGES);
    ls.set(thumbsKey(sub(), id), JSON.stringify(t));
  }
  let loadPromise = null;
  function load() {
    const key = currentKey();
    if (S.loading && loadPromise) return loadPromise;
    if (S.loaded && S.key === key) return Promise.resolve();
    return (loadPromise = doLoad(key));
  }
  function fresh() {
    Object.assign(S, { th: createThread(), activeId: null, activeMeta: null, hasMore: false, before: null, loadingOlder: false, opening: false });
    if (S.mode === "guest") { guestIndex().active_id = null; saveGuestIndex(); }
  }
  async function fetchList(cursor) {
    const r = await fetch("/api/v1/chat/conversations" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""));
    return r.ok ? r.json() : null;
  }
  async function doLoad(key) {
    S.loading = true; S.key = key; S.gidx = null;
    let d = null;
    try { d = await fetchList(null); } catch (_) {}
    S.key = currentKey(); S.gidx = null; // a guest token may have been issued by that call
    if (d && Number(d.idle_hours) > 0) S.idleMs = Number(d.idle_hours) * 3600000;
    const now = Date.now();
    if (d && d.local === false) {
      S.mode = "account";
      S.convs = Array.isArray(d.items) ? d.items : []; S.convCursor = d.next_cursor || null; S.convLoaded = true;
      ls.del(S.key); // the single-thread copy of the previous version
      const act = S.convs.find((c) => c.id === d.active_conversation_id);
      if (act && !shouldStartNew(act.updated_at, now, S.idleMs)) await openConversation(act.id, { quiet: true });
      else fresh();
    } else {
      S.mode = "guest";
      const idx = guestIndex();
      // the single thread of the previous version becomes one local conversation
      const old = deserialize(ls.get(S.key) || "");
      if (old && old.msgs.length && !idx.convs.length) {
        const id = newLocalId(), first = old.msgs.find((m) => m.role === "user");
        const at = old.msgs[old.msgs.length - 1].at || now;
        persistThread(old, id);
        guestUpsert(idx, { id, title: localTitle(first?.text, null, (first?.images || []).length) || DEFAULT_TITLE, created_at: old.msgs[0].at || now, updated_at: at, message_count: old.msgs.length });
        idx.active_id = id;
      }
      ls.del(S.key);
      S.convs = idx.convs; S.convCursor = null; S.convLoaded = true;
      const act = idx.convs.find((c) => c.id === idx.active_id);
      if (act && !shouldStartNew(act.updated_at, now, S.idleMs)) await openConversation(act.id, { quiet: true });
      else fresh();
      saveGuestIndex();
    }
    S.loaded = true; S.loading = false;
    refresh();
  }
  /** Open a conversation from the history (switches Măm's context on the next message). */
  async function openConversation(id, { quiet = false } = {}) {
    if (!id) return;
    VARIANTS.forEach((v) => { S.drawer[v] = false; });
    if (!quiet) hooks.reset.forEach((f) => { try { f(); } catch (_) {} });
    if (S.mode === "guest") {
      const idx = guestIndex();
      const meta = idx.convs.find((c) => c.id === id);
      if (!meta) return;
      Object.assign(S, { th: deserialize(ls.get(threadKey(sub(), id)) || "") || createThread(), activeId: id, activeMeta: meta, hasMore: false, before: null, opening: false });
      idx.active_id = id; saveGuestIndex();
      return refresh();
    }
    const th = createThread();
    Object.assign(S, { th, activeId: id, activeMeta: S.convs.find((c) => c.id === id) || null, hasMore: false, before: null, opening: true, openError: null });
    refresh();
    try {
      const r = await fetch(`/api/v1/chat/conversations/${encodeURIComponent(id)}/messages?limit=${PAGE}`);
      const d = r.ok ? await r.json() : null;
      if (S.th !== th) return;
      if (!d) { S.opening = false; if (r.status === 404) { S.convs = S.convs.filter((c) => c.id !== id); fresh(); } else S.openError = "Chưa mở được cuộc trò chuyện. Kiểm tra mạng rồi thử lại."; return refresh(); }
      S.th = fromServerMessages(d.items, thumbsOf(id));
      Object.assign(S, { activeMeta: d.conversation || S.activeMeta, hasMore: d.has_more === true, before: d.next_before ?? null, opening: false });
    } catch (_) { if (S.th === th) { S.opening = false; S.openError = "Chưa mở được cuộc trò chuyện. Kiểm tra mạng rồi thử lại."; } }
    refresh();
  }
  /** Scrolled to the top: 30 older messages, the reading position kept. */
  async function loadOlder() {
    if (S.mode !== "account" || !S.hasMore || S.loadingOlder || S.opening || !S.activeId) return;
    const th = S.th, id = S.activeId;
    S.loadingOlder = true; refresh({ scroll: false, keep: true });
    try {
      const r = await fetch(`/api/v1/chat/conversations/${encodeURIComponent(id)}/messages?limit=${PAGE}&before=${encodeURIComponent(S.before)}`);
      const d = r.ok ? await r.json() : null;
      if (S.th !== th) return;
      if (d) {
        const older = fromServerMessages(d.items, thumbsOf(id)).msgs.filter((m) => !th.msgs.some((x) => x.seq != null && x.seq === m.seq));
        th.msgs = [...older, ...th.msgs];
        S.hasMore = d.has_more === true; S.before = d.next_before ?? null;
      }
    } catch (_) {}
    if (S.th === th) { S.loadingOlder = false; refresh({ scroll: false, keep: true }); }
  }
  async function loadMoreConvs() {
    if (S.mode !== "account" || !S.convCursor || S.convLoading) return;
    S.convLoading = true; refresh({ scroll: false });
    try {
      const d = await fetchList(S.convCursor);
      if (d) { const seen = new Set(S.convs.map((c) => c.id)); S.convs = [...S.convs, ...(d.items || []).filter((c) => !seen.has(c.id))]; S.convCursor = d.next_cursor || null; }
    } catch (_) {}
    S.convLoading = false; refresh({ scroll: false });
  }
  async function openDrawer(v) {
    S.drawer[v] = true; S.renaming = null; S.confirmDel = null;
    refresh({ scroll: false });
    if (S.mode !== "account") return;
    S.convLoading = true; refresh({ scroll: false });
    try { const d = await fetchList(null); if (d && d.local === false) { S.convs = d.items || []; S.convCursor = d.next_cursor || null; S.listError = null; } }
    catch (_) { S.listError = "Chưa tải được lịch sử."; }
    S.convLoading = false; refresh({ scroll: false });
  }
  async function renameConv(id) {
    const title = String(S.renameDraft || "").replace(/\s+/g, " ").trim().slice(0, 60);
    S.renaming = null;
    if (!title) return refresh({ scroll: false });
    if (S.mode === "guest") {
      const c = guestIndex().convs.find((x) => x.id === id);
      if (c) { c.title = title; c.title_source = "user"; saveGuestIndex(); }
    } else {
      try {
        const r = await fetch(`/api/v1/chat/conversations/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) });
        const d = await r.json().catch(() => null);
        if (r.ok && d?.conversation) S.convs = S.convs.map((c) => (c.id === id ? { ...c, ...d.conversation } : c));
        if (S.activeId === id && d?.conversation) S.activeMeta = { ...S.activeMeta, ...d.conversation };
      } catch (_) {}
    }
    if (S.mode === "guest" && S.activeId === id) S.activeMeta = guestIndex().convs.find((x) => x.id === id) || S.activeMeta;
    refresh({ scroll: false });
  }
  async function deleteConv(id) {
    S.confirmDel = null;
    if (S.mode === "guest") {
      const idx = guestIndex();
      idx.convs = idx.convs.filter((c) => c.id !== id); S.convs = idx.convs;
      saveGuestIndex();
      fetch(`/api/v1/chat/conversations/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {}); // forgets its LLM context
    } else {
      try {
        const r = await fetch(`/api/v1/chat/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!r.ok && r.status !== 404) { g.alert?.("Chưa xoá được. Kiểm tra mạng rồi thử lại."); return; }
      } catch (_) { g.alert?.("Chưa xoá được. Kiểm tra mạng rồi thử lại."); return; }
      S.convs = S.convs.filter((c) => c.id !== id);
    }
    dropLocal(id);
    if (S.activeId === id) { fresh(); hooks.reset.forEach((f) => { try { f(); } catch (_) {} }); }
    refresh({ scroll: false });
  }
  /** POST /chat answered with its conversation: adopt the id, keep titles / counts / thumbnails. */
  function adopt(th, conv, payload, d) {
    const id = conv.id;
    if (S.th === th && !S.activeId) S.activeId = id;
    const user = [...th.msgs].reverse().find((m) => m.role === "user");
    if (S.mode === "guest") {
      const idx = guestIndex();
      const prev = idx.convs.find((c) => c.id === id);
      const first = th.msgs.find((m) => m.role === "user");
      const meta = { id, title: prev?.title || localTitle(first?.text, d?.vision?.type || null, (first?.images || []).length) || DEFAULT_TITLE, title_source: prev?.title_source || "auto",
        created_at: prev?.created_at || Date.now(), updated_at: Date.now(), message_count: th.msgs.filter((m) => m.status !== "error").length };
      const dropped = guestUpsert(idx, meta);
      dropped.forEach(dropLocal);
      if (S.th === th) { idx.active_id = id; S.activeMeta = meta; }
      S.convs = idx.convs; saveGuestIndex();
      persistThread(th, id);
      return;
    }
    const seq = Number(conv.user_message_id);
    if (user && Number.isFinite(seq)) {
      user.seq = seq;
      const mam = th.msgs[th.msgs.indexOf(user) + 1];
      if (mam && mam.role === "mam") mam.seq = seq + 1;
      saveThumbs(id, seq, payload.thumbs || []);
    }
    const row = { id, title: conv.title || DEFAULT_TITLE, title_source: conv.title_source, updated_at: conv.updated_at || new Date().toISOString(), created_at: conv.created_at, message_count: conv.message_count || 0 };
    S.convs = [row, ...S.convs.filter((c) => c.id !== id)];
    if (S.th === th) S.activeMeta = row;
  }

  // ── markup ──
  const pill = (m) => m.ai_label ? `<span class="px-1.5 py-0.5 rounded-full text-[9px] font-bold ${m.ai_source === "llm" ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#F1F5F9] text-[#64748B]"}">${esc(m.ai_label)}</span>` : "";
  const btn = (act, label, id, arg2, cls) => `<button type="button" data-mam-act="${act}" data-arg="${esc(id)}"${arg2 != null ? ` data-arg2="${esc(arg2)}"` : ""} class="${cls}">${label}</button>`;
  const smallBtn = "px-2 py-1 rounded-lg border border-[#E2E8F0] bg-white text-[10px] font-bold text-[#334155] hover:border-[#FBBF24] disabled:opacity-50";
  // img[data-img="034"] is styled as the 36px logo by the original stylesheet: use src for that one.
  const thumb = (key, cls) => key === "034" && g.CHATGPT_IMAGES?.[key] ? `<img src="${g.CHATGPT_IMAGES[key]}" loading="lazy" decoding="async" alt="" class="${cls} object-cover shrink-0 bg-[#FEF3C7]">`
    : key ? `<img data-img="${esc(key)}" loading="lazy" decoding="async" alt="" class="${cls} object-cover shrink-0 bg-[#FEF3C7]">` : `<div class="${cls} shrink-0 bg-[#FEF3C7] flex items-center justify-center text-base" aria-hidden="true">🍲</div>`;

  function optionCard(m, o) {
    const where = o.place_name ? esc(o.place_name) + (o.distance_m != null ? ` · ${o.distance_m < 1000 ? o.distance_m + "m" : (o.distance_m / 1000).toFixed(1).replace(".", ",") + "km"}` : "")
      : "Tự nấu" + (o.prep_minutes ? ` · ${o.prep_minutes} phút` : "");
    const price = money(o.price_per_person_vnd) ? `${money(o.price_per_person_vnd)}/người${money(o.estimated_group_cost_vnd) ? ` · tổng ~${money(o.estimated_group_cost_vnd)}` : ""}` : "";
    return `<div data-mam-option="${esc(o.dish_id)}" class="bg-white p-2 rounded-2xl border border-[#F1F5F9] shadow-sm space-y-1.5">
      <button type="button" data-mam-act="open" data-arg="${esc(o.dish_id)}" data-arg2="${esc(o.place_id || "")}" class="w-full flex items-center gap-2.5 text-left">
        ${thumb(o.img_key, "w-12 h-12 rounded-xl")}
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-1"><span class="font-extrabold text-[11px] text-[#0F172A] truncate">${esc(o.dish_name)}</span>${o.is_sponsored ? '<span class="shrink-0 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#FFEDD5] text-[#C2410C]">Tài trợ</span>' : ""}${o.is_demo ? DEMO_PILL_HTML : ""}</div>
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
        ${(s.uses_expiring || []).length ? `<div data-mam-expiring class="text-[10px] text-[#DC2626] font-bold truncate">⏰ ${esc(s.uses_expiring.join(", "))} sắp hết hạn</div>` : ""}
        ${s.missing.length ? `<div class="text-[10px] text-[#64748B] truncate">thiếu: ${esc(s.missing.join(", "))}</div>` : '<div class="text-[10px] text-[#64748B]">đủ nguyên liệu</div>'}${s.market_cost_label ? `<div class="text-[10px] text-[#64748B]">${esc(s.market_cost_label)}</div>` : ""}
      </div>
    </button>`;
  }
  function editBlock(m) {
    const e = m.edit;
    const chips = e.items.map((it, i) => `<span class="inline-flex items-center gap-1 pl-2 pr-1 py-1 rounded-full ${it.allergy?.length ? "bg-[#FFF1F2] border-[#FDA4AF]" : "bg-white border-[#E2E8F0]"} border text-[10px] font-bold text-[#1E293B]">${it.allergy?.length ? '<span title="Trùng dị ứng trong hồ sơ">⚠️</span>' : ""}${esc(it.name)}${it.maybe_empty ? ' <span class="font-normal text-[#B45309]" title="Có thể là chai/lon đã hết — bấm ✕ nếu đã hết">(có thể đã hết?)</span>' : ""}${it.qty ? ` <span class="font-normal text-[#64748B]">· ${esc(it.qty)}${it.unit ? " " + esc(it.unit) : ""}</span>` : ""}${e.confirmed ? "" : `<button type="button" data-mam-act="edit-rm" data-arg="${esc(m.id)}" data-arg2="${i}" aria-label="Bỏ ${esc(it.name)}" class="w-4 h-4 rounded-full text-[#64748B] hover:bg-[#F1F5F9] leading-none">✕</button>`}</span>`).join("");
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
    const fridge = /^fridge_/.test(m?.kind || "") || m?.status !== "ok" ? "" : fridgeChip(v);
    if (!qr.length) return fridge ? `<div data-mam-qr class="flex flex-wrap gap-1.5 ${isDesk(v) ? "pl-12" : "pl-9"}">${fridge}</div>` : "";
    const cls = isDesk(v) ? "px-2.5 py-1 rounded-xl bg-[#FBBF24]/20 hover:bg-[#FBBF24]/40 text-[11px] font-bold whitespace-nowrap" : "px-3 py-1.5 rounded-full border border-[#FBBF24] text-[10px] font-bold text-[#1E293B] bg-[#FEF9C3]";
    return `<div data-mam-qr class="flex flex-wrap gap-1.5 ${isDesk(v) ? "pl-12" : "pl-9"}">${qr.map((c, i) => `<button type="button" data-mam-act="qr" data-arg="${esc(m.id)}" data-arg2="${i}" class="${cls}">${esc(c.label)}</button>`).join("")}${fridge}</div>`;
  }
  // "🧊 Dùng đồ trong tủ" (M3-S04 quick reply): the server reads the user's M18 fridge.
  function fridgeChip(v) {
    const cls = isDesk(v) ? "px-2.5 py-1 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] hover:bg-[#E0F2FE] text-[11px] font-bold whitespace-nowrap text-[#0C4A6E]" : "px-3 py-1.5 rounded-full border border-[#BAE6FD] text-[10px] font-bold text-[#0C4A6E] bg-[#F0F9FF]";
    return `<button type="button" data-mam-act="ask" data-mam-fridge data-arg="Dùng đồ trong tủ lạnh" class="${cls}">🧊 Dùng đồ trong tủ</button>`;
  }
  function welcomeHtml(v) {
    const w = welcomeText();
    if (isDesk(v)) return `<div class="flex items-start gap-3"><div class="w-9 h-9 rounded-xl bg-[#FBBF24] text-[#0F172A] font-extrabold flex items-center justify-center shrink-0 text-[10px] leading-none" aria-hidden="true">Măm</div><div class="bg-[var(--bg-card)] border border-[var(--border-subtle)] p-3.5 rounded-2xl rounded-tl-sm max-w-lg text-xs space-y-1.5 shadow-sm"><p data-mam-welcome class="font-medium text-[var(--text-main)]">${esc(w.hi)}! ${esc(w.text)}</p></div></div>${S.th.msgs.length ? "" : `<div class="flex flex-wrap gap-1.5 pl-12">${fridgeChip(v)}</div>`}`;
    const starters = S.th.msgs.length ? "" : `<div class="flex flex-wrap gap-1.5 justify-center pt-1">
        <button type="button" data-mam-act="ask" data-arg="Tối nay 4 người ngân sách 300k có trẻ nhỏ" class="px-3 py-1.5 rounded-full border border-[#E2E8F0] hover:border-[#FBBF24] text-[10px] font-bold text-[#1E293B] bg-white">4 người 300k</button>
        <button type="button" data-mam-act="go" data-arg="M3-S03" class="px-3 py-1.5 rounded-full border border-[#E2E8F0] hover:border-[#FBBF24] text-[10px] font-bold text-[#1E293B] bg-white">Quay món ngẫu nhiên</button>
        <button type="button" data-mam-act="ask" data-arg="Món chay thanh đạm" class="px-3 py-1.5 rounded-full border border-[#E2E8F0] hover:border-[#22C55E] text-[10px] font-bold text-[#15803D] bg-white">🌿 Món Healthy</button>
        ${fridgeChip(v)}
        <button type="button" data-mam-act="attach" data-v="mobile" class="px-3 py-1.5 rounded-full border border-[#E2E8F0] hover:border-[#FBBF24] text-[10px] font-bold text-[#1E293B] bg-white">📷 Chụp nguyên liệu</button>
      </div>`;
    return `<div class="flex items-center gap-2"><div class="shrink-0 -ml-1" aria-hidden="true">${mascot("w-16 h-20")}</div><div class="flex-1 bg-[#EFF6FF] border border-[#DBEAFE] rounded-2xl rounded-bl-sm p-3 text-[11px] text-[#1E293B] leading-relaxed shadow-sm"><div class="font-extrabold text-xs mb-0.5">${esc(w.hi)}! 👋</div><span data-mam-welcome>${esc(w.text)}</span></div></div>${starters}`;
  }
  function topHtml(v) {
    const desk = isDesk(v);
    const note = (t, role = "status") => `<div role="${role}" class="text-center text-[10px] text-[#64748B] py-1">${t}</div>`;
    if (S.opening) return note(`<span class="mam-dots align-middle" aria-hidden="true"><i></i><i></i><i></i></span> Đang mở cuộc trò chuyện…`);
    if (S.openError) return note(`<span class="text-[#BE123C]">${esc(S.openError)}</span> ${btn("open-conv", "↻ Thử lại", S.activeId || "", null, "font-extrabold text-[#B45309]")}`, "alert");
    let h = "";
    if (S.loadingOlder) h += note(`<span class="mam-dots align-middle" aria-hidden="true"><i></i><i></i><i></i></span> Đang tải tin cũ…`);
    else if (S.hasMore) h += `<div class="text-center">${btn("older", "↑ Xem tin cũ hơn", "", null, "px-3 py-1 rounded-full border border-[#E2E8F0] bg-white text-[10px] font-bold text-[#334155] hover:border-[#FBBF24]")}</div>`;
    if (S.activeId && S.activeMeta) {
      const when = timeLabel(S.activeMeta.created_at || S.activeMeta.updated_at);
      h += `<div class="flex justify-center"><span data-mam-conv-title class="max-w-[85%] truncate px-2.5 py-0.5 rounded-full ${desk ? "bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-muted)]" : "bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B]"} text-[10px] font-semibold">💬 ${esc(S.activeMeta.title || DEFAULT_TITLE)}${when ? " · " + esc(when) : ""}</span></div>`;
    }
    return h + (S.hasMore ? "" : welcomeHtml(v));
  }
  function threadInner(v) {
    const last = latestReply(S.th);
    return topHtml(v) + S.th.msgs.map((m) => (m.role === "user" ? userBubble(m, v) : mamBubble(m, v)) + (m === last ? chipsRow(m, v) : "")).join("");
  }
  // ── history drawer (☰ Lịch sử) ──
  function convRow(c, v) {
    const active = c.id === S.activeId;
    const title = esc(c.title || DEFAULT_TITLE);
    if (S.renaming === c.id) return `<li class="px-2 py-1.5 rounded-xl bg-[#FEF9C3] border border-[#FDE68A] space-y-1.5">
        <input type="text" data-mam-rename-input="${esc(c.id)}" value="${esc(S.renameDraft)}" maxlength="60" aria-label="Tên cuộc trò chuyện" style="outline:none;box-shadow:none" class="w-full px-2 py-1 rounded-lg border border-[#E2E8F0] bg-white text-[11px] text-[#0F172A] focus:outline-none focus:border-[#FBBF24]">
        <div class="flex gap-1.5 justify-end">${btn("rename-cancel", "Huỷ", c.id, null, smallBtn)}${btn("rename-save", "Lưu", c.id, null, "px-2 py-1 rounded-lg bg-[#FBBF24] text-[10px] font-extrabold text-[#0F172A]")}</div>
      </li>`;
    if (S.confirmDel === c.id) return `<li role="alertdialog" aria-label="Xoá cuộc trò chuyện" class="px-2.5 py-2 rounded-xl bg-[#FFF1F2] border border-[#FDA4AF] space-y-1.5">
        <div class="text-[11px] text-[#0F172A]">Xoá <b>${title}</b>? Tin nhắn và ảnh thu nhỏ của cuộc trò chuyện này sẽ bị xoá, không khôi phục được.</div>
        <div class="flex gap-1.5 justify-end">${btn("del-cancel", "Huỷ", c.id, null, smallBtn)}${btn("del-yes", "Xoá", c.id, null, "px-2 py-1 rounded-lg bg-[#E11D48] text-[10px] font-extrabold text-white")}</div>
      </li>`;
    return `<li class="group flex items-center gap-1 rounded-xl ${active ? "bg-[#FEF3C7] ring-1 ring-[#FBBF24]" : "hover:bg-[#F8FAFC]"}">
        <button type="button" data-mam-act="open-conv" data-arg="${esc(c.id)}" ${active ? 'aria-current="true"' : ""} class="flex-1 min-w-0 text-left px-2.5 py-2">
          <div class="text-[11px] ${active ? "font-extrabold" : "font-semibold"} text-[#0F172A] truncate">${title}</div>
          <div class="text-[10px] text-[#64748B]">${esc(timeLabel(c.updated_at))}${c.message_count ? ` · ${c.message_count} tin` : ""}${active ? ' · <span class="text-[#B45309] font-bold">đang mở</span>' : ""}</div>
        </button>
        ${btn("rename", "✎", c.id, null, "w-7 h-7 shrink-0 rounded-lg text-[#64748B] hover:bg-white hover:text-[#0F172A] text-[12px]")}
        ${btn("del", "🗑", c.id, null, "w-7 h-7 shrink-0 mr-1 rounded-lg text-[#64748B] hover:bg-white text-[11px]")}
      </li>`.replace(/data-mam-act="rename"/, 'data-mam-act="rename" aria-label="Đổi tên" title="Đổi tên"').replace(/data-mam-act="del"/, 'data-mam-act="del" aria-label="Xoá" title="Xoá"');
  }
  function drawerInner(v) {
    if (!S.drawer[v]) return "";
    const desk = isDesk(v);
    const groups = groupConversations(S.convs);
    const list = groups.length ? groups.map((gr) => `<div><div class="px-2 pt-2 pb-1 text-[10px] font-extrabold uppercase tracking-wide text-[#94A3B8]">${esc(gr.label)}</div><ul class="space-y-1">${gr.items.map((c) => convRow(c, v)).join("")}</ul></div>`).join("")
      : S.convLoading ? "" : `<div class="px-3 py-6 text-center text-[11px] text-[#64748B]">Chưa có cuộc trò chuyện nào. Nhắn Măm để bắt đầu nhé.</div>`;
    const more = S.convLoading ? `<div role="status" class="py-2 text-center text-[10px] text-[#64748B]">Đang tải…</div>`
      : S.convCursor ? `<div class="py-2 text-center">${btn("more-convs", "Xem thêm", "", null, smallBtn)}</div>` : "";
    const foot = S.mode === "guest" ? `Tài khoản khách: lịch sử chỉ lưu trên máy này (tối đa ${GUEST_MAX} cuộc trò chuyện).` : "Lưu tối đa 50 cuộc trò chuyện trong 90 ngày. Ảnh không được lưu trên máy chủ.";
    return `<div class="absolute inset-0 ${desk ? "z-30" : "z-50"} flex" data-mam-drawer-open="${v}">
      <div class="w-[84%] max-w-[320px] h-full bg-white text-[#0F172A] shadow-2xl flex flex-col ${desk ? "rounded-l-3xl" : ""}" role="dialog" aria-modal="true" aria-label="Lịch sử trò chuyện">
        <div class="flex items-center justify-between px-3 ${desk ? "pt-4" : "pt-10"} pb-2 border-b border-[#F1F5F9]">
          <div class="font-extrabold text-sm">☰ Lịch sử trò chuyện</div>
          <button type="button" data-mam-act="drawer-close" data-v="${v}" aria-label="Đóng" class="w-8 h-8 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155] text-xs">✕</button>
        </div>
        <div class="p-2">${btn("new", "+ Cuộc trò chuyện mới", "", null, "w-full py-2 rounded-xl bg-[#FBBF24] text-[#0F172A] text-[11px] font-extrabold hover:bg-[#F59E0B]")}</div>
        <div class="flex-1 overflow-y-auto px-1.5 pb-2" data-mam-conv-list>${S.listError ? `<div role="alert" class="px-2 py-1 text-[10px] text-[#BE123C]">${esc(S.listError)}</div>` : ""}${list}${more}</div>
        <div class="px-3 py-2 border-t border-[#F1F5F9] text-[9.5px] leading-snug text-[#94A3B8]">${esc(foot)}</div>
      </div>
      <button type="button" data-mam-act="drawer-close" data-v="${v}" aria-label="Đóng lịch sử" class="flex-1 h-full bg-[#0F172A]/40 ${desk ? "rounded-r-3xl" : ""}"></button>
    </div>`;
  }
  function drawerHtml(v = "mobile") { return `<div data-mam-drawer="${v}">${drawerInner(v)}</div>`; }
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
    if (S.voice.v === v && S.voice.st.status === "listening") h += `<div role="status" class="mb-1.5 text-[10px] font-bold text-[#DC2626]">● Đang nghe… nói món bạn muốn, bấm micro lần nữa để dừng.</div>`;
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
        <button type="button" data-mam-act="mic" data-v="${v}" aria-label="Nói với Măm" aria-pressed="false" title="Nói với Măm (tiếng Việt)" class="hidden w-8 h-8 shrink-0 rounded-full bg-white border border-[#E2E8F0] text-[#334155] flex items-center justify-center hover:border-[#FBBF24]">${ICON.mic}</button>
        <button type="button" data-mam-act="speak" data-v="${v}" aria-label="Đọc trả lời" aria-pressed="false" title="Đọc trả lời" class="hidden w-8 h-8 shrink-0 rounded-full bg-white border border-[#E2E8F0] text-[#94A3B8] flex items-center justify-center hover:border-[#FBBF24]">${ICON.speaker}</button>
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
  function refresh({ scroll = true, keep = false } = {}) {
    doc.querySelectorAll("[data-mam-thread]").forEach((el) => {
      const v = el.getAttribute("data-mam-thread");
      // keep: older messages were added on top — hold the reading position
      const p = keep ? scrollParent(el) : null, h = p ? p.scrollHeight : 0, top = p ? p.scrollTop : 0;
      el.innerHTML = threadInner(v);
      hydrate(el);
      if (p) p.scrollTop = p.scrollHeight - h + top;
      else if (scroll) toBottom(el);
    });
    doc.querySelectorAll("[data-mam-tray]").forEach((el) => { el.innerHTML = trayHtml(el.getAttribute("data-mam-tray")); });
    doc.querySelectorAll("[data-mam-drawer]").forEach((el) => {
      const v = el.getAttribute("data-mam-drawer");
      const list = el.querySelector("[data-mam-conv-list]"), st = list ? list.scrollTop : 0;
      el.innerHTML = drawerInner(v);
      const nl = el.querySelector("[data-mam-conv-list]"); if (nl) nl.scrollTop = st;
    });
    syncSend();
    const last = latestReply(S.th);
    const badge = doc.querySelector("#lpanel-chat [data-ai-label]");
    if (badge && last?.ai_label) badge.textContent = last.ai_label;
  }
  function syncSend() {
    doc.querySelectorAll('[data-mam-act="send"]').forEach((b) => { b.disabled = !canSend(b.getAttribute("data-v")); });    syncVoice();
  }
  // ── voice runtime ──
  const VS = voiceSupport(g);
  S.speakOn = ls.get(SPEAK_KEY) === "1";
  function syncVoice() {
    doc.querySelectorAll('[data-mam-act="mic"]').forEach((b) => {
      const on = S.voice.v === b.getAttribute("data-v") && S.voice.st.status === "listening";
      b.classList.toggle("hidden", !VS.stt);
      b.classList.toggle("mam-mic-on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.setAttribute("aria-label", on ? "Dừng nghe" : "Nói với Măm");
      b.title = on ? "Đang nghe… bấm để dừng" : "Nói với Măm (tiếng Việt)";
    });
    doc.querySelectorAll('[data-mam-act="speak"]').forEach((b) => {
      b.classList.toggle("hidden", !(VS.tts && S.viVoice));
      b.setAttribute("aria-pressed", S.speakOn ? "true" : "false");
      b.title = S.speakOn ? "Đọc trả lời: bật" : "Đọc trả lời: tắt";
      b.classList.toggle("text-[#D97706]", S.speakOn); b.classList.toggle("border-[#FBBF24]", S.speakOn); b.classList.toggle("text-[#94A3B8]", !S.speakOn);
    });
  }
  function findVoice() {
    if (!VS.tts) return;
    try { S.viVoice = pickViVoice(g.speechSynthesis.getVoices()); } catch (_) { S.viVoice = null; }
    syncVoice();
  }
  if (VS.tts) { findVoice(); try { g.speechSynthesis.addEventListener?.("voiceschanged", findVoice); } catch (_) {} }
  function stopSpeaking() { if (VS.tts) { try { g.speechSynthesis.cancel(); } catch (_) {} } }
  function speakReply(d) {
    if (!S.speakOn || !VS.tts || !S.viVoice) return;
    const t = speechText(d && (d.reply || d.assistant_message));
    if (!t) return;
    stopSpeaking();
    try { // reading aloud never breaks the chat
      const u = new g.SpeechSynthesisUtterance(t);
      u.lang = S.viVoice.lang || "vi-VN"; u.rate = 1;
      try { u.voice = S.viVoice; } catch (_) {}
      g.speechSynthesis.speak(u);
    } catch (_) {}
  }
  function setVoice(ev, v) {
    S.voice.st = voiceStep(S.voice.st, ev);
    const st = S.voice.st, t = input(v);
    const put = (x) => { S.drafts[v] = String(x).slice(0, 500); if (t) { t.value = S.drafts[v]; autosize(t); } };
    if (st.status === "listening") put(voiceInputText(st));
    if (st.status === "error") S.note[v] = st.error;
    if (st.status === "sending" || st.status === "idle" || st.status === "error") {
      if (st.text != null && st.status !== "error") put(st.text);
      S.voice.v = null; S.voice.rec = null;
    }
    doc.querySelectorAll("[data-mam-tray]").forEach((el) => { el.innerHTML = trayHtml(el.getAttribute("data-mam-tray")); });
    syncSend();
    if (st.status === "sending") { S.voice.st = voiceStep(st, { type: "reset" }); send(v); } // same /chat path as typing
  }
  function toggleMic(v) {
    if (!VS.stt) return;
    if (S.voice.rec) { try { S.voice.rec.stop(); } catch (_) {} return; } // tap again: stop; a final result still sends
    stopSpeaking();
    let rec;
    try { rec = new VS.SR(); } catch (_) { S.note[v] = voiceErrorText("start"); return refresh({ scroll: false }); }
    rec.lang = "vi-VN"; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      let fin = "", mid = "";
      for (let i = e.resultIndex || 0; i < e.results.length; i++) {
        const r = e.results[i], tx = r && r[0] ? r[0].transcript : "";
        if (r.isFinal) fin += tx; else mid += tx;
      }
      setVoice({ type: "result", final: fin, interim: mid }, v);
    };
    rec.onerror = (e) => setVoice({ type: "error", code: e && e.error }, v);
    rec.onend = () => { if (S.voice.rec === rec) setVoice({ type: "end" }, v); };
    S.note[v] = ""; S.voice.v = v; S.voice.rec = rec;
    setVoice({ type: "start", base: input(v)?.value || S.drafts[v] || "" }, v);
    try { rec.start(); } catch (_) { setVoice({ type: "error", code: "start" }, v); }
  }
  function toggleSpeak() {
    S.speakOn = !S.speakOn;
    ls.set(SPEAK_KEY, S.speakOn ? "1" : "0");
    if (!S.speakOn) stopSpeaking();
    syncVoice();
  }
  // a hidden panel (desktop tab not shown yet) measures 0: keep the natural one-row height then
  function autosize(t) { t.style.height = "auto"; if (t.scrollHeight > 0) t.style.height = Math.min(t.scrollHeight, 128) + "px"; else t.style.height = ""; }
  const input = (v) => doc.querySelector(`[data-mam-input="${v}"]`);

  // ── network ──
  async function postJson(url, body) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, d };
  }
  /** Where this message goes: the open conversation, or a new one ("+ Cuộc trò chuyện mới" / after 6 h). */
  const target = () => (S.activeId ? { conversation_id: S.activeId } : { new_conversation: true });
  async function request(pend, payload) {
    const th = S.th;
    let thId = S.activeId;
    S.busy = true; refresh(); persist();
    try {
      const body = { ...target() };
      if (payload.text) body.query = payload.text;
      if ((payload.fulls || []).length) body.images = payload.fulls;
      const { ok, status, d } = await postJson("/api/v1/chat", body);
      if (d && (d.reply || d.assistant_message) && (ok || d.kind)) {
        resolve(th, pend.id, d);
        if (d.conversation?.id) { thId = d.conversation.id; adopt(th, d.conversation, payload, d); }
        if (S.th === th) hooks.reply.forEach((f) => { try { f(d, payload); } catch (_) {} });
        if (S.th === th) { try { speakReply(d); } catch (_) {} }
      } else if (status === 404 && S.activeId && S.th === th) {
        // the conversation was deleted elsewhere: continue in a new one
        S.convs = S.convs.filter((c) => c.id !== S.activeId); S.activeId = null; S.activeMeta = null;
        fail(th, pend.id, "Cuộc trò chuyện này không còn. Bấm Thử lại để gửi vào cuộc trò chuyện mới.", { text: payload.text, fulls: payload.fulls || [], thumbs: payload.thumbs || [] });
      } else {
        const msg = d?.error ? `Chưa gửi được: ${d.error}` : status >= 500 ? "Máy chủ đang bận, Măm chưa trả lời được." : "Chưa gửi được tin nhắn.";
        fail(th, pend.id, msg, status === 413 || status === 415 ? null : { text: payload.text, fulls: payload.fulls || [], thumbs: payload.thumbs || [] });
      }
    } catch (_) {
      fail(th, pend.id, "Mất kết nối, tin nhắn chưa tới Măm.", { text: payload.text, fulls: payload.fulls || [], thumbs: payload.thumbs || [] });
    } finally {
      S.busy = false;
      if (S.th !== th && thId) persistThread(th, thId); // the user opened another conversation meanwhile
      refresh(); persist();
    }
  }
  async function send(v = "mobile", opts = {}) {
    if (!S.loaded) await load();
    if (S.busy) return;
    const t = input(v);
    const text = String(opts.text ?? (t ? t.value : S.drafts[v]) ?? "").trim().slice(0, 500);
    const atts = opts.text != null ? [] : S.att[v].slice();
    if (!text && !atts.length) return;
    stopSpeaking();
    appendUser(S.th, { text, images: atts.map((a) => a.thumb) });
    const pend = appendPending(S.th);
    if (opts.text == null) { S.drafts[v] = ""; S.att[v] = []; S.menu[v] = false; S.note[v] = ""; if (t) { t.value = ""; autosize(t); } }
    await request(pend, { text, fulls: atts.map((a) => a.full), thumbs: atts.map((a) => a.thumb) });
    const t2 = input(v);
    if (t2 && opts.focus !== false && doc.activeElement !== t2 && !g.matchMedia?.("(pointer: coarse)").matches) t2.focus();
  }
  async function retry(id) {
    const m = S.th.msgs.find((x) => x.id === id);
    if (!m || m.status !== "error" || S.busy || !m.retry) return;
    const payload = { text: m.retry.text || "", fulls: m.retry.fulls || [], thumbs: m.retry.thumbs || [] };
    if (!payload.text && !payload.fulls.length) return;
    Object.assign(m, { status: "pending", error: null });
    await request(m, payload);
  }
  /** "+ Cuộc trò chuyện mới": an empty thread; the server creates the conversation with the first message. */
  async function newChat() {
    fresh();
    VARIANTS.forEach((v) => { S.att[v] = []; S.menu[v] = false; S.consent[v] = false; S.note[v] = ""; S.drawer[v] = false; });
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
      const { ok, d } = await postJson("/api/v1/chat/ingredients", { items: items.map((i) => i.name), ...(S.mode === "account" && S.activeId ? { conversation_id: S.activeId } : {}) });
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
    if (act === "mic") return toggleMic(v);
    if (act === "speak") return toggleSpeak();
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
    if (act === "history") return S.drawer[v] ? (S.drawer[v] = false, refresh({ scroll: false })) : openDrawer(v);
    if (act === "drawer-close") { S.drawer[v] = false; S.renaming = null; S.confirmDel = null; return refresh({ scroll: false }); }
    if (act === "open-conv") { if (!a) return; if (a === S.activeId && !S.openError) { S.drawer[v] = false; return refresh(); } S.openError = null; return openConversation(a); }
    if (act === "older") return loadOlder();
    if (act === "more-convs") return loadMoreConvs();
    if (act === "rename") {
      S.confirmDel = null; S.renaming = a; S.renameDraft = S.convs.find((c) => c.id === a)?.title || "";
      refresh({ scroll: false });
      const inp = doc.querySelector(`[data-mam-drawer="${v}"] [data-mam-rename-input]`); if (inp) { inp.focus(); inp.select?.(); }
      return;
    }
    if (act === "rename-save") return renameConv(a);
    if (act === "rename-cancel") { S.renaming = null; return refresh({ scroll: false }); }
    if (act === "del") { S.renaming = null; S.confirmDel = a; return refresh({ scroll: false }); }
    if (act === "del-yes") return deleteConv(a);
    if (act === "del-cancel") { S.confirmDel = null; return refresh({ scroll: false }); }
    if (act === "qr") {
      const c = S.th.msgs.find((m) => m.id === a)?.quick_replies?.[Number(a2)];
      if (!c) return;
      if (c.action === "show_memory") return showMemory();
      if (c.action === "open_fridge") return isDesk(v) && typeof g.setLiveAppTab === "function" ? g.setLiveAppTab("fridge") : g.goScreen?.("M18-S01");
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
    } else if (t?.matches?.("[data-mam-rename-input]") && (e.key === "Enter" || e.key === "Escape") && !e.isComposing) {
      e.preventDefault(); e.stopPropagation();
      if (e.key === "Enter") { S.renameDraft = t.value; renameConv(t.getAttribute("data-mam-rename-input")); } else { S.renaming = null; refresh({ scroll: false }); }
    } else if (e.key === "Escape" && (S.drawer.mobile || S.drawer.desktop)) {
      S.drawer.mobile = S.drawer.desktop = false; S.renaming = null; S.confirmDel = null; refresh({ scroll: false });
    } else if (t?.matches?.("[data-mam-edit-add]") && e.key === "Enter" && !e.isComposing) {
      e.preventDefault(); addEditItem(t.getAttribute("data-mam-edit-add"), t, t.closest("[data-mam-thread]")?.getAttribute("data-mam-thread") || "mobile");
    }
  }, true);
  // scrolled to the top of the thread → older messages (lazy)
  doc.addEventListener("scroll", (e) => {
    const t = e.target;
    if (!S.hasMore || S.loadingOlder || !t || t.nodeType !== 1) return;
    if (!(t.matches?.("[data-mam-thread]") || t.querySelector?.("[data-mam-thread]"))) return;
    if (t.scrollTop < 80) loadOlder();
  }, true);
  doc.addEventListener("input", (e) => {
    const t = e.target;
    if (t?.matches?.("[data-mam-rename-input]")) { S.renameDraft = t.value; return; }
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
    doc.querySelectorAll("[data-mam-drawer]:not([data-mam-mounted])").forEach((el) => { el.setAttribute("data-mam-mounted", ""); el.innerHTML = drawerInner(el.getAttribute("data-mam-drawer")); });
    syncSend();
  }
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; Promise.resolve().then(() => { queued = false; mount(); }); };
  const style = doc.createElement("style");
  style.textContent = ".mam-mic-on{background:#EF4444!important;color:#fff!important;border-color:#EF4444!important;animation:mamPulse 1.2s infinite}@keyframes mamPulse{0%{box-shadow:0 0 0 0 rgba(239,68,68,.55)}70%{box-shadow:0 0 0 10px rgba(239,68,68,0)}100%{box-shadow:0 0 0 0 rgba(239,68,68,0)}}" + ".mam-dots{display:inline-flex;gap:3px}.mam-dots i{width:6px;height:6px;border-radius:9999px;background:#94A3B8;animation:mamDot 1s infinite ease-in-out}.mam-dots i:nth-child(2){animation-delay:.15s}.mam-dots i:nth-child(3){animation-delay:.3s}@keyframes mamDot{0%,80%,100%{opacity:.3;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}";
  (doc.head || doc.documentElement).appendChild(style);
  const start = () => { mount(); new MutationObserver(schedule).observe(doc.body, { childList: true, subtree: true }); };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start); else start();

  g.MAM_CHAT = { core, state: S, hooks, toggleMic, toggleSpeak, stopSpeaking, threadHtml, composerHtml, drawerHtml, send, retry, newChat, refresh, load, processFile, mount,
    openConversation, openDrawer, loadOlder, loadMoreConvs, renameConv, deleteConv };
})();
