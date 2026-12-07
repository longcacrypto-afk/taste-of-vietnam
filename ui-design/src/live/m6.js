/* M6 live wiring — Merchant Portal M6-S01..M6-S09 (GET/POST/PUT/PATCH/DELETE /api/v1/merchant/...).
 * The original templates (screens_web_m6_m7.js, UI_KIT.merchantShell) are bound to API data.
 * The desktop "merchant" tab belongs to the M7 module and is not mounted here. */
(function () {
  // Allergen codes → Vietnamese (an owner never reads "shrimp_paste").
  const ALG_VI = { shrimp: "tôm", shellfish: "hải sản có vỏ", shrimp_paste: "mắm tôm/ruốc", fish: "cá", egg: "trứng", soy: "đậu nành", peanut: "đậu phộng", dairy: "sữa", milk: "sữa", gluten: "gluten (bột mì)", sesame: "mè" };
  const algVi = (tags) => (tags || []).map((t) => ALG_VI[t] || t).join(", ");
  // Local date (Asia/Ho_Chi_Minh) for the date inputs; the server checks the same day.
  const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  const askOk = async (title, message, label) => (window.AdminConsole?.confirm
    ? !!(await window.AdminConsole.confirm({ title, message, reason: false, danger: true, confirmLabel: label }))
    : window.confirm(title + "\n" + message));
  let cur = null; // place chosen in the portal (null = the API picks the first owned place)
  let ver = 0; // bumped after every write so every M6 screen reloads fresh data
  let days = 7; // M6-S08 window
  let ocrImage = ""; // M6-S06: chosen image name (image OCR runs as a labelled sandbox)
  let shown = null; // M6-S03: the place whose profile is on screen
  const P = (extra = "") => {
    const q = [cur ? "place_id=" + encodeURIComponent(cur) : "", extra].filter(Boolean).join("&");
    return q ? "?" + q : "";
  };
  const key = () => (cur || "-") + ":" + ver;
  const num = (n) => Number(n || 0).toLocaleString("vi-VN");
  const pct = (v) => (v === null || v === undefined ? "—" : (v > 0 ? "+" : "") + String(v).replace(".", ",") + "%");
  const STATUS_VARIANT = { open: "green", closed: "rose", unknown: "yellow", stale: "orange" };
  const ROLE_VARIANT = { owner: "dark", manager: "purple", staff: "blue" };

  async function guarded(ctx, job) {
    try {
      return await job();
    } catch (e) {
      if (e.status === 401 || e.status === 403) return { needLogin: true, status: e.status };
      throw e;
    }
  }
  async function withShell(ctx, job) {
    const branches = await ctx.api("/merchant/branches").catch((e) => {
      if (e.status === 401 || e.status === 403) return { branches: [] };
      throw e;
    });
    const out = await guarded(ctx, job);
    const base = { branches: branches.branches || [], demo: !!branches.is_demo };
    return out && out.needLogin ? { ...base, ...out } : { ...base, data: out };
  }
  // The runtime widens only frozen *previews* of desktop designs (widenPreview); a live
  // desktop screen would stay squeezed in the 480px phone frame. Same rule, module-local.
  function widen() {
    setTimeout(() => {
      if (window.innerWidth <= 768) return;
      const st = document.getElementById("stage-container");
      const frame = st && st.querySelector(".phone-frame");
      if (frame) frame.style.setProperty("max-width", "100%", "important");
      const aside = st && st.querySelector("aside");
      if (aside && aside.querySelector("nav")) aside.style.setProperty("display", "flex", "important");
    }, 0);
  }
  const main = (root, ctx) => ctx.$(".lg\\:col-span-9", root);
  const body = (root, ctx) => {
    const m = main(root, ctx);
    return m && m.lastElementChild;
  };
  /** Sidebar + top bar: real place name, branch count, place switcher, honest copy. */
  function shell(root, ctx, d, placeId, demo) {
    widen();
    const br = d.branches || [];
    const place = br.find((b) => b.id === placeId) || br[0];
    const brand = ctx.$("aside .text-\\[\\#4ADE80\\]", root);
    if (brand) brand.textContent = place ? "● " + place.name + (place.is_verified ? " (Đã xác minh)" : "") : "● Chưa gán quán";
    ctx.$$("aside nav button", root).forEach((b) => {
      if ((b.getAttribute("onclick") || "").includes("M6-S04")) {
        const s = ctx.$("span span:last-child", b);
        if (s) s.textContent = "Chi nhánh (" + br.length + ")";
      }
    });
    const tip = ctx.$("aside .text-\\[10px\\].text-gray-300", root);
    if (tip) tip.innerHTML = '<b class="text-[#FBBF24] block">Bếp AI Hỗ trợ Quán</b>Dán chữ trên bảng giá để AI tách món & giá, món chưa chắc sẽ chờ duyệt.';
    const top = main(root, ctx)?.firstElementChild;
    const titleRow = top && ctx.$("div > div.flex", top);
    if (titleRow && demo) titleRow.insertAdjacentHTML("beforeend", ctx.demoPill());
    if (top && br.length > 1) {
      const opts = br.map((b) => `<option value="${ctx.H(b.id)}" ${b.id === place?.id ? "selected" : ""}>${ctx.H(b.name)} · ${ctx.H(b.role_label)}</option>`).join("");
      top.lastElementChild?.classList.add("flex-wrap");
      top.lastElementChild?.insertAdjacentHTML("afterbegin", `<select aria-label="Chọn quán" onchange="P2.live.M6.pickPlace(this.value)" class="px-2.5 py-1.5 rounded-xl bg-white border border-[#E2E8F0] text-[11px] font-bold w-full md:w-auto md:max-w-[220px]">${opts}</select>`);
    }
    return place;
  }
  // Blocked (guest, customer, staff on an owner-only page): only the invite card, never the
  // portal frame (sidebar, top bar, KPI cards) — QA 02/12.
  function needLogin(root, ctx, d) {
    const staff = !!d.branches?.length;
    const signedIn = !!window.TOV_AUTH?.role?.() && window.TOV_AUTH.role() !== "guest";
    const msg = staff ? "Mục này dành cho Chủ quán / Quản lý. Nhân viên chỉ báo Còn món / Tạm hết ở màn Thực đơn và xử lý Đặt bàn."
      : signedIn ? "Tài khoản này chưa quản lý quán nào. Gửi yêu cầu nhận quán kèm bằng chứng; quản trị viên duyệt xong là bạn quản lý được quán."
      : "Đăng nhập bằng số điện thoại (hoặc Google) để quản lý quán của bạn.";
    const btn = staff ? `<button onclick="goScreen('M6-S05')" class="px-5 py-2.5 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Mở Thực đơn & Giá</button>`
      : `<button onclick="goScreen('M6-S01')" class="px-5 py-2.5 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">${signedIn ? "Nhận quán của tôi" : "Đăng nhập / Nhận quán"}</button>`;
    root.className = "max-w-lg mx-auto my-6 px-2 text-xs";
    root.setAttribute("data-m6-gate", "");
    root.innerHTML = `<div class="bg-white p-6 rounded-3xl border border-[#E2E8F0] text-center space-y-3 shadow-sm">${ctx.K.mascotSVG("bep", "w-16 h-20 mx-auto")}<div class="font-extrabold text-base text-[#0F172A]">Quản lý quán</div><div class="text-[12px] text-[#475569]">${ctx.H(msg)}</div>${btn}</div>`;
    return root;
  }
  const subtitle = (root, ctx, t) => ctx.text(ctx.$("p.text-\\[11px\\]", main(root, ctx)?.firstElementChild || root), t);
  const title = (root, ctx, t) => ctx.text(ctx.$("h3", main(root, ctx)?.firstElementChild || root), t);
  // Writes go through XHR (not the global fetch wrapper) so the server's Vietnamese validation
  // message reaches the owner ("Cần ngày kết thúc", "Món mới phải khai báo nhãn dị ứng"…).
  function send(path, method = "GET", body) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open(method, "/api/v1" + path);
      x.setRequestHeader("Content-Type", "application/json");
      let tok = ""; try { tok = localStorage.getItem("tov_token") || ""; } catch (_) {}
      if (tok) x.setRequestHeader("Authorization", "Bearer " + tok);
      x.onload = () => {
        let d = {}; try { d = JSON.parse(x.responseText || "{}"); } catch (_) {}
        if (x.status >= 200 && x.status < 300) resolve(d);
        else reject(Object.assign(new Error(d.error || "Chưa thực hiện được."), { status: x.status, data: d }));
      };
      x.onerror = () => reject(Object.assign(new Error("Mất kết nối. Kiểm tra mạng rồi thử lại."), { status: 0 }));
      x.send(body === undefined ? null : JSON.stringify(body));
    });
  }
  async function write(ctx, job, msg) {
    ctx.status("Đang xử lý…");
    try {
      const out = await job();
      ver++;
      document.getElementById("p2-action-status")?.remove();
      if (msg) ctx.status(typeof msg === "function" ? msg(out) : msg);
      ctx.reload();
      return out;
    } catch (e) {
      ctx.status(e.status === 401 ? "Phiên đăng nhập đã hết. Hãy đăng nhập lại." : e.status === 403 ? (e.message || "Tài khoản chưa có quyền với quán này.") : (e.message || "Chưa thực hiện được."));
      return null;
    }
  }
  const BK_TONE = { pending: "yellow", confirmed: "green", rejected: "rose" };
  function bookingsBlock(ctx, bk) {
    const can = true; // the API answers 403 for roles without booking rights
    const rows = (bk.items || []).map((x) => {
      const pend = x.is_upcoming && x.place_status === "pending";
      const extras = [x.has_baby_chair ? "Ghế em bé" : "", x.ac_room ? "Phòng lạnh" : ""].filter(Boolean).join(" · ");
      return `<div class="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5" data-m6-booking="${ctx.H(x.id)}"><div class="flex justify-between items-start gap-2"><div class="min-w-0"><b class="text-sm">${ctx.H(x.time)} · ${ctx.H(x.date.split("-").reverse().join("/"))} · ${num(x.party_size)} khách</b><div class="text-[11px] text-[#64748B]">${ctx.H(x.customer?.name || "Khách")}${x.customer?.phone_masked ? " · " + ctx.H(x.customer.phone_masked) : ""}${extras ? " · " + extras : ""}${x.is_demo ? " · Dữ liệu demo" : ""}</div>${x.note ? `<div class="text-[11px]">“${ctx.H(x.note)}”</div>` : ""}${x.place_reason ? `<div class="text-[11px] text-[#B91C1C]">Lý do: ${ctx.H(x.place_reason)}</div>` : ""}</div>${pill(ctx, x.status_label, BK_TONE[x.place_status] || "yellow")}</div>${pend && can ? `<div class="flex flex-wrap gap-2 items-center"><button type="button" onclick="P2.live.M6.confirmBooking('${ctx.J(x.id)}')" class="px-3 py-1.5 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold text-[11px]">Xác nhận</button><input type="text" maxlength="200" data-m6-reject="${ctx.H(x.id)}" placeholder="Lý do từ chối (khách sẽ thấy)" class="flex-1 min-w-[140px] p-1.5 rounded-lg border border-[#E2E8F0] text-[11px]"/><button type="button" onclick="P2.live.M6.rejectBooking('${ctx.J(x.id)}')" class="px-3 py-1.5 rounded-full bg-white border border-[#FECACA] text-[#B91C1C] font-bold text-[11px]">Từ chối</button></div>` : ""}</div>`;
    }).join("");
    return `<div id="m6-bookings" class="bg-white rounded-2xl p-4 border border-[#E2E8F0] space-y-3 shadow-sm" data-m6-bookings><div class="flex justify-between items-center"><b class="text-sm">Đặt bàn sắp tới</b><span class="text-[10px] text-[#64748B]">${num(bk.counts.waiting)} chờ xác nhận</span></div>${rows || `<div class="text-[11px] text-[#64748B]">${bk.bookable ? "Chưa có lượt đặt bàn sắp tới." : "Quán chưa mở nhận đặt bàn qua app."}</div>`}<div class="text-[10px] text-[#64748B]">${ctx.H(bk.notify_note || "")} Từ chối sẽ trả lại bàn.</div></div>`;
  }
  function reviewsBlock(ctx, rv) {
    const rows = (rv.items || []).slice(0, 30).map((x) => `<div class="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5" data-m6-review="${ctx.H(x.id)}"><div class="flex justify-between items-center gap-2"><b class="text-sm min-w-0 truncate">${ctx.H(x.author_name)}${x.verified ? " · đã ghé quán" : ""}</b>${pill(ctx, "★ " + x.rating, "yellow")}</div><div class="text-[11px]">${ctx.H(x.text || "")}</div><div class="text-[10px] text-[#64748B]">${ctx.H(String(x.visited_at || "").slice(0, 10).split("-").reverse().join("/"))}${x.is_demo ? " · Dữ liệu demo" : ""}</div>${x.reply ? `<div class="ml-3 p-2 rounded-lg bg-white border border-[#E2E8F0] text-[11px]"><b>Quán trả lời:</b> ${ctx.H(x.reply.text)}${rv.can_reply ? ` <button type="button" onclick="P2.live.M6.deleteReply('${ctx.J(x.id)}')" class="text-[10px] font-bold text-[#64748B] underline">Gỡ</button>` : ""}</div>` : rv.can_reply ? `<div class="flex gap-2"><input type="text" maxlength="500" data-m6-reply="${ctx.H(x.id)}" placeholder="Trả lời công khai dưới đánh giá" class="flex-1 min-w-0 p-1.5 rounded-lg border border-[#E2E8F0] text-[11px]"/><button type="button" onclick="P2.live.M6.replyReview('${ctx.J(x.id)}')" class="px-3 py-1.5 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold text-[11px]">Gửi</button></div>` : ""}</div>`).join("");
    return `<div id="m6-reviews" class="bg-white rounded-2xl p-4 border border-[#E2E8F0] space-y-3 shadow-sm" data-m6-reviews><div class="flex justify-between items-center"><b class="text-sm">Đánh giá của khách</b><span class="text-[10px] text-[#64748B]">${num(rv.unanswered)} chưa trả lời</span></div>${rows || '<div class="text-[11px] text-[#64748B]">Chưa có đánh giá.</div>'}${rv.can_reply ? "" : '<div class="text-[10px] text-[#64748B]">Vai trò nhân viên chỉ xem đánh giá.</div>'}</div>`;
  }
  const val = (sel) => document.querySelector(sel)?.value ?? "";
  const pill = (ctx, label, variant) => ctx.K.tagPill(ctx.H(label), variant);
  const greyPill = (ctx, label) => `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 bg-[#F1F5F9] text-[#64748B]">${ctx.H(label)}</span>`;
  const findPlaces = {}; // debounce holder
  let claimPick = null; // M6-S01: place chosen in the claim search
  const claimResults = (ctx, items) => items.length ? items.map((p) => `<button type="button" data-m6-pick="${ctx.H(p.id)}" onclick="P2.live.M6.pickClaim('${ctx.J(p.id)}')" class="w-full text-left p-2 rounded-xl border ${p.id === claimPick ? "border-[#FBBF24] bg-[#FEF3C7]" : "border-[#E2E8F0] bg-white"} text-[11px]"><b>${ctx.H(p.name)}</b><span class="block text-[10px] text-[#64748B]">${ctx.H(p.address || "")}${p.has_owner ? " · Đã có chủ quán (quản trị chỉ duyệt được nếu xử lý chủ cũ)" : ""}${p.my_claim_status === "pending_review" ? " · Bạn đã gửi, đang chờ duyệt" : ""}</span></button>`).join("") : '<div class="text-[11px] text-[#64748B]">Không thấy quán. Thử tên khác; quán chưa có trong danh mục cần đội vận hành thêm trước.</div>';
  // M6-S03 — weekly opening hours (one or two shifts a day, or closed) and the place's photos.
  const DAYS = [[1, "Thứ 2"], [2, "Thứ 3"], [3, "Thứ 4"], [4, "Thứ 5"], [5, "Thứ 6"], [6, "Thứ 7"], [0, "Chủ nhật"]];
  function hoursEditor(ctx, p, can) {
    const w = p.hours_weekly || null;
    const base = (p.hours_text || "").match(/^(\d{2}:\d{2}) – (\d{2}:\d{2})$/);
    const t = (v) => `<input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" value="${ctx.H(v || "")}" ${can ? "" : "disabled"} class="${input("w-16 text-center")}"/>`;
    const rows = DAYS.map(([d, label]) => {
      const day = w ? (w[d] ?? w[String(d)] ?? []) : base ? [[base[1], base[2]]] : [];
      const off = w ? !day.length : !base;
      const [a, b2] = [day[0] || [], day[1] || []];
      return `<div class="flex flex-wrap items-center gap-1.5" data-m6-day="${d}"><span class="w-16 font-bold">${label}</span>${t(a[0])}<span>–</span>${t(a[1])}<span class="text-[#94A3B8]">·</span>${t(b2[0])}<span>–</span>${t(b2[1])}<label class="flex items-center gap-1 text-[10px] font-bold text-[#64748B]"><input type="checkbox" data-m6-off ${off ? "checked" : ""} ${can ? "" : "disabled"}/> Nghỉ</label></div>`;
    }).join("");
    const src = p.hours_source === "merchant" && p.hours_updated_at ? `Giờ do quán cập nhật ${new Date(p.hours_updated_at).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}.` : p.hours_weekly ? "Giờ đã được đội vận hành xác minh." : "Chưa có giờ theo từng ngày: quán hiện là “Chưa rõ” trong gợi ý cho đến khi bạn lưu giờ.";
    return `<details class="mt-2 rounded-xl border border-[#E2E8F0] p-2.5 space-y-1.5" data-m6-hours oninput="this.dataset.dirty='1'" onchange="this.dataset.dirty='1'" ${p.hours_weekly ? "" : "open"}><summary class="font-bold text-[11px] cursor-pointer">Giờ từng ngày (ca 2 để trống nếu không nghỉ trưa)</summary>${can ? `<button type="button" onclick="P2.live.M6.fillHours()" class="mt-1 px-2.5 py-1 rounded-full bg-white border border-[#E2E8F0] text-[10px] font-bold">Chép khung giờ ở trên cho mọi ngày</button>` : ""}<div class="space-y-1.5 pt-1 text-[11px]">${rows}</div><div class="text-[10px] text-[#64748B]">${ctx.H(src)} Giờ đóng có thể là 24:00; ca qua nửa đêm ghi như 18:00 – 02:00.</div></details>`;
  }
  function photosBlock(ctx, ph, can) {
    if (!ph) return "";
    const items = ph.items.map((x) => `<figure class="relative w-20 shrink-0"><img src="${ctx.H(x.data_url)}" alt="${ctx.H(x.caption || "Ảnh quán")}" class="w-20 h-16 rounded-lg object-cover border border-[#E2E8F0]"/><figcaption class="text-[9px] text-[#B45309] font-bold">${ctx.H(x.status_label)}</figcaption>${can ? `<button type="button" aria-label="Xoá ảnh" onclick="P2.live.M6.deletePhoto('${ctx.J(x.id)}')" class="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-white/90 text-[#B91C1C] text-[11px] font-bold">×</button>` : ""}</figure>`).join("");
    return `<div class="pt-2 space-y-1.5" data-m6-photos><label class="font-bold text-[#64748B]">Ảnh quán (${ph.items.length}/${ph.max})</label><div class="flex gap-2 overflow-x-auto no-scrollbar">${items || '<div class="text-[11px] text-[#64748B]">Chưa có ảnh.</div>'}</div>${can && ph.items.length < ph.max ? `<div class="flex flex-wrap items-center gap-2"><input id="m6-photo-file" type="file" accept="image/jpeg,image/png,image/webp" class="text-[10px] max-w-[200px]"/><label class="flex items-center gap-1 text-[10px]"><input id="m6-photo-rights" type="checkbox"/> Ảnh do quán chụp / có quyền dùng</label><button type="button" onclick="P2.live.M6.uploadPhoto()" class="px-3 py-1.5 rounded-full bg-white border border-[#E2E8F0] text-[11px] font-extrabold">Tải ảnh lên</button></div>` : ""}<div class="text-[10px] text-[#64748B]">${ctx.H(ph.review_note)}</div></div>`;
  }
  function readHours() {
    const rows = [...document.querySelectorAll("[data-m6-day]")];
    if (!rows.length || document.querySelector("[data-m6-hours]")?.dataset.dirty !== "1") return null;
    const weekly = {};
    for (const r of rows) {
      const v = [...r.querySelectorAll('input[type="text"]')].map((i) => i.value.trim());
      const off = r.querySelector("[data-m6-off]").checked;
      const shifts = [];
      if (!off) { if (v[0] || v[1]) shifts.push([v[0], v[1]]); if (v[2] || v[3]) shifts.push([v[2], v[3]]); }
      weekly[r.dataset.m6Day] = shifts;
    }
    return { weekly };
  }
  const input = (cls = "") => `p-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] font-bold ${cls}`;

  window.TOV_LIVE.register("M6", {
    screens: {
      // ── M6-S01 login (phone OTP) + claim ─────────────────────────────────
      "M6-S01": {
        key: () => String(ver) + ":" + (window.TOV_AUTH?.role?.() || ""),
        async load(ctx) {
          try {
            return { me: await ctx.api("/merchant/me") };
          } catch (e) {
            if (e.status === 401 || e.status === 403) return { me: null, status: e.status, role: window.TOV_AUTH?.role?.() || "guest" };
            throw e;
          }
        },
        bind(html, d, ctx) {
          widen();
          const root = ctx.dom(html);
          const left = root.children[0], form = root.children[1];
          ctx.text(ctx.$("p", left), "Tiếp cận thực khách đang hỏi “Hôm nay ăn gì?” quanh quán của bạn.");
          const tip = ctx.$(".bg-white\\/10", left);
          if (tip) tip.innerHTML = '<b class="text-[#FBBF24] block">Bếp AI tách món từ bảng giá</b>Dán chữ trên bảng giá, AI tách tên món & giá; món chưa chắc sẽ chờ duyệt. Đọc ảnh đang ở chế độ thử.';
          const [phone, pass] = ctx.$$("input", form);
          const labels = ctx.$$("label", form);
          const btn = ctx.$("button", form);
          const me = d.me;
          if (me) {
            // Signed in: my places, my claims (status, withdraw), and the claim form with evidence.
            ctx.text(ctx.$("h3", form), me.places.length || me.admin ? "Cổng Quán của bạn" : "Nhận quán của bạn");
            const list = me.places.slice(0, 6).map((p) => `<div class="flex justify-between items-center gap-2 p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]"><span class="font-bold min-w-0 truncate">${ctx.H(p.name)}</span><span class="flex items-center gap-1 shrink-0">${pill(ctx, p.open_status?.label || "", STATUS_VARIANT[p.open_status?.status] || "yellow")}${pill(ctx, p.role_label, ROLE_VARIANT[p.role])}</span></div>`).join("");
            const CL = { pending_review: "yellow", approved: "green", rejected: "rose", withdrawn: "blue" };
            const claims = (me.claims || []).slice(0, 8).map((c) => `<div class="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] space-y-1" data-m6-claim="${ctx.H(c.id)}"><div class="flex justify-between items-center gap-2"><b class="min-w-0 truncate">${ctx.H(c.place_name)}</b>${pill(ctx, c.status_label, CL[c.status])}</div>${c.reject_reason ? `<div class="text-[#B91C1C]">Lý do: ${ctx.H(c.reject_reason)}</div>` : ""}${c.status === "pending_review" ? `<button type="button" onclick="P2.live.M6.withdraw('${ctx.J(c.id)}')" class="text-[10px] font-bold text-[#64748B] underline">Rút yêu cầu</button>` : ""}</div>`).join("");
            const claimForm = me.can_claim ? `<details ${me.places.length ? "" : "open"} class="rounded-2xl border border-dashed border-[#CBD5E1] p-3 space-y-2" data-m6-claim-form><summary class="font-extrabold cursor-pointer">${me.places.length ? "+ Nhận thêm quán" : "Gửi yêu cầu nhận quán"}</summary>
              <div class="space-y-2 pt-2">
                <label class="block text-[11px] font-bold text-[#64748B]">1. Tìm quán trong danh mục</label>
                <input id="m6-claim-q" type="search" maxlength="60" placeholder="Tên quán hoặc địa chỉ" oninput="P2.live.M6.findPlaces(this.value)" class="${input("w-full")}"/>
                <div id="m6-claim-results" class="space-y-1 max-h-44 overflow-y-auto">${claimResults(ctx, me.claimable || [])}</div>
                <label class="block text-[11px] font-bold text-[#64748B]">2. Bằng chứng (ít nhất một: SĐT quán, giấy phép, link ảnh)</label>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input id="m6-ev-name" type="text" maxlength="80" placeholder="Họ tên người liên hệ *" class="${input("w-full")}"/>
                  <select id="m6-ev-role" class="${input("w-full")}"><option value="owner">Tôi là chủ quán</option><option value="manager">Tôi là quản lý</option><option value="family">Người nhà chủ quán</option></select>
                  <input id="m6-ev-phone" type="tel" maxlength="20" placeholder="SĐT của quán (in trên biển hiệu)" class="${input("w-full")}"/>
                  <input id="m6-ev-license" type="text" maxlength="40" placeholder="Số giấy phép kinh doanh" class="${input("w-full")}"/>
                </div>
                <input id="m6-ev-link" type="url" maxlength="300" placeholder="https://… link ảnh giấy phép / biển hiệu (Drive, Zalo…)" class="${input("w-full")}"/>
                <input id="m6-claim-note" type="text" maxlength="300" placeholder="Ghi chú cho quản trị viên (tuỳ chọn)" class="${input("w-full")}"/>
                <div class="text-[10px] text-[#64748B]">${ctx.H(me.claim_rules || "")}</div>
              </div></details>` : "";
            phone.closest("div").outerHTML = `<div class="space-y-2">${me.is_demo ? ctx.demoPill() : ""}${me.admin ? '<div class="text-[11px] text-[#64748B]">Quản trị viên: xem được mọi quán.</div>' : ""}${list}${claims ? `<div class="text-[11px] font-bold text-[#64748B] pt-1">Yêu cầu nhận quán của bạn</div>${claims}` : ""}${claimForm}</div>`;
            pass.closest("div").outerHTML = `<button type="button" onclick="P2.live.M6.logout()" class="text-[11px] font-bold text-[#64748B] underline">Đăng xuất</button>`;
            if (me.places.length || me.admin) {
              btn.textContent = "✨ Vào Bảng Điều Khiển Quán →";
              btn.setAttribute("onclick", "goScreen('M6-S02')");
              if (me.can_claim) btn.insertAdjacentHTML("beforebegin", `<button type="button" onclick="P2.live.M6.claim()" class="w-full py-2.5 rounded-full bg-white border border-[#E2E8F0] font-extrabold">Gửi yêu cầu nhận thêm quán</button>`);
            } else {
              btn.textContent = "Gửi yêu cầu nhận quán";
              btn.setAttribute("onclick", "P2.live.M6.claim()");
            }
            return root;
          }
          // Phone + OTP (the core auth API); the original fields stay, the password field carries the OTP.
          phone.removeAttribute("readonly"); phone.setAttribute("value", ""); phone.type = "tel"; phone.id = "m6-login-phone";
          phone.setAttribute("placeholder", "VD: 0900 000 002");
          labels[1].textContent = "Mã OTP (thay cho mật khẩu)";
          pass.removeAttribute("readonly"); pass.setAttribute("value", ""); pass.type = "text"; pass.id = "m6-login-code";
          pass.setAttribute("inputmode", "numeric"); pass.setAttribute("maxlength", "6"); pass.setAttribute("placeholder", "Mã 6 số");
          phone.insertAdjacentHTML("afterend", `<button type="button" onclick="P2.live.M6.sendOtp()" class="mt-1.5 px-3 py-1.5 rounded-full bg-[#18181B] text-white text-[11px] font-bold">Gửi mã OTP</button><div id="m6-login-msg" class="text-[10px] text-[#64748B] mt-1"></div>`);
          if (d.status === 403 && d.role === "guest")
            btn.insertAdjacentHTML("beforebegin", `<div class="text-[11px] text-[#B45309] font-bold">Chế độ khách không nhận quán được: đăng nhập bằng số điện thoại để gửi yêu cầu nhận quán.</div>`);
          if (d.status === 403 && d.role && d.role !== "guest")
            btn.insertAdjacentHTML("beforebegin", `<div class="text-[11px] text-[#B45309] font-bold">Số đang đăng nhập chưa được cấp quyền chủ quán.</div>`);
          btn.textContent = "✨ Đăng nhập & Vào Cổng Quán →";
          btn.setAttribute("onclick", "P2.live.M6.verifyOtp()");
          return root;
        },
      },

      // ── M6-S02 overview ──────────────────────────────────────────────────
      "M6-S02": {
        key,
        load: (ctx) => withShell(ctx, async () => {
          const o = await ctx.api("/merchant/overview" + P());
          const q = P().replace(/^\?/, "") || "place_id=" + encodeURIComponent(o.place.id);
          const [real, bk, rv] = await Promise.all([ctx.api("/merchant/stats?" + q).catch(() => null),
            ctx.api("/merchant/bookings?" + q).catch(() => null), ctx.api("/merchant/reviews?" + q).catch(() => null)]);
          return { ...o, real, bk, rv };
        }),
        bind(html, d, ctx) {
          const root = ctx.dom(html);
          if (d.needLogin) return needLogin(root, ctx, d);
          const o = d.data;
          shell(root, ctx, d, o.place.id, o.is_demo);
          subtitle(root, ctx, `${o.place.name} · 7 ngày qua. Lượt gợi ý, chỉ đường, đặt món, gọi điện đếm từ dữ liệu thật trong app${o.is_demo ? " (+ số demo của quán mẫu)" : ""}.`);
          ctx.$$(".grid.grid-cols-2 > div", main(root, ctx)).forEach((card, i) => {
            const c = o.cards[i];
            if (!c) return;
            ctx.text(ctx.$(".truncate", card), c.label);
            const spans = ctx.$$(".text-base span", card);
            ctx.text(spans[0], num(c.value));
            if (spans[1]) {
              spans[1].textContent = pct(c.delta_pct);
              if (c.delta_pct < 0) spans[1].className = "text-[10px] font-bold text-[#DC2626]";
            }
            card.title = `Thật: ${num(c.real)} · Demo: ${num(c.demo)}`;
          });
          const b = body(root, ctx);
          const [chartCol, topCol] = ctx.$$(":scope > .grid > div", b);
          if (chartCol) {
            const tag = ctx.$(".flex.justify-between span:last-child", chartCol);
            if (tag) tag.outerHTML = pill(ctx, pct(o.chart.delta_pct) + " so với tuần trước", o.chart.delta_pct < 0 ? "rose" : "green");
            const vals = o.chart.days.map((x) => x.directions + x.orders);
            const max = Math.max(1, ...vals);
            const bar = ctx.$(".pt-3.pb-1", chartCol);
            if (bar) {
              const fresh = ctx.dom(ctx.K.barChart(vals.map((v) => Math.max(4, Math.round((v / max) * 100))), o.chart.days.map((x) => x.label), "#FBBF24", vals.length - 1));
              ctx.$$(".grid > div > span:first-child", fresh).forEach((s, i) => { s.textContent = num(vals[i]); });
              bar.replaceWith(fresh);
            }
            const donut = ctx.$(".flex.items-center.gap-4", chartCol);
            if (donut) {
              const colors = ["#FBBF24", "#22C55E", "#3B82F6", "#F97316"];
              const items = o.channels.items.map((c, i) => ({ label: ctx.H(c.label), pct: c.pct + "%", color: colors[i] }));
              const fresh = ctx.dom(ctx.K.donutChart("Chuyển đổi", num(o.channels.total), items));
              let off = 0;
              ctx.$$("circle", fresh).slice(1).forEach((c, i) => {
                const p = o.channels.items[i]?.pct || 0;
                c.setAttribute("stroke", colors[i]);
                c.setAttribute("stroke-dasharray", `${p} ${100 - p}`);
                c.setAttribute("stroke-dashoffset", String(-off));
                c.setAttribute("pathLength", "100");
                off += p;
              });
              donut.replaceWith(fresh);
            }
          }
          if (topCol) {
            const rows = ctx.$$(":scope > .flex", topCol), tpl = rows[0];
            rows.forEach((r) => r.remove());
            if (!o.top_dishes.length) topCol.insertAdjacentHTML("beforeend", '<div class="text-[11px] text-[#64748B]">Chưa có món trong thực đơn.</div>');
            o.top_dishes.forEach((t, i) => {
              const n = tpl.cloneNode(true);
              const im = ctx.$("img", n);
              if (t.img_key) ctx.img(im, t.img_key); else im.remove();
              ctx.text(ctx.$(".font-extrabold", n), `${i + 1}. ${t.name}`);
              ctx.text(ctx.$(".text-\\[10px\\]", n), `${num(t.impressions)} hiển thị · ${num(t.directions)} chỉ đường · ${num(t.orders)} đặt món`);
              ctx.text(ctx.$(":scope > span", n), ctx.money(t.price_vnd));
              topCol.append(n);
            });
          }
          // Today's work for the place: bookings waiting, reviews without a reply, real 7-day numbers.
          const r = o.real, bk = o.bk, rv = o.rv;
          const card = (go, title, big, sub, tone) => `<button type="button" onclick="${go.startsWith("#") ? `document.querySelector('${go}')?.scrollIntoView({behavior:'smooth'})` : `goScreen('${go}')`}" data-m6-card class="text-left bg-white p-4 rounded-2xl border ${tone} shadow-sm space-y-1"><div class="text-[11px] text-[#64748B] font-bold">${title}</div><div class="text-lg font-extrabold text-[#0F172A]">${big}</div><div class="text-[10px] text-[#64748B]">${sub}</div></button>`;
          b.insertAdjacentHTML("beforeend", `<div class="grid grid-cols-1 sm:grid-cols-3 gap-3" data-m6-today>${[
            bk ? card("#m6-bookings", "Đặt bàn chờ xác nhận", num(bk.counts.waiting), bk.counts.upcoming ? `${num(bk.counts.upcoming)} lượt sắp tới · ${num(bk.counts.confirmed)} đã xác nhận` : (bk.bookable ? "Chưa có lượt đặt bàn sắp tới" : "Quán chưa mở nhận đặt bàn qua app"), bk.counts.waiting ? "border-[#FBBF24]" : "border-[#E2E8F0]") : "",
            rv ? card("#m6-reviews", "Đánh giá chưa trả lời", num(rv.unanswered), rv.total ? `${num(rv.total)} đánh giá · ★ ${String(rv.avg_rating).replace(".", ",")}` : "Chưa có đánh giá", rv.unanswered ? "border-[#FBBF24]" : "border-[#E2E8F0]") : "",
            r ? card("M6-S08", "Số liệu thật 7 ngày", r.empty ? "Chưa có" : `${num(r.totals.views)} xem · ${num(r.totals.impressions)} gợi ý`, r.empty ? ctx.H(r.message) : `${num(r.totals.saves)} lượt lưu · ${num(r.totals.bookings)} đặt bàn`, "border-[#E2E8F0]") : "",
          ].join("")}</div>`);
          // Bookings and reviews are handled inline on the overview (owner rule: no new screens).
          if (bk) b.insertAdjacentHTML("beforeend", bookingsBlock(ctx, bk));
          if (rv) b.insertAdjacentHTML("beforeend", reviewsBlock(ctx, rv));
          return root;
        },
      },

      // ── M6-S03 profile & hours ───────────────────────────────────────────
      "M6-S03": {
        key,
        load: (ctx) => guarded(ctx, async () => {
          const br = await ctx.api("/merchant/branches");
          const id = cur || br.branches?.[0]?.id;
          if (!id) return { branches: [], demo: false, data: null };
          const [data, photos] = await Promise.all([ctx.api("/merchant/places/" + encodeURIComponent(id)),
            ctx.api("/merchant/places/" + encodeURIComponent(id) + "/photos").catch(() => null)]);
          return { branches: br.branches || [], demo: !!br.is_demo, data, photos };
        }),
        bind(html, d, ctx) {
          const root = ctx.dom(html);
          if (d.needLogin || !d.data) return needLogin(root, ctx, { status: 403, ...d });
          const p = d.data;
          shown = p.id;
          shell(root, ctx, d, p.id, d.demo);
          const can = p.role !== "staff";
          const [left, right] = ctx.$$(":scope > div > div", body(root, ctx));
          const [nameIn, hoursIn] = ctx.$$("input", left);
          nameIn.setAttribute("value", p.pending_change?.name || p.name); nameIn.setAttribute("data-m6", "name");
          hoursIn.setAttribute("value", p.pending_change?.hours_text || p.hours_text || ""); hoursIn.setAttribute("data-m6", "hours");
          hoursIn.setAttribute("placeholder", "06:00 – 22:00");
          if (can) { nameIn.removeAttribute("readonly"); hoursIn.removeAttribute("readonly"); }
          hoursIn.closest("div").insertAdjacentHTML("beforeend", hoursEditor(ctx, p, can));
          const pills = ctx.$(".flex.flex-wrap", left);
          const AM = [["has_ac", "Có máy lạnh", "blue"], ["has_parking", "Đậu xe miễn phí", "green"], ["has_kids_seat", "Ghế trẻ em", "yellow"]];
          pills.innerHTML = AM.map(([k, label, v]) => {
            const on = !!p.amenities[k];
            return `<button type="button" data-m6-am="${k}" data-on="${on}" data-label="${ctx.H(label)}" data-variant="${v}" ${can ? `onclick="P2.live.M6.toggleAmenity(this)"` : "disabled"} aria-pressed="${on}">${on ? ctx.K.tagPill("✔ " + ctx.H(label), v) : greyPill(ctx, "○ " + label)}</button>`;
          }).join("");
          const status = [pill(ctx, "● " + p.open_status.label, STATUS_VARIANT[p.open_status.status] || "yellow"),
            p.hours_verified ? pill(ctx, "Giờ đã xác minh", "mint") : greyPill(ctx, "Giờ chưa xác minh"),
            p.pending_change ? pill(ctx, "Thay đổi chờ quản trị duyệt", "orange") : ""].join("");
          left.insertAdjacentHTML("afterbegin", `<div class="flex flex-wrap gap-1.5">${status}</div>`);
          if (p.pending_change) left.insertAdjacentHTML("beforeend", `<div class="text-[10px] text-[#B45309]">Chờ duyệt: ${ctx.H([p.pending_change.name, p.pending_change.address].filter(Boolean).join(" · "))}. Tên và địa chỉ đổi sau khi đội vận hành xác minh.</div>`);
          left.insertAdjacentHTML("beforeend", photosBlock(ctx, d.photos, can));
          const linkIn = ctx.$("input", right);
          const label = ctx.$("label", right);
          if (label) label.textContent = "Deep-link GrabFood / ShopeeFood / Xanh SM Ngon";
          linkIn.setAttribute("value", p.links.grabfood); linkIn.setAttribute("data-m6", "grabfood"); linkIn.setAttribute("placeholder", "https://food.grab.com/vn/vi/restaurant/…");
          const more = [["shopeefood", "https://shopeefood.vn/…"], ["xanhsm", "https://xanhsm.com/…"]].map(([k, ph]) => {
            const n = linkIn.cloneNode(true);
            n.setAttribute("value", p.links[k]); n.setAttribute("data-m6", k); n.setAttribute("placeholder", ph);
            return n;
          });
          [linkIn, ...more].forEach((n) => { if (can) n.removeAttribute("readonly"); });
          linkIn.after(...more);
          linkIn.closest("div").insertAdjacentHTML("beforeend", `<div class="text-[10px] text-[#64748B] mt-1">Dán link trang quán (https) trên ${ctx.H((p.link_hosts?.grabfood || []).join(", "))}, ${ctx.H((p.link_hosts?.shopeefood || []).join(", "))} hoặc ${ctx.H((p.link_hosts?.xanhsm || []).join(", "))} — không dán trang chủ. Có link GrabFood/ShopeeFood, khách bấm "Đặt món" ở trang quán sẽ mở đúng quán. Để trống để gỡ link.</div>`);
          const save = ctx.$("button", right);
          if (can) {
            save.setAttribute("onclick", "P2.live.M6.saveProfile()");
            save.insertAdjacentHTML("afterend", `<button type="button" onclick="P2.live.M6.pause(${p.is_open ? "true" : "false"})" class="w-full py-2.5 rounded-full bg-white border border-[#E2E8F0] font-extrabold">${p.is_open ? "Tạm ngưng nhận khách (ẩn khỏi gợi ý)" : "Mở lại quán"}</button><div class="text-[10px] text-[#64748B]">Giờ mở cửa, tiện ích, link giao hàng và tạm ngưng áp dụng ngay (giờ mở cửa quyết định "Đang mở" trong gợi ý); tên và địa chỉ chờ đội vận hành xác minh.</div>`);
          } else {
            save.disabled = true; save.textContent = "Nhân viên chỉ xem hồ sơ quán";
          }
          return root;
        },
      },

      // ── M6-S04 branches ──────────────────────────────────────────────────
      "M6-S04": {
        key,
        // Same gate as the other portal screens: a guest / account with no place gets the sign-in or
        // claim card (401/403 from /merchant/branches), never an empty portal frame.
        load: (ctx) => withShell(ctx, () => ctx.api("/merchant/branches")),
        bind(html, d, ctx) {
          const root = ctx.dom(html);
          if (d.needLogin) return needLogin(root, ctx, d);
          const br = d.branches;
          const place = shell(root, ctx, d, cur, d.demo);
          title(root, ctx, `Quản Lý Chi Nhánh (${br.length} Cơ sở)`);
          subtitle(root, ctx, "Mỗi cơ sở có thực đơn và trạng thái mở cửa riêng. Bấm một cơ sở để chỉnh hồ sơ.");
          const grid = ctx.$(":scope > .grid", body(root, ctx));
          const [hl, plain] = ctx.$$(":scope > div", grid);
          grid.innerHTML = "";
          if (!br.length) grid.innerHTML = '<div class="text-[11px] text-[#64748B]">Chưa có cơ sở nào.</div>';
          br.forEach((b, i) => {
            const n = (b.id === place?.id ? hl : plain).cloneNode(true);
            const head = ctx.$(".flex", n);
            head.innerHTML = `<b class="text-sm">Cơ sở ${i + 1}: ${ctx.H(b.name)}</b>${pill(ctx, "● " + b.open_status.label, STATUS_VARIANT[b.open_status.status] || "yellow")}`;
            ctx.text(ctx.$("p", n), `${b.address} · ${b.menu_available} món đang phục vụ${b.rating ? " · " + String(b.rating).replace(".", ",") + "★" : ""} · ${b.role_label}`);
            n.classList.add("cursor-pointer");
            n.setAttribute("onclick", `P2.live.M6.pickPlace('${ctx.J(b.id)}','M6-S03')`);
            n.setAttribute("data-m6-row", "");
            grid.append(n);
          });
          return root;
        },
      },

      // ── M6-S05 menu ──────────────────────────────────────────────────────
      "M6-S05": {
        key,
        load: (ctx) => withShell(ctx, () => ctx.api("/merchant/menu" + P())),
        bind(html, d, ctx) {
          const root = ctx.dom(html);
          if (d.needLogin) return needLogin(root, ctx, d);
          const m = d.data;
          shell(root, ctx, d, m.place_id, m.is_demo);
          subtitle(root, ctx, `${m.place_name} · ${m.items.length} món. Món đã ghép Thư viện món kế thừa nhãn dị ứng; Còn món / Tạm hết của món trên gợi ý được đồng bộ ngay.`);
          const grid = ctx.$(":scope > .grid", body(root, ctx));
          const tpl = grid.firstElementChild;
          grid.innerHTML = "";
          const canEdit = m.role !== "staff";
          m.items.forEach((it) => {
            const n = tpl.cloneNode(true);
            const im = ctx.$("img", n);
            if (it.img_key) ctx.img(im, it.img_key);
            else im.outerHTML = '<div class="w-full h-32 rounded-xl bg-[#F1F5F9] flex items-center justify-center text-2xl" aria-hidden="true">🍽️</div>';
            const tags = [
              it.status === "pending_review" ? pill(ctx, "Chờ duyệt", "yellow") : it.available ? pill(ctx, "Còn món", "green") : pill(ctx, "Tạm hết", "rose"),
              it.dish_id ? pill(ctx, "Mã món " + it.dish_id.replace(/^DISH-/, ""), "blue") : greyPill(ctx, "Chưa ghép thư viện món"),
              it.campaign_active ? pill(ctx, "Đang chạy quảng cáo", "orange") : it.on_recommendations ? pill(ctx, "Trên gợi ý", "mint") : "",
            ].join("");
            ctx.$(".flex.gap-1", n).innerHTML = tags;
            ctx.$(".flex.gap-1", n).classList.add("flex-wrap");
            const [nm, pr] = ctx.$$(".flex.justify-between span", n);
            ctx.text(nm, it.name);
            ctx.text(pr, ctx.money(it.price_vnd));
            const allergy = it.allergen_tags.length ? "Dị ứng: " + algVi(it.allergen_tags) : it.allergen_note || "";
            if (allergy) ctx.$(".flex.justify-between", n).insertAdjacentHTML("afterend", `<div class="text-[10px] text-[#B45309]">${ctx.H(allergy)}</div>`);
            const btn = ctx.$("button", n);
            if (it.status === "pending_review") {
              btn.disabled = true; btn.textContent = "Chờ duyệt trước khi bán";
            } else {
              btn.textContent = it.available ? "Báo Tạm hết" : "Bật lại Còn món";
              btn.setAttribute("onclick", `P2.live.M6.toggleItem('${ctx.J(it.id)}',${!it.available})`);
            }
            n.setAttribute("data-m6-row", "");
            if (canEdit) btn.insertAdjacentHTML("afterend", `<div class="flex gap-1.5"><input data-m6-price="${ctx.H(it.id)}" type="number" min="0" step="1000" value="${ctx.H(it.price_vnd)}" aria-label="Giá mới" class="${input("flex-1 min-w-0")}"/><button type="button" onclick="P2.live.M6.savePrice('${ctx.J(it.id)}')" class="px-3 py-1.5 rounded-full bg-white border border-[#E2E8F0] text-[11px] font-extrabold">Lưu giá</button></div>`);
            grid.append(n);
          });
          if (canEdit) grid.insertAdjacentHTML("beforeend", `<div data-m6-keep class="bg-white p-3.5 rounded-2xl border border-dashed border-[#CBD5E1] space-y-2 shadow-sm"><div class="font-extrabold text-sm">+ Thêm món mới</div><input id="m6-new-name" type="text" maxlength="80" placeholder="Tên món" class="${input("w-full")}"/><input id="m6-new-price" type="number" min="0" step="1000" placeholder="Giá (đ)" class="${input("w-full")}"/><input id="m6-new-cat" type="text" maxlength="40" placeholder="Nhóm (Món nước, Món thêm…)" class="${input("w-full")}"/><button type="button" onclick="P2.live.M6.addItem()" class="w-full py-2 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Thêm vào thực đơn</button></div>`);
          if (!m.items.length && !canEdit) grid.innerHTML = '<div class="text-[11px] text-[#64748B]">Chưa có món.</div>';
          return root;
        },
      },

      // ── M6-S06 AI menu OCR ───────────────────────────────────────────────
      "M6-S06": {
        key,
        load: (ctx) => withShell(ctx, () => ctx.api("/merchant/menu/ocr" + P())),
        bind(html, d, ctx) {
          const root = ctx.dom(html);
          if (d.needLogin) return needLogin(root, ctx, d);
          const o = d.data, s = o.latest;
          shell(root, ctx, d, o.place_id, o.is_demo);
          subtitle(root, ctx, "Dán chữ trên bảng giá (hoặc chọn ảnh — đọc ảnh đang ở chế độ thử). AI tách tên món, giá và ghép Thư viện món; món chưa chắc sẽ chờ duyệt.");
          const [imgCol, listCol] = ctx.$$(":scope > .grid > div", body(root, ctx));
          const badge = ctx.$("span", imgCol);
          if (badge) badge.textContent = s?.sandbox ? "✨ Ảnh: kết quả mẫu (sandbox)" : "✨ Bảng giá của quán";
          imgCol.insertAdjacentHTML("beforeend", `<div class="mt-2 space-y-2 text-white"><div class="text-[10px] text-gray-300">${s ? "Lượt quét gần nhất: " + ctx.H(s.image_name || "chữ dán tay") : "Chưa có lượt quét"}</div><input id="m6-ocr-file" type="file" accept="image/*" onchange="P2.live.M6.pickImage(this)" class="block w-full text-[10px] text-gray-300"/><textarea id="m6-ocr-text" rows="4" maxlength="4000" placeholder="Phở bò tái nạm 45k&#10;Bún bò Huế 50.000đ" class="w-full p-2 rounded-xl bg-white text-[#0F172A] text-[11px]"></textarea><button type="button" onclick="P2.live.M6.scan()" class="w-full py-2 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Quét thực đơn</button></div>`);
          const cards = ctx.$$(":scope > .bg-white", listCol), tpl = cards[0], tplPending = cards[2] || cards[0];
          cards.forEach((c) => c.remove());
          const btn = ctx.$("button", listCol);
          if (!s) {
            btn.insertAdjacentHTML("beforebegin", '<div class="text-[11px] text-[#64748B]">Chưa có món nào được tách. Dán chữ trên bảng giá rồi bấm Quét.</div>');
            btn.disabled = true;
            return root;
          }
          if (s.sandbox) btn.insertAdjacentHTML("beforebegin", `<div class="p-2.5 rounded-xl bg-[#FEF3C7] text-[#92400E] text-[10px] font-bold">${ctx.H(s.sandbox_note || "Kết quả mẫu (sandbox)")}</div>`);
          s.items.forEach((it, i) => {
            const n = (it.status === "ready" ? tpl : tplPending).cloneNode(true);
            const conf = Math.round(it.confidence * 100);
            const head = ctx.$(".flex.items-center", n);
            const sub = ctx.$(":scope > div > .text-\\[10px\\]", n);
            head.innerHTML = `<b>${i + 1}. ${ctx.H(it.name)}</b>${it.status === "ready"
              ? pill(ctx, `Khớp ${conf}% · món chuẩn #${(it.dish_id || "").replace(/^DISH-/, "")}`, "green")
              : pill(ctx, `Chờ duyệt (${conf}%)`, "yellow")}`;
            const tags = [...(it.dish_tags || []), it.calories ? it.calories + " kcal" : ""].filter(Boolean).join(" · ");
            sub.textContent = it.dish_id
              ? `Ghép ${it.dish_name}${tags ? " · tag: " + tags : ""}${it.allergen_tags.length ? " · Dị ứng: " + algVi(it.allergen_tags) : ""}`
              : "Chưa ghép được món chuẩn — cần người duyệt" + (it.price_vnd === null ? " · chưa đọc được giá" : "");
            ctx.text(ctx.$(":scope > span", n), it.price_vnd === null ? "Chưa rõ giá" : ctx.money(it.price_vnd));
            btn.before(n);
          });
          if (s.status === "draft") {
            btn.textContent = `✓ Xác nhận & Xuất bản ${s.items.length} món vào Thực đơn Quán`;
            btn.setAttribute("onclick", `P2.live.M6.publish('${ctx.J(s.id)}')`);
            btn.insertAdjacentHTML("afterend", `<div class="text-[10px] text-[#64748B]">${s.auto_approved_count} món khớp cao vào thực đơn; ${s.queued_for_admin_count} món chờ duyệt trong Cổng Quán (chưa bật bán).</div>`);
          } else {
            btn.textContent = "✓ Đã xuất bản vào Thực đơn Quán";
            btn.setAttribute("onclick", "goScreen('M6-S05')");
          }
          return root;
        },
      },

      // ── M6-S07 daily special & promotions ────────────────────────────────
      "M6-S07": {
        key,
        load: (ctx) => withShell(ctx, async () => {
          const [promo, menu] = await Promise.all([ctx.api("/merchant/promotions" + P()), ctx.api("/merchant/menu" + P())]);
          return { promo, menu };
        }),
        bind(html, d, ctx) {
          const root = ctx.dom(html);
          if (d.needLogin) return needLogin(root, ctx, d);
          const { promo, menu } = d.data;
          shell(root, ctx, d, promo.place_id, promo.is_demo);
          subtitle(root, ctx, `${promo.place_name} · Món đặc biệt và ưu đãi được lưu cho quán; phần gợi ý món của app chưa dùng tín hiệu này.`);
          const grid = ctx.$(":scope > .grid", body(root, ctx));
          const [specCard, promoCard] = ctx.$$(":scope > div", grid);
          const sp = promo.daily_special[0];
          const sIm = ctx.$("img", specCard);
          if (sp?.img_key) ctx.img(sIm, sp.img_key);
          else sIm.outerHTML = '<div class="w-16 h-16 rounded-xl bg-[#F1F5F9] flex items-center justify-center text-xl shrink-0" aria-hidden="true">🔥</div>';
          ctx.text(ctx.$(".font-extrabold", specCard), sp ? sp.name : "Chưa đặt món đặc biệt hôm nay");
          ctx.text(ctx.$(".text-\\[11px\\]", specCard), sp ? [sp.special_label, sp.start_time && sp.end_time ? `${sp.start_time} – ${sp.end_time}` : ""].filter(Boolean).join(" · ") : "Chọn một món bên dưới để làm món đặc biệt hôm nay.");
          const canEdit = menu.role !== "staff";
          promoCard.remove();
          if (!promo.promotions.length) grid.insertAdjacentHTML("beforeend", '<div class="bg-white p-4 rounded-2xl border border-[#E2E8F0] text-[11px] text-[#64748B]">Chưa có khuyến mãi nào.</div>');
          promo.promotions.forEach((p) => {
            const n = promoCard.cloneNode(true);
            const im = ctx.$("img", n);
            if (p.img_key) ctx.img(im, p.img_key);
            else im.outerHTML = '<div class="w-16 h-16 rounded-xl bg-[#F1F5F9] flex items-center justify-center text-xl shrink-0" aria-hidden="true">🏷️</div>';
            const box = ctx.$(".space-y-1", n);
            const tag = box.firstElementChild;
            tag.outerHTML = pill(ctx, (p.tag || (p.discount_pct ? `Giảm ${p.discount_pct}%` : "Khuyến mãi")) + (p.state === "expired" ? " · Hết hạn" : p.active ? "" : " · Tạm dừng"), p.state === "running" ? "green" : p.state === "scheduled" ? "yellow" : "rose");
            ctx.text(ctx.$(".font-extrabold", n), p.title);
            ctx.text(ctx.$(".text-\\[11px\\]", n), [p.detail, p.start_time && p.end_time ? `${p.start_time} – ${p.end_time}` : ""].filter(Boolean).join(" · "));
            box.insertAdjacentHTML("beforeend", `<div data-m6-promo-period class="text-[10px] text-[#64748B]">${ctx.H(p.state_label || "")}${p.period_label ? " · " + ctx.H(p.period_label) : ""}</div>`);
            n.setAttribute("data-m6-row", "");
            if (canEdit && p.state !== "expired") box.insertAdjacentHTML("beforeend", `<button type="button" onclick="P2.live.M6.togglePromo('${ctx.J(p.id)}',${!p.active})" class="mt-1 px-3 py-1 rounded-full bg-white border border-[#E2E8F0] text-[10px] font-extrabold">${p.active ? "Tạm dừng" : "Bật lại"}</button>`);
            grid.append(n);
          });
          if (canEdit) {
            const opts = menu.items.filter((i) => i.status !== "pending_review").map((i) => `<option value="${ctx.H(i.id)}">${ctx.H(i.name)} · ${ctx.money(i.price_vnd)}</option>`).join("");
            body(root, ctx).insertAdjacentHTML("beforeend", `<div class="grid grid-cols-1 md:grid-cols-2 gap-4"><div class="bg-white p-4 rounded-2xl border border-dashed border-[#FBBF24] space-y-2"><b>🔥 Đặt món đặc biệt hôm nay</b><select id="m6-sp-item" class="${input("w-full")}">${opts}</select><input id="m6-sp-detail" type="text" maxlength="200" placeholder="Ưu đãi kèm (VD: Tặng 1 đĩa quẩy)" class="${input("w-full")}"/><div class="grid grid-cols-2 gap-1.5 text-[10px] text-[#64748B]"><label class="space-y-0.5"><span>Từ giờ (không bắt buộc)</span><input id="m6-sp-start" type="time" aria-label="Giờ bắt đầu" class="${input("w-full min-w-0")}"/></label><label class="space-y-0.5"><span>Đến giờ</span><input id="m6-sp-end" type="time" aria-label="Giờ kết thúc" class="${input("w-full min-w-0")}"/></label></div><button type="button" onclick="P2.live.M6.setSpecial()" class="w-full py-2 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Đặt làm món hôm nay</button></div><div class="bg-white p-4 rounded-2xl border border-dashed border-[#CBD5E1] space-y-2"><b>🏷️ Thêm khuyến mãi</b><input id="m6-pr-title" type="text" maxlength="120" placeholder="Tiêu đề (VD: Giảm 15% bữa tối)" class="${input("w-full")}"/><input id="m6-pr-detail" type="text" maxlength="200" placeholder="Điều kiện áp dụng" class="${input("w-full")}"/><div class="grid grid-cols-2 gap-1.5 text-[10px] text-[#64748B]"><label class="space-y-0.5"><span>Từ ngày</span><input id="m6-pr-from" type="date" min="${today()}" value="${today()}" aria-label="Ngày bắt đầu" class="${input("w-full min-w-0")}"/></label><label class="space-y-0.5"><span>Đến ngày (bắt buộc, tối đa 180 ngày)</span><input id="m6-pr-until" type="date" min="${today()}" aria-label="Ngày kết thúc" class="${input("w-full min-w-0")}"/></label></div><div class="grid grid-cols-3 gap-1.5 text-[10px] text-[#64748B]"><label class="space-y-0.5"><span>% giảm</span><input id="m6-pr-disc" type="number" min="0" max="90" placeholder="0–90" class="${input("w-full min-w-0")}"/></label><label class="space-y-0.5"><span>Từ giờ</span><input id="m6-pr-start" type="time" aria-label="Giờ bắt đầu" class="${input("w-full min-w-0")}"/></label><label class="space-y-0.5"><span>Đến giờ</span><input id="m6-pr-end" type="time" aria-label="Giờ kết thúc" class="${input("w-full min-w-0")}"/></label></div><button type="button" onclick="P2.live.M6.addPromo()" class="w-full py-2 rounded-full bg-[#22C55E] text-white font-extrabold">Thêm khuyến mãi</button></div></div>`);
          }
          return root;
        },
      },

      // ── M6-S08 analytics ─────────────────────────────────────────────────
      "M6-S08": {
        key: () => key() + ":" + days,
        load: (ctx) => withShell(ctx, () => ctx.api("/merchant/analytics" + P("days=" + days))),
        bind(html, d, ctx) {
          const root = ctx.dom(html);
          if (d.needLogin) return needLogin(root, ctx, d);
          const a = d.data;
          shell(root, ctx, d, a.place_id, a.is_demo);
          subtitle(root, ctx, `${a.place_name} · ${a.days} ngày qua. Chỉ đường / đặt món đếm từ lượt bấm thật (${num(a.real_redirects)}) cộng số demo; hiển thị AI là số demo.`);
          const b = body(root, ctx);
          b.insertAdjacentHTML("afterbegin", `<div class="flex gap-1.5">${[7, 30].map((n) => `<button type="button" onclick="P2.live.M6.setDays(${n})" class="px-3 py-1.5 rounded-full text-[11px] font-extrabold ${n === a.days ? "bg-[#18181B] text-white" : "bg-white border border-[#E2E8F0]"}">${n} ngày</button>`).join("")}</div>`);
          const tbody = ctx.$("tbody", b), tpl = tbody.firstElementChild;
          tbody.innerHTML = "";
          if (!a.rows.length) tbody.innerHTML = '<tr><td class="p-3.5 text-[#64748B]" colspan="5">Chưa có món trong thực đơn.</td></tr>';
          a.rows.forEach((r) => {
            const n = tpl.cloneNode(true);
            const td = ctx.$$("td", n);
            td[0].textContent = `${r.name} (${Math.round(r.price_vnd / 1000)}k)`;
            td[1].textContent = num(r.impressions);
            td[2].textContent = num(r.directions);
            td[3].textContent = num(r.orders);
            td[4].innerHTML = r.cvr_pct === null ? greyPill(ctx, "—") : pill(ctx, String(r.cvr_pct).replace(".", ",") + "% CVR", r.cvr_pct >= 4 ? "green" : r.cvr_pct >= 2.5 ? "yellow" : "rose");
            tbody.append(n);
          });
          return root;
        },
      },

      // ── M6-S09 staff & roles ─────────────────────────────────────────────
      "M6-S09": {
        key,
        load: (ctx) => withShell(ctx, () => ctx.api("/merchant/staff" + P())),
        bind(html, d, ctx) {
          const root = ctx.dom(html);
          if (d.needLogin) return needLogin(root, ctx, d);
          const s = d.data;
          shell(root, ctx, d, s.place_id, s.is_demo);
          subtitle(root, ctx, `${s.place_name} · Chủ quán toàn quyền, Quản lý sửa thực đơn & khuyến mãi, Nhân viên chỉ báo Còn món / Tạm hết.`);
          const box = ctx.$(":scope > div", body(root, ctx));
          const tpl = box.firstElementChild;
          box.innerHTML = "";
          s.staff.forEach((m) => {
            const n = tpl.cloneNode(true);
            ctx.text(ctx.$("b", n), `${m.name} (${m.title || m.role_label})`);
            ctx.text(ctx.$(".text-\\[11px\\]", n), `${m.rights} · ${m.phone_masked}${m.linked ? "" : " · chưa đăng nhập"}`);
            const tag = n.lastElementChild;
            let ctl = pill(ctx, m.role_label, ROLE_VARIANT[m.role]);
            if (s.can_manage && m.role !== "owner")
              ctl = `<div class="flex items-center gap-1.5 shrink-0">${ctl}<select aria-label="Đổi vai trò" onchange="P2.live.M6.setRole('${ctx.J(m.id)}',this.value)" class="p-1 rounded-lg border border-[#E2E8F0] text-[10px] font-bold"><option value="staff" ${m.role === "staff" ? "selected" : ""}>Staff</option><option value="manager" ${m.role === "manager" ? "selected" : ""}>Manager</option></select><button type="button" onclick="P2.live.M6.removeStaff('${ctx.J(m.id)}')" class="px-2 py-1 rounded-lg bg-white border border-[#FECACA] text-[#B91C1C] text-[10px] font-bold">Xoá</button></div>`;
            tag.outerHTML = ctl;
            n.setAttribute("data-m6-row", "");
            box.append(n);
          });
          if (s.can_manage)
            box.insertAdjacentHTML("beforeend", `<div data-m6-keep class="p-3 rounded-xl border border-dashed border-[#CBD5E1] flex flex-wrap gap-2 items-center"><input id="m6-st-name" type="text" maxlength="80" placeholder="Họ tên" class="${input("flex-1 min-w-[120px]")}"/><input id="m6-st-phone" type="tel" placeholder="Số điện thoại" class="${input("flex-1 min-w-[120px]")}"/><select id="m6-st-role" class="${input()}"><option value="staff">Staff</option><option value="manager">Manager</option></select><button type="button" onclick="P2.live.M6.addStaff()" class="px-4 py-2 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold text-[11px]">Thêm nhân viên</button><div class="w-full text-[10px] text-[#64748B]">Chưa gửi SMS mời (sandbox): nhân viên đăng nhập bằng số này sau khi số được cấp quyền chủ quán.</div></div>`);
          return root;
        },
      },
    },
    actions: {
      pickPlace(ctx, id, go) {
        cur = id || null;
        if (go) ctx.goScreen(go); else ctx.reload();
      },
      async sendOtp(ctx) {
        const msg = document.getElementById("m6-login-msg");
        const r = await window.TOV_AUTH.requestOtp(val("#m6-login-phone"));
        if (!r.ok) { if (msg) msg.textContent = r.data.error || "Không gửi được mã."; return; }
        if (r.data.dev_code) { const c = document.getElementById("m6-login-code"); if (c) c.value = r.data.dev_code; if (msg) msg.textContent = "Chế độ phát triển: mã thử nghiệm đã được điền sẵn."; }
        else if (msg) msg.textContent = "Đã gửi mã qua SMS.";
      },
      async verifyOtp(ctx) {
        const msg = document.getElementById("m6-login-msg");
        const r = await window.TOV_AUTH.verifyOtp(val("#m6-login-phone"), val("#m6-login-code"));
        if (!r.ok) { if (msg) msg.textContent = r.data.error || "Mã không đúng."; return; }
        ver++;
        if (r.data.role === "merchant" || r.data.role === "super_admin") ctx.goScreen("M6-S02");
        else ctx.reload("M6-S01");
      },
      confirmBooking(ctx, id) { write(ctx, () => send("/merchant/bookings/" + encodeURIComponent(id) + "/confirm", "POST", {}), "Đã xác nhận lượt đặt bàn. Khách thấy trạng thái trong app."); },
      rejectBooking(ctx, id) {
        const reason = (document.querySelector(`[data-m6-reject="${CSS.escape(id)}"]`)?.value || "").trim();
        if (reason.length < 3) return ctx.status("Cần ghi lý do từ chối cho khách (ít nhất 3 ký tự).");
        write(ctx, () => send("/merchant/bookings/" + encodeURIComponent(id) + "/reject", "POST", { reason }), "Đã từ chối và trả lại bàn.");
      },
      replyReview(ctx, id) {
        const text = (document.querySelector(`[data-m6-reply="${CSS.escape(id)}"]`)?.value || "").trim();
        if (text.length < 3) return ctx.status("Phản hồi cần ít nhất 3 ký tự.");
        write(ctx, () => send("/merchant/reviews/" + encodeURIComponent(id) + "/reply", "POST", { text }), "Đã đăng phản hồi dưới đánh giá.");
      },
      deleteReply(ctx, id) { write(ctx, () => send("/merchant/reviews/" + encodeURIComponent(id) + "/reply", "DELETE"), "Đã gỡ phản hồi."); },
      logout(ctx) { window.TOV_AUTH.logout(); cur = null; ver++; ctx.reload("M6-S01"); },
      claim(ctx) {
        const form = document.querySelector("[data-m6-claim-form]");
        if (form && !form.open) { form.open = true; return ctx.status("Chọn quán và điền bằng chứng rồi bấm gửi."); }
        if (!claimPick) return ctx.status("Hãy tìm và chọn quán của bạn (bước 1).");
        const link = val("#m6-ev-link").trim();
        const evidence = { contact_name: val("#m6-ev-name"), role_at_place: val("#m6-ev-role"), place_phone: val("#m6-ev-phone"),
          license_no: val("#m6-ev-license"), links: link ? [link] : [] };
        if (evidence.contact_name.trim().length < 2) return ctx.status("Cần họ tên người liên hệ.");
        if (!evidence.place_phone.trim() && !evidence.license_no.trim() && !link) return ctx.status("Cần ít nhất một bằng chứng: SĐT quán, số giấy phép hoặc link ảnh.");
        write(ctx, () => send("/merchant/claim", "POST", { place_id: claimPick, note: val("#m6-claim-note"), evidence }),
          "Đã gửi yêu cầu nhận quán. Quản trị viên xác minh xong, bạn sẽ thấy quán trong Cổng Quán.").then((r) => { if (r) claimPick = null; });
      },
      async findPlaces(ctx, q) {
        clearTimeout(findPlaces.t);
        findPlaces.t = setTimeout(async () => {
          try {
            const r = await send("/merchant/claimable?q=" + encodeURIComponent(q || ""));
            const box = document.getElementById("m6-claim-results");
            if (box) box.innerHTML = claimResults(ctx, r.items || []);
          } catch (e) { ctx.status(e.message); }
        }, 250);
      },
      pickClaim(ctx, id) {
        claimPick = id;
        document.querySelectorAll("[data-m6-pick]").forEach((b) => {
          const on = b.dataset.m6Pick === id;
          b.classList.toggle("border-[#FBBF24]", on); b.classList.toggle("bg-[#FEF3C7]", on);
          b.classList.toggle("border-[#E2E8F0]", !on); b.classList.toggle("bg-white", !on);
        });
      },
      withdraw(ctx, id) { write(ctx, () => send("/merchant/claims/" + encodeURIComponent(id), "DELETE"), "Đã rút yêu cầu nhận quán."); },
      toggleAmenity(ctx, el) {
        const on = el.dataset.on !== "true";
        el.dataset.on = String(on);
        el.setAttribute("aria-pressed", String(on));
        const label = el.dataset.label;
        el.innerHTML = on ? ctx.K.tagPill("✔ " + label, el.dataset.variant) : `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 bg-[#F1F5F9] text-[#64748B]">○ ${label}</span>`;
      },
      saveProfile(ctx) {
        const v = (k) => val(`[data-m6="${k}"]`);
        const amenities = {};
        document.querySelectorAll("[data-m6-am]").forEach((b) => { amenities[b.dataset.m6Am] = b.dataset.on === "true"; });
        const id = shown;
        if (!id) return ctx.status("Chưa chọn quán.", true);
        write(ctx, () => send("/merchant/places/" + encodeURIComponent(id), "PUT", {
          name: v("name"), ...(readHours() ? { hours: readHours() } : v("hours") !== (document.querySelector('[data-m6="hours"]')?.defaultValue || "") ? { hours_text: v("hours") } : {}), amenities,
          links: { grabfood: v("grabfood"), shopeefood: v("shopeefood"), xanhsm: v("xanhsm") },
        }), "Đã lưu hồ sơ quán.");
      },
      fillHours(ctx) {
        const m = val('[data-m6="hours"]').match(/(\d{1,2})[:h](\d{2})\s*[–—-]\s*(\d{1,2})[:h](\d{2})/);
        if (!m) return ctx.status('Nhập khung giờ dạng "06:00 – 22:00" ở ô trên trước.');
        const pad = (h, mm) => String(h).padStart(2, "0") + ":" + mm;
        document.querySelectorAll("[data-m6-day]").forEach((r) => {
          const ins = r.querySelectorAll('input[type="text"]');
          ins[0].value = pad(m[1], m[2]); ins[1].value = pad(m[3], m[4]); ins[2].value = ""; ins[3].value = "";
          r.querySelector("[data-m6-off]").checked = false;
        });
        const det = document.querySelector("[data-m6-hours]");
        if (det) { det.dataset.dirty = "1"; det.open = true; }
      },
      async uploadPhoto(ctx) {
        const f = document.getElementById("m6-photo-file")?.files?.[0];
        if (!f) return ctx.status("Chọn một ảnh trước.");
        if (!document.getElementById("m6-photo-rights")?.checked) return ctx.status("Cần xác nhận ảnh do quán chụp hoặc có quyền sử dụng.");
        const id = shown;
        // Shrink in the browser (≤1024px JPEG) so the upload stays small; the photo is not resized on the server.
        const data_url = await new Promise((resolve, reject) => {
          const img = new Image(), url = URL.createObjectURL(f);
          img.onload = () => {
            const k = Math.min(1, 1024 / Math.max(img.width, img.height));
            const c = document.createElement("canvas");
            c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
            c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
            URL.revokeObjectURL(url);
            resolve(c.toDataURL("image/jpeg", 0.8));
          };
          img.onerror = () => reject(new Error("Không đọc được ảnh."));
          img.src = url;
        }).catch((e) => { ctx.status(e.message); return null; });
        if (!data_url) return;
        write(ctx, () => send("/merchant/places/" + encodeURIComponent(id) + "/photos", "POST", { data_url, rights_confirmed: true }), "Đã tải ảnh lên — chờ duyệt trước khi khách thấy.");
      },
      deletePhoto(ctx, id) { write(ctx, () => send("/merchant/photos/" + encodeURIComponent(id), "DELETE"), "Đã xoá ảnh."); },
      pause(ctx, paused) {
        const id = shown;
        if (!id) return;
        write(ctx, () => send("/merchant/places/" + encodeURIComponent(id), "PUT", { paused }), paused ? "Đã tạm ngưng: quán hiện là Đang đóng." : "Đã mở lại quán.");
      },
      toggleItem(ctx, id, available) {
        write(ctx, () => send("/merchant/menu/" + encodeURIComponent(id), "PATCH", { available }), available ? "Đã bật Còn món." : "Đã báo Tạm hết.");
      },
      savePrice(ctx, id) {
        const price = Number(val(`[data-m6-price="${id}"]`));
        write(ctx, () => send("/merchant/menu/" + encodeURIComponent(id), "PATCH", { price_vnd: price }), "Đã lưu giá.");
      },
      addItem(ctx) {
        write(ctx, () => send("/merchant/menu" + P(), "POST", { name: val("#m6-new-name"), price_vnd: Number(val("#m6-new-price")), category: val("#m6-new-cat") }), "Đã thêm món.");
      },
      pickImage(ctx, el) {
        const f = el.files && el.files[0];
        ocrImage = f ? f.name : "";
        if (f && f.type.startsWith("image/")) {
          const r = new FileReader();
          r.onload = () => { const im = el.closest(".relative")?.querySelector("img"); if (im) { im.removeAttribute("data-img"); im.src = r.result; } };
          r.readAsDataURL(f);
        }
      },
      scan(ctx) {
        const raw_text = val("#m6-ocr-text");
        write(ctx, () => send("/merchant/menu/ocr" + P(), "POST", { raw_text, image_name: ocrImage }), "Đã tách món. Kiểm tra rồi bấm Xuất bản.");
      },
      publish(ctx, id) {
        write(ctx, () => send("/merchant/menu/ocr/" + encodeURIComponent(id) + "/publish", "POST", {}), "Đã xuất bản vào Thực đơn Quán.");
      },
      setSpecial(ctx) {
        write(ctx, () => send("/merchant/promotions" + P(), "POST", { type: "daily_special", menu_item_id: val("#m6-sp-item"), detail: val("#m6-sp-detail"), start_time: val("#m6-sp-start"), end_time: val("#m6-sp-end") }), "Đã đặt món đặc biệt hôm nay.");
      },
      addPromo(ctx) {
        if (!val("#m6-pr-title").trim()) return ctx.status("Nhập tiêu đề khuyến mãi.");
        if (!val("#m6-pr-until")) return ctx.status("Chọn ngày kết thúc: khuyến mãi luôn có hạn (tối đa 180 ngày).");
        write(ctx, () => send("/merchant/promotions" + P(), "POST", { title: val("#m6-pr-title"), detail: val("#m6-pr-detail"), discount_pct: val("#m6-pr-disc"), start_time: val("#m6-pr-start"), end_time: val("#m6-pr-end"),
          valid_from: val("#m6-pr-from") || undefined, valid_until: val("#m6-pr-until") }), "Đã thêm khuyến mãi.");
      },
      togglePromo(ctx, id, active) {
        write(ctx, () => send("/merchant/promotions/" + encodeURIComponent(id), "PATCH", { active }));
      },
      setDays(ctx, n) { days = n === 30 ? 30 : 7; ctx.reload(); },
      addStaff(ctx) {
        write(ctx, () => send("/merchant/staff" + P(), "POST", { name: val("#m6-st-name"), phone: val("#m6-st-phone"), role: val("#m6-st-role") }), "Đã thêm nhân viên (chưa gửi SMS mời — sandbox).");
      },
      setRole(ctx, id, role) { write(ctx, () => send("/merchant/staff/" + encodeURIComponent(id), "PATCH", { role }), "Đã đổi vai trò."); },
      async removeStaff(ctx, id) {
        if (!(await askOk("Xoá nhân viên này khỏi quán?", "Người này mất quyền vào Cổng Quán ngay. Thêm lại được sau.", "Xoá nhân viên"))) return;
        write(ctx, () => send("/merchant/staff/" + encodeURIComponent(id), "DELETE"), "Đã xoá nhân viên.");
      },
    },
  });
})();

/* M9-S04 (Restaurant Verification Queue): small "Yêu cầu nhận quán (M6)" card for
 * super_admin/admin — approve/reject pending merchant claims (POST /merchant/admin/claims/:id/…).
 * Mounted through the existing M9 form parts, inside the original screen; no new screen. */
(function () {
  const REVIEWERS = ["super_admin", "admin"];
  function mountClaims(root, id, d, C) {
    if (id !== "M9-S04" || !REVIEWERS.includes(C.role) || root.querySelector("[data-claim-review]")) return;
    const content = root.lastElementChild && root.lastElementChild.lastElementChild;
    if (!content) return;
    const E = window.escHtml;
    const host = document.createElement("div");
    host.dataset.claimReview = "";
    content.insertBefore(host, content.querySelector("[data-place-editor]"));
    host.innerHTML = C.card("Yêu cầu nhận quán của chủ quán (M6)", C.form('<div data-claim-list><p class="text-[11px] text-[#64748B]">Đang tải yêu cầu…</p></div>'));
    const form = host.querySelector("form");
    const list = host.querySelector("[data-claim-list]");
    const fmt = (iso) => { try { return new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; } };
    function draw(items) {
      if (!items.length) { list.innerHTML = '<p class="text-[11px] text-[#64748B]">Không có yêu cầu nhận quán nào đang chờ duyệt.</p>'; return; }
      list.innerHTML = '<div class="space-y-1 mb-3">' + items.map((c) => '<div class="text-[11px] text-[#64748B]"><b class="text-[#0F172A]">' + E(c.place_name || c.place_id) + "</b> · " +
        E((c.claimant && (c.claimant.name || c.claimant.phone_masked)) || "Tài khoản đã xoá") + (c.claimant && c.claimant.phone_masked && c.claimant.name ? " (" + E(c.claimant.phone_masked) + ")" : "") +
        " · " + E(fmt(c.created_at)) + (c.note ? " · “" + E(c.note) + "”" : "") + (c.is_demo ? " · Dữ liệu demo" : "") + "</div>").join("") + "</div>" +
        C.select("claim_id", "Yêu cầu cần xử lý", items[0].id, items.map((c) => [c.id, (c.place_name || c.place_id) + " · " + ((c.claimant && (c.claimant.name || c.claimant.phone_masked)) || "")])) +
        C.area("reason", "Lý do từ chối (bắt buộc khi từ chối)") +
        '<p class="text-[11px] text-[#64748B]">Duyệt sẽ cấp quyền Chủ quán cho tài khoản gửi yêu cầu tại quán này. Quán đã có chủ thì chỉ có thể từ chối.</p>' +
        '<div class="flex gap-2 mt-3">' + C.button("✓ Duyệt & cấp quyền chủ quán", "approve-claim") + C.button("Từ chối", "reject-claim") + "</div>";
    }
    const load = () => C.api("/merchant/admin/claims").then((r) => { draw(r.items || []); return "Có " + (r.items || []).length + " yêu cầu chờ duyệt."; });
    C.run(form, load);
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("click", (e) => {
      const b = e.target.closest("[data-action]");
      if (!b || !["approve-claim", "reject-claim"].includes(b.dataset.action)) return;
      const claimId = form.elements.namedItem("claim_id") && form.elements.namedItem("claim_id").value;
      if (!claimId) return;
      C.run(form, async () => {
        if (b.dataset.action === "approve-claim") {
          const r = await C.api("/merchant/admin/claims/" + encodeURIComponent(claimId) + "/approve", "POST", {});
          await load();
          return "Đã duyệt: " + (r.claim.place_name || r.claim.place_id) + " — đã cấp quyền chủ quán.";
        }
        const reason = form.elements.namedItem("reason").value.trim();
        if (reason.length < 3) throw new Error("Cần ghi lý do từ chối.");
        const r = await C.api("/merchant/admin/claims/" + encodeURIComponent(claimId) + "/reject", "POST", { reason });
        await load();
        return "Đã từ chối yêu cầu nhận " + (r.claim.place_name || r.claim.place_id) + ".";
      });
    });
  }
  window.M9FormsParts = { ...(window.M9FormsParts || {}), claims: mountClaims };
  // Ô tìm trong khung Cổng Quán: lọc ngay các dòng/thẻ đang hiện trong trang (không gọi API).
  // Bỏ dấu cả hai phía ("pho" ra "Phở", "dang" ra "Đặng"); chỉ ẩn dòng dữ liệu (data-m6-row, đặt
  // bàn, đánh giá, yêu cầu nhận quán, dòng bảng) — không bao giờ ẩn form nhập (Thêm món, Thêm nhân
  // viên…); báo "Không tìm thấy" khi không dòng nào khớp.
  const searchNorm = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/\s+/g, " ").trim();
  window.MERCHANT_SEARCH_NORM = searchNorm;
  window.MERCHANT_SEARCH = function (input) {
    const q = searchNorm(input.value);
    const scope = input.closest(".lg\\:col-span-9") || document.querySelector("#stage-container .lg\\:col-span-9") || document;
    const marked = [...scope.querySelectorAll("[data-m6-row],[data-m6-booking],[data-m6-review],[data-m6-claim],tbody tr")];
    // Màn chưa đánh dấu dòng (khuyến mãi, chiến dịch…): thẻ danh sách không chứa ô nhập chữ/số.
    const loose = [...scope.querySelectorAll(".space-y-3 > div.p-3, .space-y-3 > .flex")]
      .filter((el) => !marked.some((m) => m === el || m.contains(el) || el.contains(m)) && !el.querySelector("input:not([type=checkbox]):not([type=radio]),textarea,select"));
    const rows = [...marked, ...loose]
      .filter((el) => !el.matches("[data-m6-keep]") && !el.closest("[data-m6-keep]") && !el.querySelector("[data-m6-keep]"));
    let shown = 0;
    rows.forEach((el) => {
      const hit = !q || searchNorm(el.textContent).includes(q);
      el.style.display = hit ? "" : "none";
      if (hit) shown++;
    });
    let note = scope.querySelector("[data-m6-search-empty]");
    if (q && rows.length && !shown) {
      if (!note) {
        note = document.createElement("div");
        note.setAttribute("data-m6-search-empty", "");
        note.setAttribute("role", "status");
        note.className = "p-3 rounded-xl bg-white border border-[#E2E8F0] text-[11px] text-[#64748B]";
        const bar = scope.querySelector("[data-merchant-search]")?.closest(".bg-white");
        (bar || scope.firstElementChild || scope).insertAdjacentElement(bar ? "afterend" : "afterbegin", note);
      }
      note.textContent = "Không tìm thấy “" + String(input.value).trim() + "” trong trang này. Xoá ô tìm để xem lại tất cả.";
      note.style.display = "";
    } else if (note) note.style.display = "none";
  };
})();
