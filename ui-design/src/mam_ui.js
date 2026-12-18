/* <mam-ui> Măm chat / memory / eating-history hooks for the mobile product screens.
 * product_runtime.js calls these from its existing bind blocks (no new screens):
 *   M3-S04 chatChips(root)        quick-reply chips from the last /chat answer
 *   M1-S10 memoryRows(root)       "Măm nhớ gì về tôi" (GET /chat/memory) + "Xoá trí nhớ" (DELETE)
 *   M3-S07 historyInsights(root)  habit lines from GET /me/eating-history (≥2 data points only)
 *   M4-S02 foodMap(root, frame)   "Bản đồ của tôi" toggle layer from GET /me/food-map
 * Everything shown comes from those APIs; an empty answer shows an honest empty line.
 */
(function () {
  if (!(location.pathname === "/" || location.pathname === "/app" || location.pathname.startsWith("/app/"))) return;
  const H = window.escHtml || ((s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const J = window.escJs || ((s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, " "));
  const S = { mem: null, memOpen: false, memBusy: false, hist: null, map: null, myMap: false };
  const rerender = (ids) => { if (ids.includes(window.appState?.activeScreenId) && typeof window.renderStage === "function") window.renderStage(); };
  async function get(path) {
    const r = await fetch("/api/v1" + path);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || "HTTP " + r.status), { status: r.status });
    return d;
  }
  const chipCls = "px-3 py-1.5 rounded-full border border-[#FBBF24] text-[10px] font-bold text-[#1E293B] bg-[#FEF9C3]";

  const MAM_UI = (window.MAM_UI = {
    state: S,
    // ── M3-S01 header: greeting from the real clock (Asia/Ho_Chi_Minh) ─────────
    dayGreeting(root) {
      const el = [...root.querySelectorAll("div")].find((n) => !n.children.length && /^Chào buổi (sáng|trưa|chiều|tối),$/.test(n.textContent.trim()));
      if (!el) return;
      const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
      el.textContent = (h >= 5 && h < 10 ? "Chào buổi sáng" : h >= 10 && h < 14 ? "Chào buổi trưa" : h >= 14 && h < 17 ? "Chào buổi chiều" : h >= 17 && h < 22 ? "Chào buổi tối" : "Khuya rồi") + ",";
    },
    // ── M3-S04 ──────────────────────────────────────────────────────────────
    chatChips(root) {
      const qr = window.appState?.liveChatQuickReplies;
      const row = root.querySelector(".flex.flex-wrap.gap-1\\.5.justify-center");
      if (!row || !Array.isArray(qr) || !window.appState.liveChatQuery) return;
      // Server chips replace the two sample prompts; "Quay món ngẫu nhiên" stays.
      row.querySelectorAll('button[onclick*="sendMamChat("]').forEach((b) => b.remove());
      const html = qr.slice(0, 3).map((c) => c.action === "show_memory"
        ? `<button type="button" data-mam-chip onclick="goScreen('M1-S10')" class="${chipCls}">${H(c.label)}</button>`
        : `<button type="button" data-mam-chip onclick="window.LIVE_APP && LIVE_APP.sendMamChat('${H(J(c.query || c.label))}')" class="${chipCls}">${H(c.label)}</button>`).join("")
        + `<button type="button" data-mam-chip data-mam-reset onclick="MAM_UI.newChat()" class="px-3 py-1.5 rounded-full border border-[#E2E8F0] text-[10px] font-bold text-[#64748B] bg-white">Cuộc trò chuyện mới</button>`;
      row.insertAdjacentHTML("afterbegin", html);
    },
    async newChat() {
      try { await fetch("/api/v1/chat/session", { method: "DELETE" }); } catch (_) {}
      Object.assign(window.appState, { liveChatQuery: "", liveChatReply: "", liveChatOptions: [], liveChatSource: null, liveChatQuickReplies: null });
      if (window.LIVE_APP?.resetChat) window.LIVE_APP.resetChat();
      rerender(["M3-S04", "M3-S05"]);
    },

    // ── M1-S10 ──────────────────────────────────────────────────────────────
    memoryRows(root) {
      if (!S.mem && !S.memBusy) MAM_UI.loadMemory();
      const box = document.createElement("div");
      box.className = "bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] divide-y divide-[#E2E8F0] space-y-3";
      box.setAttribute("data-mam-memory", "");
      const m = S.mem;
      const count = m && !m.error ? (m.facts || []).length + (m.habit_lines || []).length : null;
      const sub = !m ? "Đang tải…" : m.error ? "Chưa tải được. Bấm để thử lại." : count ? `${count} điều Măm đang ghi nhớ` : "Măm chưa ghi nhớ gì về bạn";
      let list = "";
      if (S.memOpen && m && !m.error) {
        const items = [...(m.facts || []).map((f) => f.label), ...(m.habit_lines || []).map((l) => "Thói quen: " + l)];
        list = `<ul class="pt-2 space-y-1 text-[11px] text-[#334155] list-disc pl-4">${items.length ? items.map((t) => `<li>${H(t)}</li>`).join("") : '<li class="list-none -ml-4 text-[#64748B]">Kể Măm nghe bạn thích hay không ăn được món gì, Măm sẽ nhớ cho lần sau.</li>'}</ul>`
          + (m.note ? `<div class="pt-1 text-[10px] text-[#64748B]">${H(m.note)}</div>` : "")
          + '<div class="pt-1 text-[10px] text-[#64748B]">Dị ứng lấy từ Hồ sơ khẩu vị và lọc theo thành phần món khai báo — luôn hỏi lại quán nếu dị ứng nặng.</div>';
      }
      box.innerHTML = `<div class="pt-1"><button type="button" onclick="MAM_UI.toggleMemory()" aria-expanded="${S.memOpen}" class="w-full flex justify-between items-center text-left"><div><b>Măm nhớ gì về tôi</b><div class="text-[10px] text-[#64748B]">${H(sub)}</div></div><span class="font-bold text-[#F59E0B]">${S.memOpen ? "Thu gọn" : "Xem →"}</span></button>${list}</div>`
        + `<div class="flex justify-between items-center pt-3"><div><b>Xoá trí nhớ của Măm</b><div class="text-[10px] text-[#64748B]">Xoá sở thích Măm đã ghi; lịch sử cũ không còn được dùng để gợi ý</div></div><button type="button" onclick="MAM_UI.clearMemory()" ${count === 0 ? 'disabled style="opacity:.5"' : ""} class="font-bold text-[#BE123C]">Xoá</button></div>`;
      const del = root.lastElementChild;
      if (del) del.before(box);
      else root.append(box);
    },
    async loadMemory() {
      S.memBusy = true;
      try { S.mem = await get("/chat/memory"); } catch (e) { S.mem = { error: e.message }; }
      S.memBusy = false;
      rerender(["M1-S10"]);
    },
    toggleMemory() {
      if (S.mem?.error) { S.mem = null; return MAM_UI.loadMemory(); }
      S.memOpen = !S.memOpen;
      rerender(["M1-S10"]);
    },
    async clearMemory() {
      if (!window.confirm("Xoá toàn bộ điều Măm đã ghi nhớ về bạn? Dị ứng trong Hồ sơ khẩu vị vẫn giữ nguyên.")) return;
      try {
        const r = await fetch("/api/v1/chat/memory", { method: "DELETE" });
        if (!r.ok) throw new Error("HTTP " + r.status);
        S.mem = null; S.hist = null; S.map = null; S.memOpen = true;
        Object.assign(window.appState, { liveChatQuickReplies: null });
      } catch (_) { window.alert("Chưa xoá được. Kiểm tra mạng rồi thử lại."); }
      MAM_UI.loadMemory();
    },

    // ── M3-S07 ──────────────────────────────────────────────────────────────
    historyInsights(root) {
      if (!S.hist) {
        S.hist = { loading: true };
        get("/me/eating-history?limit=1").then((d) => { S.hist = d; }, () => { S.hist = { error: true }; }).then(() => rerender(["M3-S07"]));
      }
      const ins = S.hist.insights;
      const lines = ins?.lines || [];
      if (S.hist.loading || S.hist.error || !ins) return;
      const box = document.createElement("div");
      box.setAttribute("data-mam-insights", "");
      box.className = "bg-[#FEF9C3] p-3 rounded-2xl border border-[#FDE68A] space-y-1";
      box.innerHTML = `<div class="font-extrabold text-[11px]">Thói quen ăn uống của bạn</div>`
        + (lines.length ? `<ul class="text-[10px] text-[#334155] space-y-0.5">${lines.slice(0, 5).map((l) => `<li>• ${H(l)}</li>`).join("")}</ul>`
          : `<div class="text-[10px] text-[#64748B]">${ins.meals_total ? `Đã ghi ${ins.meals_total} bữa. Ghi thêm vài bữa để Măm nhận ra thói quen.` : 'Bấm "Đã ăn" sau mỗi bữa để Măm nhận ra thói quen của bạn.'}</div>`);
      const head = root.firstElementChild;
      if (head) head.after(box);
    },

    // ── M4-S02 ──────────────────────────────────────────────────────────────
    foodMap(root, frame) {
      if (!frame) return;
      const items = (S.map?.items || []).filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)));
      const bar = document.createElement("div");
      bar.className = "flex items-center justify-between gap-2";
      bar.setAttribute("data-mam-foodmap", "");
      const sub = !S.myMap ? "Quán bạn đã ăn, đặt bàn hoặc đã thích"
        : !S.map ? "Đang tải…" : S.map.error ? "Chưa tải được bản đồ của bạn." : items.length ? `${items.length} quán · ${S.map.total_visits || 0} lượt ăn` : "Chưa có quán nào trong lịch sử ăn uống của bạn.";
      bar.innerHTML = `<div class="text-[10px] text-[#64748B]">${H(sub)}</div><button type="button" role="switch" aria-checked="${S.myMap}" onclick="MAM_UI.toggleMyMap()" class="px-3 py-1.5 rounded-full text-[10px] font-bold ${S.myMap ? "bg-[#FBBF24] text-[#0F172A]" : "bg-white border border-[#E2E8F0] text-[#1E293B]"}">Bản đồ của tôi</button>`;
      frame.before(bar);
      if (!S.myMap || !items.length) return;
      // The layer: only the user's own places, in the original pin style.
      const pins = [...frame.querySelectorAll("button.absolute")];
      const tpl = pins[pins.length - 1];
      if (!tpl) return;
      pins.forEach((n) => n.remove());
      const slots = ["top-6 left-8", "top-16 right-6", "bottom-10 left-12", "bottom-6 right-10", "top-1/2 left-1/3"];
      items.slice(0, 20).forEach((p, i) => {
        const n = tpl.cloneNode(true);
        n.textContent = p.name + " · " + (p.visits ? p.visits + " lần ăn" : p.bookings ? "đã đặt bàn" : p.orders ? "đã đặt món" : "đã thích");
        n.setAttribute("onclick", `P2.place('${J(p.place_id)}')`);
        n.className = n.className.replace(/\b(top|left|bottom|right)-[\w/]+\b/g, "").trim() + " " + slots[i % slots.length];
        Object.assign(n.dataset, { mapPin: "", lat: p.lat, lng: p.lng });
        if (i >= 1) n.dataset.mapExtra = "";
        frame.append(n);
      });
      const c = S.map.center;
      frame.dataset.liveMap = JSON.stringify({ center: c && Number.isFinite(Number(c.lat)) ? { lat: Number(c.lat), lng: Number(c.lng), radius_m: null } : null,
        pins: items.slice(0, 20).map((p) => ({ id: p.place_id, lat: Number(p.lat), lng: Number(p.lng) })) });
    },
    async toggleMyMap() {
      S.myMap = !S.myMap;
      if (S.myMap && !S.map) {
        rerender(["M4-S02"]);
        try { S.map = await get("/me/food-map"); } catch (e) { S.map = { error: e.message, items: [] }; }
      }
      rerender(["M4-S02"]);
    },
  });
})();
