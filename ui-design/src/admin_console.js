/* Khu Quản trị — console inside the ORIGINAL M9 screens (docs/plan/ADMIN_AUDIT.md). No new screen:
 * every part is mounted through window.M9FormsParts (admin_forms.js) into the screen's own content area.
 *   M9-S01  "Số liệu hệ thống" tiles ← GET /admin/stats (real DB counts, each with its source note)
 *   M9-S02  original dish table → search / filter / paging + Ẩn·Hiện + "Nhãn dị ứng" (locked inferred tags)
 *   M9-S04  "Quản lý quán" table (search / status / paging + Ẩn·Hiện) and audited claim review (/admin/claims)
 *   M9-S07  search / status filter / paging over the original campaign cards (confirm in P2.moderateAd)
 *   M9-S08  users table (search / vai trò / trạng thái / paging, đổi vai user·owner·admin, khóa·mở)
 *   M9-S09  "Dọn dữ liệu demo" in two steps (counts + token, then the typed phrase)
 * Every write asks for confirmation and a reason (written to the audit log by the server).
 * window.ADMIN_GATE: the clean "sign in" card for a blocked admin screen (no inner admin menu). */
(function () {
  "use strict";
  const H = (s) => (window.escHtml ? window.escHtml(s) : String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]));
  const BTN = "px-3 py-1.5 rounded-full font-extrabold text-[11px] whitespace-nowrap";
  const BTN_Y = BTN + " bg-[#FBBF24] text-[#0F172A]";
  const BTN_W = BTN + " bg-white border border-[#E2E8F0] text-[#0F172A]";
  const BTN_R = BTN + " bg-white border border-[#FECDD3] text-[#BE123C]";
  const INPUT = "w-full p-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] focus:outline-none";
  const PILL = { green: "bg-[#DCFCE7] text-[#15803D]", rose: "bg-[#FFE4E6] text-[#BE123C]", yellow: "bg-[#FEF3C7] text-[#B45309]",
    blue: "bg-[#DBEAFE] text-[#1D4ED8]", gray: "bg-[#F1F5F9] text-[#475569]", dark: "bg-[#0F172A] text-white", sky: "bg-[#E0F2FE] text-[#075985]" };
  const pill = (t, c = "gray") => `<span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold whitespace-nowrap ${PILL[c] || PILL.gray}">${H(t)}</span>`;
  const fmtN = (n) => (n == null ? "—" : Number(n).toLocaleString("vi-VN"));
  const fmtT = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"; };
  const money = (v) => (v == null ? "—" : Number(v).toLocaleString("vi-VN") + "đ");

  // ── gate: a blocked admin screen shows only a sign-in card ─────────────────
  const ADMIN_IDS = /^(M9|M10|M17)-S\d+$/;
  const ADMIN_GATE = {
    isAdminScreen: (id) => ADMIN_IDS.test(String(id || "")),
    html(id, status) {
      const K = window.UI_KIT;
      const head = K && K.mobileHeader ? K.mobileHeader("Quản trị", "", "M3-S01") : "";
      const role = window.APP_NAV && window.APP_NAV.role;
      const signedIn = status === 403 && !!role && role !== "guest"; // a guest session also gets 403
      return `<div class="p-4 space-y-3.5 bg-white text-[#0F172A] text-xs" data-admin-gate>${head}
        <div class="p-5 rounded-3xl bg-[#F8FAFC] border border-[#E2E8F0] text-center space-y-3" role="alert">
          ${K && K.mascotSVG ? K.mascotSVG("mam", "w-20 h-24 mx-auto") : ""}
          <div class="font-extrabold text-sm">Mục này chỉ dành cho quản trị viên</div>
          <p class="text-[11px] text-[#64748B]">${signedIn ? "Tài khoản đang dùng chưa được cấp quyền quản trị. Đăng nhập bằng tài khoản quản trị để tiếp tục." : "Đăng nhập bằng tài khoản quản trị để tiếp tục."}</p>
          <button type="button" onclick="goScreen('M1-S01')" class="w-full py-3 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Đăng nhập</button>
          <button type="button" onclick="goScreen('M3-S01')" class="w-full py-2 rounded-full bg-white border border-[#E2E8F0]">Về trang chủ</button>
        </div></div>`;
    },
  };
  window.ADMIN_GATE = ADMIN_GATE;

  // ── confirm dialog (every write) ─────────────────────────────────────────────
  function confirmDialog(o) {
    return new Promise((resolve) => {
      const wrap = document.createElement("div");
      wrap.dataset.adminConfirm = "";
      wrap.className = "fixed inset-0 flex items-center justify-center p-4";
      wrap.style.cssText = "z-index:9999;background:rgba(15,23,42,.45)";
      wrap.innerHTML = `<div role="dialog" aria-modal="true" aria-label="${H(o.title)}" class="bg-white rounded-2xl p-5 w-full space-y-3 text-xs text-[#0F172A] shadow-xl" style="max-width:440px">
        <div class="font-extrabold text-sm">${H(o.title)}</div>
        ${o.message ? `<p class="text-[#475569]">${o.messageHtml ? o.message : H(o.message)}</p>` : ""}
        ${o.body || ""}
        ${o.reason === false ? "" : `<label class="block space-y-1"><span class="font-bold">${H(o.reasonLabel || "Lý do (ghi vào nhật ký)")}</span><textarea data-c-reason rows="2" maxlength="1000" class="${INPUT}" placeholder="Bắt buộc">${H(o.reasonValue || "")}</textarea></label>`}
        ${o.typed ? `<label class="block space-y-1"><span class="font-bold">Gõ chính xác: <code class="px-1 rounded bg-[#F1F5F9]">${H(o.typed)}</code></span><input data-c-typed class="${INPUT}" autocomplete="off"></label>` : ""}
        <div data-c-err class="text-[#BE123C]" role="status" aria-live="polite"></div>
        <div class="flex justify-end gap-2"><button type="button" data-c-no class="${BTN_W}">Hủy</button><button type="button" data-c-ok class="${o.danger ? "px-3 py-1.5 rounded-full font-extrabold text-[11px] bg-[#BE123C] text-white" : BTN_Y}">${H(o.confirmLabel || "Xác nhận")}</button></div></div>`;
      document.body.append(wrap);
      const done = (v) => { wrap.remove(); document.removeEventListener("keydown", esc); resolve(v); };
      const esc = (e) => { if (e.key === "Escape") done(null); };
      document.addEventListener("keydown", esc);
      const err = wrap.querySelector("[data-c-err]");
      wrap.querySelector("[data-c-no]").onclick = () => done(null);
      wrap.addEventListener("click", (e) => { if (e.target === wrap) done(null); });
      wrap.querySelector("[data-c-ok]").onclick = () => {
        const reason = (wrap.querySelector("[data-c-reason]")?.value || "").trim();
        if (o.reason !== false && reason.length < (o.minReason || 3)) { err.textContent = `Cần lý do (ít nhất ${o.minReason || 3} ký tự).`; return; }
        if (o.typed && wrap.querySelector("[data-c-typed]").value.trim() !== o.typed) { err.textContent = "Chưa gõ đúng cụm xác nhận."; return; }
        const extra = o.read ? o.read(wrap) : null;
        if (extra && extra.error) { err.textContent = extra.error; return; }
        done({ reason, ...(extra || {}) });
      };
      (wrap.querySelector("[data-c-reason]") || wrap.querySelector("[data-c-ok]")).focus();
    });
  }

  // ── paged table (search, filters, pager) ─────────────────────────────────────
  function grid(host, C, cfg) { // host: a container, or null with cfg.table (the screen's own table)
    const st = { offset: 0, limit: cfg.limit || 20, total: 0, rows: [] };
    const filters = (cfg.filters || []).map((f) => f.type === "search"
      ? `<label class="block space-y-1 ${f.wide ? "md:col-span-2" : ""}"><span class="font-bold">${H(f.label)}</span><input type="search" name="${H(f.name)}" placeholder="${H(f.placeholder || "")}" class="${INPUT}" aria-label="${H(f.label)}"></label>`
      : `<label class="block space-y-1"><span class="font-bold">${H(f.label)}</span><select name="${H(f.name)}" class="${INPUT}" aria-label="${H(f.label)}">${f.options.map(([v, t]) => `<option value="${H(v)}" ${v === (f.value || "") ? "selected" : ""}>${H(t)}</option>`).join("")}</select></label>`).join("");
    const head = `<div class="flex flex-wrap items-center justify-between gap-2"><div class="font-extrabold text-sm">${H(cfg.title)}</div><div data-g-count class="text-[10px] text-[#64748B]"></div></div>
      ${cfg.note ? `<p class="text-[10px] text-[#64748B]">${H(cfg.note)}</p>` : ""}
      <form data-g-filters class="grid grid-cols-2 md:grid-cols-${Math.min(6, (cfg.filters || []).length + 1 + (cfg.filters || []).filter((f) => f.wide).length)} gap-2 items-end">${filters}<button type="submit" class="${BTN_Y} py-2">Lọc</button></form>`;
    const foot = `<div class="flex flex-wrap items-center justify-between gap-2"><div data-g-msg role="status" aria-live="polite" class="text-[11px] text-[#BE123C]"></div>
        <div class="flex items-center gap-2"><button type="button" data-g-prev class="${BTN_W}">‹ Trước</button><span data-g-page class="text-[10px] text-[#64748B]"></span><button type="button" data-g-next class="${BTN_W}">Sau ›</button></div></div>`;
    if (cfg.table) {
      // Reuse the screen's ORIGINAL table (its header and row style stay); extra columns are appended.
      const t = cfg.table, card = t.parentElement;
      card.dataset.adminGrid = cfg.key;
      const tr = t.querySelector("thead tr"), have = tr.children.length;
      cfg.columns.slice(have).forEach((c) => tr.insertAdjacentHTML("beforeend", `<th class="p-3.5" data-g-extra>${H(c.label)}</th>`));
      t.querySelector("tbody").dataset.gBody = "";
      t.style.minWidth = (cfg.minWidth || 640) + "px";
      const scroll = document.createElement("div");
      scroll.className = "overflow-x-auto";
      t.before(scroll); scroll.append(t);
      scroll.insertAdjacentHTML("beforebegin", `<div class="p-4 space-y-3 border-b border-[#E2E8F0]">${head}</div>`);
      scroll.insertAdjacentHTML("afterend", `<div class="p-3 border-t border-[#E2E8F0]">${foot}</div>`);
      host = card;
    } else {
      host.innerHTML = `<div class="bg-white p-4 rounded-2xl border border-[#E2E8F0] space-y-3 shadow-sm" data-admin-grid="${H(cfg.key)}">${head}
      <div class="overflow-x-auto -mx-1 px-1"><table class="w-full text-left text-[11px]" style="min-width:${cfg.minWidth || 640}px">
        <thead class="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]"><tr>${cfg.columns.map((c) => `<th class="p-2.5 font-bold">${H(c.label)}</th>`).join("")}</tr></thead>
        <tbody data-g-body class="divide-y divide-[#F1F5F9]"></tbody></table></div>${foot}</div>`;
    }
    const $ = (s) => host.querySelector(s);
    const form = $("[data-g-filters]"), body = $("[data-g-body]"), msg = $("[data-g-msg]");
    const query = () => { const q = new URLSearchParams(cfg.fixed || {}); new FormData(form).forEach((v, k) => { if (String(v).trim()) q.set(k, String(v).trim()); }); q.set("limit", st.limit); q.set("offset", st.offset); return q; };
    async function load() {
      body.innerHTML = `<tr><td colspan="${cfg.columns.length}" class="p-4 text-center text-[#64748B]">Đang tải…</td></tr>`;
      try {
        const r = await C.api(cfg.path + "?" + query());
        st.rows = r[cfg.key] || r.items || []; st.total = r.total || 0;
        body.innerHTML = st.rows.length ? st.rows.map((row, i) => `<tr data-g-row="${i}" class="align-top">${cfg.columns.map((c) => `<td class="${cfg.table ? "p-3.5" : "p-2.5"} ${c.cls || ""}">${c.render(row)}</td>`).join("")}</tr>`).join("")
          : `<tr><td colspan="${cfg.columns.length}" class="p-4 text-center text-[#64748B]">Không có kết quả phù hợp.</td></tr>`;
        const from = st.total ? st.offset + 1 : 0, to = st.offset + st.rows.length;
        $("[data-g-count]").textContent = fmtN(st.total) + " kết quả";
        $("[data-g-page]").textContent = from + "–" + to + " / " + fmtN(st.total);
        $("[data-g-prev]").disabled = st.offset <= 0; $("[data-g-next]").disabled = to >= st.total;
        [$("[data-g-prev]"), $("[data-g-next]")].forEach((b) => (b.style.opacity = b.disabled ? "0.45" : "1"));
        if (cfg.after) cfg.after(st);
      } catch (e) {
        body.innerHTML = `<tr><td colspan="${cfg.columns.length}" class="p-4 text-center text-[#BE123C]">${H(e.status === 403 ? "Vai trò này không có quyền xem mục này." : e.message || "Chưa tải được.")}</td></tr>`;
      }
    }
    let timer;
    form.addEventListener("submit", (e) => { e.preventDefault(); st.offset = 0; load(); });
    form.addEventListener("change", (e) => { if (e.target.tagName === "SELECT") { st.offset = 0; load(); } });
    form.addEventListener("input", (e) => { if (e.target.type === "search") { clearTimeout(timer); timer = setTimeout(() => { st.offset = 0; load(); }, 400); } });
    $("[data-g-prev]").onclick = () => { st.offset = Math.max(0, st.offset - st.limit); load(); };
    $("[data-g-next]").onclick = () => { st.offset += st.limit; load(); };
    body.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-act]");
      if (!b || b.disabled) return;
      const row = st.rows[Number(b.closest("[data-g-row]")?.dataset.gRow)];
      if (!row) return;
      msg.textContent = "";
      try {
        const out = await cfg.onAction(b.dataset.act, row, b);
        if (out) { msg.style.color = "#15803D"; msg.textContent = out; await load(); if (cfg.changed) cfg.changed(); }
      } catch (err) { msg.style.color = "#BE123C"; msg.textContent = err.message || "Chưa lưu được."; }
    });
    load();
    return { load, st };
  }
  // A write after the confirm dialog; returns the success text (or null when cancelled).
  async function confirmed(C, opts, path, body, okText) {
    const c = await confirmDialog(opts);
    if (!c) return null;
    const r = await C.api(path, "POST", { ...body, ...(c.payload || {}), reason: c.reason });
    return typeof okText === "function" ? okText(r) : okText;
  }

  // ── M9-S01: real counts ───────────────────────────────────────────────────────
  function statsSection(root, C) {
    const workspace = root.lastElementChild;
    const kpis = workspace?.children[1];
    if (!kpis || workspace.querySelector("[data-admin-stats]")) return;
    const box = document.createElement("div");
    box.dataset.adminStats = "";
    box.className = "bg-white p-4 rounded-2xl border border-[#E2E8F0] space-y-3 shadow-sm";
    box.innerHTML = '<div class="font-extrabold">Số liệu hệ thống (từ cơ sở dữ liệu)</div><p class="text-[11px] text-[#64748B]">Đang tải…</p>';
    kpis.after(box);
    C.api("/admin/stats").then((s) => {
      const tile = (go, label, value, sub, title) => `<button type="button" ${go ? `onclick="goScreen('${go}')"` : ""} title="${H(title || "")}" class="text-left p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#FBBF24] ${go ? "" : "cursor-default"}" style="width:100%">
          <div class="text-[10px] text-[#64748B] font-bold">${H(label)}</div><div class="text-base font-extrabold">${H(value)}</div><div class="text-[10px] text-[#64748B]">${H(sub)}</div></button>`;
      const u = s.users, p = s.places, d = s.dishes;
      box.innerHTML = `<div class="flex flex-wrap items-center justify-between gap-2"><div class="font-extrabold">Số liệu hệ thống (từ cơ sở dữ liệu)</div><span class="text-[10px] text-[#64748B]">Cập nhật ${H(fmtT(s.generated_at))}</span></div>
        <div class="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          ${tile("M9-S08", "Người dùng", fmtN(u.total), `${fmtN(u.by_group.user)} người dùng · ${fmtN(u.by_group.owner)} chủ quán · ${fmtN(u.by_group.admin)} quản trị${u.locked ? " · " + fmtN(u.locked) + " bị khóa" : ""}`, fmtN(u.guests) + " phiên khách không tính · " + fmtN(u.new_7d) + " tài khoản mới 7 ngày")}
          ${tile("M9-S04", "Quán", fmtN(p.total), `${fmtN(p.verified)} đã xác minh · ${fmtN(p.paused)} tạm dừng · ${fmtN(p.hidden)} đang ẩn`)}
          ${tile("M9-S02", "Món", fmtN(d.total), `${fmtN(d.drinks)} đồ uống · ${fmtN(d.demo)} demo · ${fmtN(d.hidden)} đang ẩn`, fmtN(d.with_recipe) + " món có công thức")}
          ${tile(null, "Lượt chat Măm", fmtN(s.mam_chat.user_messages), fmtN(s.mam_chat.conversations) + " cuộc trò chuyện đã lưu", s.mam_chat.note)}
          ${tile(null, "Ảnh AI hôm nay", fmtN(s.ai_images.today), fmtN(s.ai_images.users_today) + " người dùng · " + fmtN(s.ai_images.llm_tokens_total) + " token cộng dồn", s.ai_images.note)}
          ${tile(null, "Đặt bàn", fmtN(s.bookings.total), (s.bookings.demo ? fmtN(s.bookings.demo) + " demo · " : "") + fmtN(s.bookings.cancelled) + " đã hủy")}
          ${tile(null, "Chuyển đặt món / gọi / chỉ đường", fmtN(s.order_redirects.total), fmtN(s.order_redirects.last_7d) + " trong 7 ngày", s.order_redirects.note)}
          ${tile("M9-S07", "Quảng cáo chờ duyệt", fmtN(s.ads.pending_review), fmtN(s.ads.active) + " đang chạy / " + fmtN(s.ads.total))}
          ${tile("M9-S04", "Nhận quán chờ duyệt", fmtN(s.claims.pending_review), fmtN(s.claims.total) + " yêu cầu")}
          ${tile("M9-S06", "Báo cáo chờ xử lý", fmtN(s.reports.pending), fmtN(s.reports.total) + " báo cáo · " + fmtN(s.ocr.pending_review) + " OCR chờ")}
        </div><p class="text-[10px] text-[#94A3B8]">Đếm trực tiếp từ cơ sở dữ liệu lúc tải trang; rê chuột lên ô để xem nguồn và giới hạn của số đo.</p>`;
    }).catch((e) => { box.innerHTML = `<div class="font-extrabold">Số liệu hệ thống</div><p class="text-[11px] text-[#BE123C]">${H(e.status === 403 ? "Vai trò này không xem được số liệu hệ thống." : "Chưa tải được số liệu.")}</p>`; });
  }

  // ── M9-S02: dish library ─────────────────────────────────────────────────────
  const REGION_VI = { bac: "Miền Bắc", trung: "Miền Trung", nam: "Miền Nam" };
  const ALLERGEN_VI = { shrimp: "Tôm", shellfish: "Hải sản có vỏ", shrimp_paste: "Mắm tôm/ruốc", fish: "Cá", egg: "Trứng", soy: "Đậu nành", peanut: "Đậu phộng", gluten: "Gluten", dairy: "Sữa" };
  async function allergenDialog(C, row) {
    const v = (await C.api("/admin/dishes/" + encodeURIComponent(row.id) + "/allergens")).dish;
    const boxes = v.vocabulary.map((t) => {
      const locked = v.locked.includes(t), on = v.allergen_tags.includes(t);
      return `<label class="flex items-start gap-2 p-2 rounded-xl border ${locked ? "border-[#FECDD3] bg-[#FFF1F2]" : "border-[#E2E8F0]"}">
        <input type="checkbox" data-tag="${H(t)}" ${on || locked ? "checked" : ""} ${locked ? "disabled" : ""} class="mt-0.5 accent-[#FBBF24]">
        <span><b>${H(v.labels[t] || t)}</b>${locked ? ` · 🔒 không bỏ được: ${H(v.because[t].join(", "))}` : ""}</span></label>`;
    }).join("");
    const c = await confirmDialog({ title: "Nhãn dị ứng · " + row.name, minReason: 5, confirmLabel: "Lưu nhãn",
      message: "Nhãn khóa 🔒 suy ra từ tên món/nguyên liệu nên không bỏ được (lọc dị ứng cứng). Lưu xong máy chủ chạy lại audit dị ứng toàn catalogue.",
      body: `<div class="grid grid-cols-1 gap-1.5" style="max-height:46vh;overflow:auto">${boxes}</div>`,
      read: (w) => ({ payload: { allergen_tags: [...w.querySelectorAll("[data-tag]")].filter((x) => x.checked).map((x) => x.dataset.tag) } }) });
    if (!c) return null;
    try {
      const r = await C.api("/admin/dishes/" + encodeURIComponent(row.id) + "/allergens", "POST", { allergen_tags: c.payload.allergen_tags, reason: c.reason });
      return "Đã lưu nhãn " + row.name + (r.added.length ? " · thêm " + r.added.map((t) => ALLERGEN_VI[t] || t).join(", ") : "") + (r.removed.length ? " · bỏ " + r.removed.map((t) => ALLERGEN_VI[t] || t).join(", ") : "") +
        ". Audit dị ứng: " + fmtN(r.audit.checked) + " món, " + fmtN(r.audit.missing_count) + " thiếu nhãn.";
    } catch (e) { if (e.status === 422) throw new Error(e.message); throw e; }
  }
  function dishTable(root, C) {
    const content = root.lastElementChild?.lastElementChild;
    const table = content?.querySelector("table");
    if (!table || content.querySelector("[data-admin-grid=dishes]")) return;
    grid(null, C, {
      table,
      key: "dishes", title: "Thư viện món (tìm kiếm · lọc · phân trang)", path: "/admin/catalog/dishes", limit: 15, minWidth: 820,
      filters: [{ type: "search", name: "q", label: "Tìm món", placeholder: "Tên món hoặc mã", wide: true },
        { name: "region", label: "Vùng miền", options: [["", "Tất cả"], ["bac", "Miền Bắc"], ["trung", "Miền Trung"], ["nam", "Miền Nam"]] },
        { name: "visibility", label: "Hiển thị", options: [["", "Tất cả"], ["visible", "Đang hiện"], ["hidden", "Đang ẩn"]] },
        { name: "allergen", label: "Nhãn dị ứng", options: [["", "Tất cả"], ...Object.entries(ALLERGEN_VI)] }],
      columns: [
        { label: "Món ăn", render: (d) => `<b>${H(d.name)}</b> ${d.category === "drink" ? pill("Đồ uống", "blue") : ""} ${d.is_demo ? pill("Dữ liệu demo", "sky") : ""} ${d.hidden ? pill("Đang ẩn", "rose") : ""}<div class="text-[10px] text-[#94A3B8]">${H(d.id)}${d.has_recipe ? " · có công thức" : ""}</div>` },
        { label: "Vùng miền", render: (d) => H(REGION_VI[d.region] || d.region || "—") },
        { label: "Tag Dị ứng (Hard Filter)", render: (d) => d.allergen_tags.length ? d.allergen_tags.map((t) => pill(ALLERGEN_VI[t] || t, "yellow")).join(" ") : pill("Không có nhãn", "green") },
        { label: "Kcal & Giá", render: (d) => H((d.calories ?? "—") + " kcal · " + money(d.ref_price)) },
        { label: "Vector DB", render: (d) => (d.has_embedding ? '<span class="font-mono text-[10px] text-[#16A34A]">pgvector ✔</span>' : '<span class="text-[10px] text-[#94A3B8]" title="Chưa tạo vector tìm kiếm cho món này.">Chưa có vector · sắp có</span>') },
        { label: "Thao tác", render: (d) => `<div class="flex flex-wrap gap-1.5"><button type="button" data-act="allergens" class="${BTN_W}">Nhãn dị ứng</button>${d.hidden ? `<button type="button" data-act="show" class="${BTN_Y}">Hiện lại</button>` : `<button type="button" data-act="hide" class="${BTN_R}">Ẩn món</button>`}</div>` },
      ],
      onAction: (act, d) => act === "allergens" ? allergenDialog(C, d)
        : confirmed(C, { title: (act === "hide" ? "Ẩn món " : "Hiện lại món ") + d.name + "?", danger: act === "hide",
          message: act === "hide" ? "Món sẽ biến mất khỏi mọi màn người dùng (gợi ý, khám phá, chat, thực đơn) cho tới khi hiện lại." : "Món xuất hiện lại theo đúng các bộ lọc an toàn như trước.",
          confirmLabel: act === "hide" ? "Ẩn món" : "Hiện lại" }, "/admin/dishes/" + encodeURIComponent(d.id) + "/visibility", { hidden: act === "hide" },
        act === "hide" ? "Đã ẩn " + d.name + "." : "Đã hiện lại " + d.name + "."),
    });
  }

  // ── M9-S04: places + claims ──────────────────────────────────────────────────
  const PLACE_ST = { verified: ["Đã xác minh", "green"], pending: ["Chờ xác minh", "yellow"], paused: ["Tạm dừng (báo cáo)", "rose"], hidden: ["Đang ẩn", "rose"], archived: ["Đã lưu trữ", "gray"] };
  function placeTable(root, C) {
    const content = root.lastElementChild?.lastElementChild;
    if (!content || content.querySelector("[data-admin-grid=places]")) return;
    const host = document.createElement("div");
    host.className = "mt-4";
    const editor = content.querySelector("[data-place-editor]");
    if (editor) editor.before(host); else content.append(host);
    grid(host, C, {
      key: "places", title: "Quản lý quán (tìm kiếm · lọc · phân trang)", path: "/admin/catalog/places", limit: 10, minWidth: 720,
      filters: [{ type: "search", name: "q", label: "Tìm quán", placeholder: "Tên, địa chỉ hoặc mã", wide: true },
        { name: "status", label: "Trạng thái", options: [["", "Tất cả"], ["verified", "Đã xác minh"], ["pending", "Chờ xác minh"], ["paused", "Tạm dừng"], ["hidden", "Đang ẩn"], ["archived", "Đã lưu trữ"]] }],
      columns: [
        { label: "Quán", render: (p) => `<b>${H(p.name)}</b><div class="text-[10px] text-[#64748B]">${H(p.address)}</div><div class="text-[10px] text-[#94A3B8]">${H(p.id)}</div>` },
        { label: "Trạng thái", render: (p) => pill(...(PLACE_ST[p.status] || [p.status])) + (p.hidden && p.paused ? " " + pill("Tạm dừng", "rose") : "") },
        { label: "Báo cáo đóng cửa", render: (p) => fmtN(p.report_count) },
        { label: "Món trên menu", render: (p) => fmtN(p.menu_count) },
        { label: "Thao tác", render: (p) => `<div class="flex flex-wrap gap-1.5">${p.hidden ? `<button type="button" data-act="show" class="${BTN_Y}">Hiện lại</button>` : `<button type="button" data-act="hide" class="${BTN_R}">Ẩn quán</button>`}${content.querySelector("[name=place_pick]") ? `<button type="button" data-act="edit" class="${BTN_W}">Sửa hồ sơ</button>` : ""}</div>` },
      ],
      onAction: (act, p) => {
        if (act === "edit") {
          const pick = content.querySelector("[name=place_pick]");
          if (pick && [...pick.options].some((o) => o.value === p.id)) { pick.value = p.id; pick.dispatchEvent(new Event("change")); pick.scrollIntoView({ behavior: "smooth", block: "center" }); }
          return null;
        }
        return confirmed(C, { title: (act === "hide" ? "Ẩn quán " : "Hiện lại quán ") + p.name + "?", danger: act === "hide",
          message: act === "hide" ? "Quán biến mất khỏi Quán gần, bản đồ, gợi ý và đặt bàn cho tới khi hiện lại. Báo cáo và lịch sử giữ nguyên." : "Quán xuất hiện lại nếu vẫn đủ điều kiện (đã xác minh, không tạm dừng).",
          confirmLabel: act === "hide" ? "Ẩn quán" : "Hiện lại" }, "/admin/places/" + encodeURIComponent(p.id) + "/visibility", { hidden: act === "hide" },
        act === "hide" ? "Đã ẩn " + p.name + "." : "Đã hiện lại " + p.name + ".");
      },
    });
  }
  const CLAIM_ST = { pending_review: ["Chờ duyệt", "yellow"], approved: ["Đã duyệt", "green"], rejected: ["Đã từ chối", "rose"] };
  function claimsTable(root, id, d, C) {
    if (id !== "M9-S04" || C.role !== "super_admin" || root.querySelector("[data-admin-grid=claims]")) return;
    const content = root.lastElementChild?.lastElementChild;
    if (!content) return;
    const host = document.createElement("div");
    host.className = "mt-4";
    host.dataset.claimReview = "";
    content.insertBefore(host, content.querySelector("[data-admin-grid=places]")?.parentElement || content.querySelector("[data-place-editor]"));
    grid(host, C, {
      key: "claims", title: "Yêu cầu nhận quán của chủ quán", path: "/admin/claims", limit: 10, minWidth: 680,
      note: "Duyệt cấp quyền Chủ quán cho tài khoản gửi yêu cầu tại quán đó; quán đã có chủ thì chỉ từ chối được. Mọi quyết định ghi vào nhật ký.",
      filters: [{ type: "search", name: "q", label: "Tìm", placeholder: "Tên quán hoặc người gửi" },
        { name: "status", label: "Trạng thái", value: "pending_review", options: [["pending_review", "Chờ duyệt"], ["approved", "Đã duyệt"], ["rejected", "Đã từ chối"], ["all", "Tất cả"]] }],
      columns: [
        { label: "Quán", render: (c) => `<b>${H(c.place_name || c.place_id)}</b>${c.is_demo ? " " + pill("Dữ liệu demo", "sky") : ""}<div class="text-[10px] text-[#94A3B8]">${H(c.place_id)}</div>` },
        { label: "Người gửi", render: (c) => H((c.claimant && (c.claimant.name || c.claimant.phone_masked)) || "Tài khoản đã xóa") + (c.claimant?.phone_masked && c.claimant?.name ? `<div class="text-[10px] text-[#64748B]">${H(c.claimant.phone_masked)}</div>` : "") },
        { label: "Ghi chú", render: (c) => H(c.note || "—") + (c.reject_reason ? `<div class="text-[10px] text-[#BE123C]">${H(c.reject_reason)}</div>` : "") },
        { label: "Gửi lúc", render: (c) => H(fmtT(c.created_at)) },
        { label: "Trạng thái", render: (c) => pill(...(CLAIM_ST[c.status] || [c.status])) },
        { label: "Thao tác", render: (c) => c.status === "pending_review" ? `<div class="flex flex-wrap gap-1.5"><button type="button" data-act="approve" class="${BTN_Y}">✓ Duyệt</button><button type="button" data-act="reject" class="${BTN_R}">Từ chối</button></div>` : "—" },
      ],
      onAction: (act, c) => confirmed(C, { title: (act === "approve" ? "Duyệt yêu cầu nhận " : "Từ chối yêu cầu nhận ") + (c.place_name || c.place_id) + "?",
        danger: act === "reject", confirmLabel: act === "approve" ? "Duyệt & cấp quyền" : "Từ chối",
        message: act === "approve" ? "Tài khoản gửi yêu cầu sẽ quản lý quán này với vai trò Chủ quán." : "Người gửi thấy lý do từ chối trong mục Nhận quán." },
      "/admin/claims/" + encodeURIComponent(c.id) + "/" + act, {}, act === "approve" ? "Đã duyệt và cấp quyền chủ quán." : "Đã từ chối yêu cầu."),
    });
  }

  // ── M9-S07: filter + paging over the original campaign cards ─────────────────
  function adsToolbar(root, d) {
    const content = root.lastElementChild?.lastElementChild;
    if (!content || !d.ads || content.querySelector("[data-ads-toolbar]")) return;
    const cards = [...content.children].filter((n) => n.querySelector("[data-ad-reason], button"));
    if (cards.length < 2) return;
    cards.forEach((n, i) => { const a = d.ads.items[i]; if (a) { n.dataset.adStatus = a.status; n.dataset.adText = [a.title, a.dish_name, a.place_name, a.id].join(" ").toLowerCase(); } });
    const bar = document.createElement("div");
    bar.dataset.adsToolbar = "";
    bar.className = "bg-white p-3 rounded-2xl border border-[#E2E8F0] shadow-sm grid grid-cols-2 md:grid-cols-4 gap-2 items-end mb-3";
    const AD = [["", "Tất cả"], ["pending_review", "Chờ duyệt"], ["active", "Đang chạy"], ["paused", "Tạm dừng"], ["rejected", "Đã từ chối"]];
    bar.innerHTML = `<label class="block space-y-1 md:col-span-2"><span class="font-bold">Tìm chiến dịch</span><input type="search" data-ad-q class="${INPUT}" placeholder="Tên, món, quán hoặc mã"></label>
      <label class="block space-y-1"><span class="font-bold">Trạng thái</span><select data-ad-st class="${INPUT}">${AD.map(([v, t]) => `<option value="${v}">${t}${v ? " (" + (d.ads.counts?.[v] || 0) + ")" : ""}</option>`).join("")}</select></label>
      <div class="flex items-center gap-2 justify-end"><button type="button" data-ad-prev class="${BTN_W}">‹</button><span data-ad-page class="text-[10px] text-[#64748B]"></span><button type="button" data-ad-next class="${BTN_W}">›</button></div>
      <p class="col-span-2 md:col-span-4 text-[10px] text-[#64748B]">Chỉ chiến dịch đạt đủ tiêu chí mới duyệt được; khi phân phối, tài trợ tối đa ${H(d.ads.serving_rules?.max_sponsored_ratio || "1/3")} số slot và luôn có nhãn "Tài trợ".</p>`;
    content.prepend(bar);
    const PER = 5; let page = 0;
    const draw = () => {
      const q = bar.querySelector("[data-ad-q]").value.trim().toLowerCase(), s = bar.querySelector("[data-ad-st]").value;
      const match = cards.filter((n) => (!s || n.dataset.adStatus === s) && (!q || n.dataset.adText.includes(q)));
      page = Math.min(page, Math.max(0, Math.ceil(match.length / PER) - 1));
      cards.forEach((n) => (n.hidden = true));
      match.slice(page * PER, page * PER + PER).forEach((n) => (n.hidden = false));
      bar.querySelector("[data-ad-page]").textContent = (match.length ? page * PER + 1 : 0) + "–" + Math.min(match.length, page * PER + PER) + " / " + match.length;
      bar.querySelector("[data-ad-prev]").disabled = page === 0; bar.querySelector("[data-ad-next]").disabled = (page + 1) * PER >= match.length;
    };
    bar.addEventListener("input", () => { page = 0; draw(); });
    bar.querySelector("[data-ad-prev]").onclick = () => { page--; draw(); };
    bar.querySelector("[data-ad-next]").onclick = () => { page++; draw(); };
    draw();
  }

  // ── M9-S08: users ───────────────────────────────────────────────────────────
  const GROUP = { user: ["Người dùng", "gray"], owner: ["Chủ quán", "green"], admin: ["Quản trị", "dark"] };
  const ROLE_VI = { consumer: "Người dùng", user: "Người dùng (cũ)", merchant: "Chủ quán (cũ)", merchant_owner: "Chủ quán", merchant_staff: "Nhân viên quán",
    content_moderator: "Biên tập nội dung", ops_admin: "Vận hành", super_admin: "Quản trị cấp cao", admin: "Quản trị" };
  function usersTable(host, C, changed) {
    return grid(host, C, {
      key: "users", title: "Người dùng (tìm kiếm · lọc · phân trang)", path: "/admin/users", limit: 15, minWidth: 660, changed,
      note: "Đổi vai và khóa/mở tài khoản cần lý do; mọi thao tác ghi vào nhật ký (ai, lúc nào, làm gì). Không tự đổi vai hay tự khóa chính mình.",
      filters: [{ type: "search", name: "q", label: "Tìm", placeholder: "Tên, email, SĐT hoặc mã", wide: true },
        { name: "role", label: "Vai trò", options: [["", "Tất cả"], ["user", "Người dùng"], ["owner", "Chủ quán"], ["admin", "Quản trị"]] },
        { name: "status", label: "Trạng thái", options: [["", "Tất cả"], ["active", "Đang hoạt động"], ["locked", "Đã khóa"]] }],
      columns: [
        { label: "Tài khoản", render: (u) => `<b>${H(u.name || "Chưa đặt tên")}</b><div class="text-[10px] text-[#64748B]">${H([u.email, u.phone_masked].filter(Boolean).join(" · ") || "—")}</div><div class="text-[10px] text-[#94A3B8]">${H(u.id)} · tạo ${H(fmtT(u.created_at))}</div>` },
        { label: "Vai trò", render: (u) => pill(...GROUP[u.group] || [u.role]) + `<div class="text-[10px] text-[#94A3B8] mt-0.5">${H(ROLE_VI[u.role] || u.role)}</div>` },
        { label: "Trạng thái", render: (u) => u.locked ? pill("Đã khóa", "rose") + `<div class="text-[10px] text-[#BE123C] mt-0.5">${H(u.locked_reason || "")}</div>` : pill("Hoạt động", "green") },
        { label: "Thao tác", render: (u) => `<div class="flex flex-wrap gap-1.5 items-center"><select data-role-for="${H(u.id)}" aria-label="Vai trò mới cho ${H(u.name || u.id)}" class="p-1.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[11px]">${[["user", "Người dùng"], ["owner", "Chủ quán"], ["admin", "Quản trị"]].map(([v, t]) => `<option value="${v}" ${u.group === v ? "selected" : ""}>${t}</option>`).join("")}</select><button type="button" data-act="role" class="${BTN_W}">Đổi vai</button>${u.locked ? `<button type="button" data-act="unlock" class="${BTN_Y}">Mở khóa</button>` : `<button type="button" data-act="lock" class="${BTN_R}">Khóa</button>`}</div>` },
      ],
      onAction: (act, u, btn) => {
        if (act === "role") {
          const role = btn.closest("tr").querySelector("[data-role-for]").value;
          if (role === u.group) throw new Error("Chọn vai trò khác vai trò hiện tại.");
          return confirmed(C, { title: "Đổi vai " + (u.name || u.id) + " thành " + GROUP[role][0] + "?", confirmLabel: "Đổi vai",
            message: role === "admin" ? "Quản trị cấp cao xem và sửa được toàn bộ khu Quản trị." : role === "owner" ? "Chủ quán vào được khu Quản lý quán." : "Tài khoản mất quyền quản lý quán / quản trị." },
          "/admin/users/" + encodeURIComponent(u.id) + "/role", { role }, "Đã đổi vai trò.");
        }
        return confirmed(C, { title: (act === "lock" ? "Khóa tài khoản " : "Mở khóa tài khoản ") + (u.name || u.id) + "?", danger: act === "lock",
          message: act === "lock" ? "Tài khoản bị từ chối ở mọi thao tác (kể cả đọc hồ sơ) cho tới khi mở khóa. Dữ liệu không bị xóa." : "Tài khoản dùng lại được bình thường.",
          confirmLabel: act === "lock" ? "Khóa" : "Mở khóa" }, "/admin/users/" + encodeURIComponent(u.id) + "/" + act, {}, act === "lock" ? "Đã khóa tài khoản." : "Đã mở khóa tài khoản.");
      },
    });
  }

  // ── M9-S09: demo clean-up (2 steps) ───────────────────────────────────────────
  function demoCleanup(root, C) {
    const content = root.lastElementChild?.lastElementChild;
    if (!content || C.role !== "super_admin" || content.parentElement.querySelector("[data-admin-demo]")) return;
    const box = document.createElement("div");
    box.dataset.adminDemo = "";
    box.className = "mt-4 bg-white p-4 rounded-2xl border border-[#FECDD3] space-y-3 shadow-sm text-[#0F172A]";
    box.innerHTML = `<div class="font-extrabold text-sm">Dọn dữ liệu demo</div>
      <p class="text-[11px] text-[#64748B]">Xóa mọi dòng đánh dấu "Dữ liệu demo" (món/đồ uống demo, liên kết menu demo, bản ghi demo của các module). Không đụng dữ liệu thật. Cần 2 bước: kiểm tra số dòng, rồi gõ cụm xác nhận.</p>
      <div data-demo-step></div>
      <button type="button" data-demo-check class="${BTN_W}">Bước 1 · Kiểm tra dữ liệu demo</button>
      <div data-demo-msg role="status" aria-live="polite" class="text-[11px]"></div>`;
    content.after(box);
    const step = box.querySelector("[data-demo-step]"), msg = box.querySelector("[data-demo-msg]");
    box.querySelector("[data-demo-check]").onclick = async () => {
      msg.textContent = "Đang đếm…"; msg.style.color = "#64748B";
      try {
        const r = await C.api("/admin/demo-data");
        msg.textContent = "";
        step.innerHTML = `<div class="grid grid-cols-3 gap-2">${[["Món & đồ uống demo", r.counts.dishes], ["Liên kết menu demo", r.counts.place_dishes], ["Bản ghi module demo", r.counts.module_records]].map(([l, n]) => `<div class="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]"><div class="text-[10px] text-[#64748B] font-bold">${l}</div><div class="text-base font-extrabold">${fmtN(n)}</div></div>`).join("")}</div>
          ${r.purged_at ? `<p class="text-[10px] text-[#64748B]">Lần dọn trước: ${H(fmtT(r.purged_at))}.</p>` : ""}
          <p class="text-[10px] text-[#64748B]">${H(r.env_note)}</p>
          ${r.total ? `<button type="button" data-demo-purge class="px-3 py-1.5 rounded-full font-extrabold text-[11px] bg-[#BE123C] text-white">Bước 2 · Xóa ${fmtN(r.total)} dòng demo…</button>` : `<p class="text-[11px] font-bold text-[#15803D]">Không còn dữ liệu demo.</p>`}`;
        const b = step.querySelector("[data-demo-purge]");
        if (b) b.onclick = async () => {
          const c = await confirmDialog({ title: "Xóa vĩnh viễn " + fmtN(r.total) + " dòng dữ liệu demo?", danger: true, minReason: 5, typed: r.confirm_text, confirmLabel: "Xóa dữ liệu demo",
            message: "Không hoàn tác được. Chỉ các dòng có cờ demo bị xóa; mã xác nhận bước 1 hết hạn sau " + Math.round(r.expires_in_s / 60) + " phút." });
          if (!c) return;
          try {
            const out = await C.api("/admin/demo-data/purge", "POST", { confirm_token: r.confirm_token, confirm_text: r.confirm_text, reason: c.reason });
            step.innerHTML = ""; msg.style.color = "#15803D";
            msg.textContent = `Đã xóa ${fmtN(out.removed.dishes)} món, ${fmtN(out.removed.place_dishes)} liên kết menu, ${fmtN(out.removed.module_records)} bản ghi module demo. Đã ghi nhật ký.`;
          } catch (e) { msg.style.color = "#BE123C"; msg.textContent = e.message; }
        };
      } catch (e) { msg.style.color = "#BE123C"; msg.textContent = e.status === 403 ? "Chỉ Quản trị cấp cao được dọn dữ liệu demo." : e.message; }
    };
  }

  function mount(root, id, d, C) {
    if (id === "M9-S01" && ["content_moderator", "ops_admin", "super_admin"].includes(C.role)) statsSection(root, C);
    if (id === "M9-S02" && C.canContent) dishTable(root, C);
    if (id === "M9-S04" && C.canOps) placeTable(root, C);
    if (id === "M9-S07") adsToolbar(root, d);
    if (id === "M9-S09") demoCleanup(root, C);
  }
  window.AdminConsole = { confirm: confirmDialog, grid, usersTable, pill };
  // claimsTable replaces the M6 card (live/m6.js) with the audited /admin/claims flow — same place on M9-S04.
  window.M9FormsParts = { ...(window.M9FormsParts || {}), adminConsole: mount, claims: claimsTable };
})();
