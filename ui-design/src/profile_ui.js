/* <profile-ui> Hồ sơ (M1-S09) and Cài đặt (M1-S10): the parts added to the two existing screens.
 *   M1-S09 s09(root, p)  avatar (preset mascot or uploaded picture, PUT /me/avatar), the taste rows
 *                        (name, regions, spice, budget, location, party size — each opens its own
 *                        step M1-S03…S08 or saves in place), "Thống kê của tôi" from GET /me/stats,
 *                        shortcuts (Lịch sử ăn uống M3-S07, Món đã lưu M2-S08, Thông báo M8-S01),
 *                        Đăng xuất for a signed-in account.
 *   M1-S10 s10(root, p)  account row, honest wording for the consent switch, Đăng xuất, and the
 *                        delete-account confirmation (type XÓA) that replaces the browser confirm().
 * Every number comes from the API; an empty answer says it is empty. Original elements stay.
 */
(function () {
  if (typeof location === "undefined" || !(location.pathname === "/" || location.pathname === "/app" || location.pathname.startsWith("/app/"))) return;
  const H = window.escHtml || ((s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const K = () => window.UI_KIT;
  const PRESETS = [
    { id: "mam", label: "Măm" }, { id: "miu", label: "Miu" }, { id: "la", label: "Lá" }, { id: "bep", label: "Bếp" },
  ];
  const REGION = { bac: "Bắc", trung: "Trung", nam: "Nam" };
  const SPICE = ["Không cay", "Cay nhẹ", "Cay vừa", "Siêu cay"];
  const MAX_UPLOAD = 200 * 1024; // same cap as the server (src/modules/m1.js)
  const S = { stats: null, statsBusy: false, avatar: null, avatarBusy: false, sheet: null, me: null, meBusy: false };
  const active = () => window.appState?.activeScreenId;
  const rerender = () => { if (["M1-S09", "M1-S10"].includes(active()) && typeof window.renderStage === "function") window.renderStage(); };
  const money = (v) => Math.round(Number(v) || 0).toLocaleString("vi-VN") + "đ";
  async function req(path, method = "GET", body) {
    const r = await fetch("/api/v1" + path, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || "HTTP " + r.status), { status: r.status });
    return d;
  }
  function note(msg) {
    // P2.status is internal to product_runtime; reuse its box id so messages look the same.
    let box = document.getElementById("p2-action-status");
    if (!box) { box = document.createElement("div"); box.id = "p2-action-status"; box.className = "genui-card p-3 text-xs"; box.setAttribute("aria-live", "polite"); document.body.append(box); }
    box.innerHTML = `<p>${H(msg)}</p><button type="button" onclick="this.parentElement.remove()" aria-label="Đóng thông báo" class="ml-3 p-2">Đóng</button>`;
    clearTimeout(box._t); box.dataset.sticky = ""; box._t = setTimeout(() => box.isConnected && !box.dataset.sticky && box.remove(), 6000);
  }
  const signedIn = () => { try { return (window.TOV_AUTH?.role?.() || "guest") !== "guest"; } catch (_) { return false; } };

  async function loadStats(force) {
    if (S.statsBusy || (!force && S.stats && !S.stats.error)) return;
    S.statsBusy = true;
    try { S.stats = await req("/me/stats"); } catch (e) { S.stats = { error: e.message, status: e.status }; }
    S.statsBusy = false;
    rerender();
  }
  async function loadAvatar(force) {
    if (S.avatarBusy || (!force && S.avatar)) return;
    S.avatarBusy = true;
    try { S.avatar = await req("/me/avatar"); } catch (e) { S.avatar = { kind: null, error: e.message }; }
    S.avatarBusy = false;
    rerender();
  }
  async function loadMe() {
    if (S.meBusy || S.me) return;
    S.meBusy = true;
    try { S.me = await req("/auth/me"); } catch (e) { S.me = { error: e.message }; }
    S.meBusy = false;
    rerender();
  }

  function avatarHtml(p, size = "w-16 h-16") {
    const a = S.avatar;
    if (a?.kind === "upload" && a.data_url) return `<img data-prof-avatar-img alt="Ảnh đại diện" src="${H(a.data_url)}" class="${size} rounded-full object-cover border-2 border-[#FBBF24]">`;
    const id = a?.kind === "preset" ? a.id : p?.avatar?.kind === "preset" ? p.avatar.id : "mam";
    return K().mascotSVG(PRESETS.some((x) => x.id === id) ? id : "mam", size === "w-16 h-16" ? "w-16 h-18" : size);
  }
  function budgetText(p) {
    const min = Number(p.budget_min) || 0, max = Number(p.budget_max) || 0;
    if (!max || max >= 1000000) return min ? "từ " + money(min) : "chưa đặt";
    return (min ? money(min) + " – " : "dưới ") + money(max);
  }
  function row(label, value, code, extra = "") {
    return `<button type="button" data-prof-row onclick="${code}" class="w-full flex justify-between items-center gap-3 pt-3 text-left"><div class="min-w-0"><b>${H(label)}</b><div class="text-[10px] text-[#64748B] truncate">${H(value)}</div></div><span class="shrink-0 font-bold text-[#F59E0B]">${extra || "Sửa →"}</span></button>`;
  }

  function sheetHtml(p) {
    if (S.sheet === "avatar") {
      return `<div data-prof-sheet="avatar" class="p-4 rounded-3xl bg-[#FFFBEB] border border-[#FDE68A] space-y-3">
        <div class="flex justify-between items-center"><b>Ảnh đại diện</b><button type="button" onclick="PROFILE_UI.close()" class="font-bold text-[#64748B]">Đóng</button></div>
        <div class="grid grid-cols-4 gap-2">${PRESETS.map((x) => {
          const on = (S.avatar?.kind === "preset" ? S.avatar.id : p.avatar?.kind === "preset" ? p.avatar.id : S.avatar?.kind === "upload" ? null : "mam") === x.id;
          return `<button type="button" data-prof-preset="${x.id}" aria-pressed="${on}" onclick="PROFILE_UI.preset('${x.id}')" class="p-2 rounded-2xl bg-white flex flex-col items-center gap-1" style="border:${on ? "2px solid #FBBF24" : "1px solid #E2E8F0"}">${K().mascotSVG(x.id, "w-12 h-14")}<span class="text-[10px] font-bold">${x.label}</span></button>`;
        }).join("")}</div>
        <label class="w-full py-2.5 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold flex justify-center cursor-pointer">📷 Tải ảnh từ máy<input data-prof-upload type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" onchange="PROFILE_UI.upload(this)"></label>
        <p class="text-[10px] text-[#64748B]">Ảnh được thu nhỏ còn 256×256 trước khi gửi (tối đa 200 KB). Chỉ dùng làm ảnh hồ sơ, không chia sẻ.</p>
        ${S.avatar?.kind === "upload" ? '<button type="button" onclick="PROFILE_UI.removeAvatar()" class="w-full py-2 rounded-full bg-white border border-[#FECDD3] text-[#BE123C] font-bold">Xóa ảnh đã tải</button>' : ""}
      </div>`;
    }
    if (S.sheet === "name") {
      return `<div data-prof-sheet="name" class="p-4 rounded-3xl bg-[#FFFBEB] border border-[#FDE68A] space-y-2.5">
        <label class="block font-bold" for="prof-name">Tên hiển thị</label>
        <input id="prof-name" data-prof-name-input maxlength="60" value="${H(p.name || "")}" class="w-full px-3 py-2.5 rounded-2xl bg-white border border-[#E2E8F0] font-bold focus:outline-none focus:border-[#FBBF24]">
        <div class="grid grid-cols-2 gap-2"><button type="button" onclick="PROFILE_UI.close()" class="py-2.5 rounded-full bg-white border border-[#E2E8F0] font-bold">Hủy</button><button type="button" onclick="PROFILE_UI.saveName()" class="py-2.5 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Lưu tên</button></div>
      </div>`;
    }
    return "";
  }

  function statsHtml() {
    const st = S.stats;
    const head = '<div class="flex justify-between items-center"><b class="text-sm">📊 Thống kê của tôi</b><span class="text-[10px] text-[#64748B]">từ lịch sử ăn uống</span></div>';
    let body;
    if (!st || S.statsBusy && !st) body = '<p role="status" class="text-[#64748B]">Đang tải thống kê…</p>';
    else if (st.error) body = `<p role="alert" class="text-[#BE123C]">Chưa tải được thống kê.</p><button type="button" onclick="PROFILE_UI.reloadStats()" class="px-4 py-2 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Thử lại</button>`;
    else if (st.empty) body = `<p data-prof-stats-empty class="text-[#334155]">Chưa có bữa nào được ghi. Bấm <b>“Đã ăn”</b> ở món gợi ý hoặc nấu xong một công thức, số liệu sẽ hiện ở đây.</p>${st.saved_count ? `<p class="text-[10px] text-[#64748B]">Đã lưu ${st.saved_count} món.</p>` : ""}`;
    else {
      const spend = st.spend_estimate_vnd == null ? "Chưa rõ giá" : "~" + money(st.spend_estimate_vnd);
      const spendSub = st.spend_estimate_vnd == null ? "các bữa đã ghi chưa có giá" : `ước tính · ${st.spend_meals}/${st.meals_total} bữa có giá`;
      body = `<div class="grid grid-cols-3 gap-2 text-center">
          <div data-prof-stat="meals" class="p-2.5 rounded-2xl bg-[#DCFCE7]"><div class="text-base font-extrabold text-[#15803D]">${st.meals_total}</div><div class="text-[10px] text-[#166534]">bữa đã ăn</div><div class="text-[9px] text-[#64748B]">30 ngày: ${st.meals_30d}</div></div>
          <div data-prof-stat="spend" class="p-2.5 rounded-2xl bg-[#FEF3C7]"><div class="text-sm font-extrabold text-[#B45309]">${H(spend)}</div><div class="text-[10px] text-[#92400E]">chi tiêu</div><div class="text-[9px] text-[#64748B]">${H(spendSub)}</div></div>
          <div data-prof-stat="dishes" class="p-2.5 rounded-2xl bg-[#DBEAFE]"><div class="text-base font-extrabold text-[#1D4ED8]">${st.distinct_dishes}</div><div class="text-[10px] text-[#1E40AF]">món khác nhau</div><div class="text-[9px] text-[#64748B]">tự nấu: ${st.cooked}</div></div>
        </div>
        <div><div class="text-[10px] font-bold uppercase text-[#64748B] mb-1">Món hay ăn</div>${(st.top_dishes || []).length
          ? `<ol data-prof-top class="space-y-1">${st.top_dishes.map((d, i) => `<li class="flex justify-between"><span>${i + 1}. ${d.dish_id ? `<button type="button" onclick="P2.dish('${H(String(d.dish_id).replace(/'/g, ""))}')" class="font-bold underline decoration-dotted text-left">${H(d.name)}</button>` : `<b>${H(d.name)}</b>`}</span><span class="text-[#64748B]">×${d.count}</span></li>`).join("")}</ol>`
          : '<p class="text-[#64748B]">Chưa đủ dữ liệu.</p>'}</div>`;
    }
    return `<div data-prof-stats data-profile-side class="p-4 rounded-3xl bg-white border border-[#E2E8F0] space-y-3">${head}${body}</div>`;
  }

  const PROFILE_UI = (window.PROFILE_UI = {
    state: S,
    invalidate() { S.stats = null; },
    s09(root, p) {
      if (!S.stats && !S.statsBusy) loadStats();
      if (!S.avatar && !S.avatarBusy) loadAvatar();
      const card = root.querySelector(".bg-\\[\\#18181B\\]");
      // Avatar: the hero's mascot becomes the user's picture (the card itself still opens Khẩu vị).
      const pic = card?.firstElementChild;
      if (pic && !card.querySelector("[data-prof-avatar]")) {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("data-prof-avatar", "");
        b.setAttribute("aria-label", "Đổi ảnh đại diện");
        b.setAttribute("onclick", "event.stopPropagation();PROFILE_UI.open('avatar')");
        b.className = "relative shrink-0";
        b.innerHTML = avatarHtml(p) + '<span class="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#FBBF24] text-[#0F172A] text-[11px] flex items-center justify-center shadow">✎</span>';
        pic.replaceWith(b);
      }
      const summary = card?.querySelector(".text-\\[10px\\].text-gray-300");
      if (summary) summary.textContent = "Ngân sách " + budgetText(p) + ((p.regions || []).length ? " · Vị " + p.regions.map((r) => REGION[r] || r).join(" & ") : "");
      // Taste rows + sheet, before the settings button (main column on wide screens).
      const settings = root.querySelector('[onclick*="M1-S10"]');
      const tiles = root.querySelector(".grid.grid-cols-2");
      const anchor = tiles || settings;
      if (!anchor) return;
      const area = p.location_set ? (p.area_name || "Vị trí đã lưu") : "Chưa chọn (đang dùng mặc định Biên Hòa)";
      const party = Number.isInteger(p.party_size) ? p.party_size : null;
      const html = sheetHtml(p) + `<div data-prof-taste class="bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] divide-y divide-[#E2E8F0] space-y-3">
          <div class="flex justify-between items-center"><b class="text-sm">🍜 Khẩu vị & thói quen</b><span class="text-[10px] text-[#64748B]">bấm để sửa</span></div>
          ${row("Tên hiển thị", p.name || "Chưa đặt", "PROFILE_UI.open('name')")}
          ${row("Vùng miền yêu thích", (p.regions || []).map((r) => "Miền " + (REGION[r] || r)).join(", ") || "Chưa chọn", "goScreen('M1-S03')")}
          ${row("Độ cay", "Mức " + (p.spice_level ?? 0) + " · " + (SPICE[p.spice_level] || ""), "goScreen('M1-S04')")}
          ${row("Ngân sách mỗi bữa / người", budgetText(p), "goScreen('M1-S07')")}
          ${row("Vị trí tìm quán", area + " · bán kính " + Math.round((p.radius_m || 3000) / 100) / 10 + " km", "goScreen('M1-S08')")}
          <div data-prof-party class="flex justify-between items-center pt-3"><div><b>Số người ăn thường ngày</b><div class="text-[10px] text-[#64748B]">${party ? "Măm dùng khi bạn không nói số người" : "Chưa đặt · Măm tạm tính 2 người"}</div></div>
            <div class="flex items-center gap-2"><button type="button" aria-label="Bớt 1 người" onclick="PROFILE_UI.party(-1)" ${party === 1 ? 'disabled style="opacity:.4"' : ""} class="w-8 h-8 rounded-full bg-white border border-[#E2E8F0] font-extrabold">−</button><b data-prof-party-n class="w-6 text-center">${party ?? "–"}</b><button type="button" aria-label="Thêm 1 người" onclick="PROFILE_UI.party(1)" ${party === 20 ? 'disabled style="opacity:.4"' : ""} class="w-8 h-8 rounded-full bg-white border border-[#E2E8F0] font-extrabold">+</button></div></div>
        </div>`
        + statsHtml()
        + `<div data-prof-links class="bg-[#F8FAFC] rounded-3xl px-4 pb-4 pt-1 border border-[#E2E8F0] divide-y divide-[#E2E8F0] space-y-3">
          ${row("🍽️ Lịch sử ăn uống", "Món đã ăn, đã nấu, đã đặt", "goScreen('M3-S07')", "Xem →")}
          ${row("🔖 Món đã lưu", S.stats && !S.stats.error ? S.stats.saved_count + " món trong bộ sưu tập" : "Bộ sưu tập của bạn", "goScreen('M2-S08')", "Xem →")}
          ${row("🔔 Thông báo & nhắc bữa", "Hộp thư trong ứng dụng", "goScreen('M8-S01')", "Xem →")}
        </div>`;
      anchor.insertAdjacentHTML("afterend", html);
      if (signedIn() && settings) {
        root.insertAdjacentHTML("beforeend", '<button type="button" data-prof-logout onclick="PROFILE_UI.logout()" class="w-full py-3 rounded-full bg-white border border-[#E2E8F0] text-[#BE123C] font-extrabold">Đăng xuất</button>');
      }
    },
    s10(root, p) {
      if (!S.me && !S.meBusy) loadMe();
      const box = root.querySelector(".bg-\\[\\#F8FAFC\\].rounded-3xl");
      // Consent: what the switch really does (src/modules/m3.js personalizationOff).
      const consent = [...root.querySelectorAll(".flex.justify-between")].find((n) => /Đồng ý cá nhân hóa/.test(n.textContent));
      const sub = consent?.querySelector(".text-\\[10px\\]");
      const sw = consent?.querySelector('[role="switch"]');
      if (sub) sub.textContent = p.consent_at
        ? (p.pdpd_consent ? "Bật: Măm ghi nhớ sở thích và dùng lịch sử ăn để gợi ý. Dị ứng luôn được lọc." : "Tắt: Măm không ghi nhớ, không dùng lịch sử ăn để gợi ý. Dị ứng vẫn luôn được lọc.")
        : "Bạn chưa chọn. Măm đang dùng trí nhớ và lịch sử ăn như mặc định — bật để đồng ý, bấm lần nữa để tắt.";
      if (sw && !p.consent_at) { sw.textContent = "Chưa chọn"; sw.setAttribute("aria-checked", "mixed"); }
      // Account row at the top of the settings card.
      if (box && !box.querySelector("[data-prof-account]")) {
        const me = S.me;
        const who = !me ? "Đang tải…" : me.error ? "Chưa tải được thông tin tài khoản" : me.guest ? "Khách · dữ liệu gắn với trình duyệt này, đăng nhập để giữ lâu dài"
          : (me.phone ? "Số điện thoại " + String(me.phone).replace(/^(\d{3})\d+(\d{3})$/, "$1•••$2") : "Tài khoản Google") + (me.role && me.role !== "user" ? " · " + me.role : "");
        box.insertAdjacentHTML("afterbegin", `<div data-prof-account class="flex justify-between items-center pt-1"><div><b>Tài khoản</b><div class="text-[10px] text-[#64748B]">${H(who)}</div></div>${me?.guest ? `<button type="button" onclick="goScreen('M1-S01')" class="font-bold text-[#F59E0B]">Đăng nhập →</button>` : ""}</div>`);
      }
      const del = root.lastElementChild;
      if (S.sheet === "delete" && del) {
        del.insertAdjacentHTML("beforebegin", `<div data-prof-sheet="delete" class="p-4 rounded-3xl bg-[#FFF1F2] border border-[#FECDD3] space-y-2.5" role="alertdialog" aria-labelledby="prof-del-title">
          <b id="prof-del-title" class="text-[#BE123C]">Xóa vĩnh viễn tài khoản và dữ liệu?</b>
          <p class="text-[10px] text-[#334155]">Sẽ xóa hồ sơ khẩu vị, dị ứng, ảnh đại diện, món đã lưu, lịch sử ăn uống, trí nhớ Măm, tủ lạnh, thực đơn tuần. Không thể hoàn tác. Nên <button type="button" onclick="P2.exportData()" class="font-bold text-[#1D4ED8] underline">tải dữ liệu về</button> trước.</p>
          <label for="prof-del-input" class="block text-[10px] font-bold">Gõ <b>XÓA</b> để xác nhận</label>
          <input id="prof-del-input" data-prof-del-input autocomplete="off" class="w-full px-3 py-2.5 rounded-2xl bg-white border border-[#FECDD3] font-bold focus:outline-none">
          <div class="grid grid-cols-2 gap-2"><button type="button" onclick="PROFILE_UI.close()" class="py-2.5 rounded-full bg-white border border-[#E2E8F0] font-bold">Hủy</button><button type="button" data-prof-del-confirm onclick="PROFILE_UI.confirmDelete()" class="py-2.5 rounded-full bg-[#BE123C] text-white font-extrabold">Xóa vĩnh viễn</button></div>
        </div>`);
      }
      if (signedIn() && del) del.insertAdjacentHTML("beforebegin", '<button type="button" data-prof-logout onclick="PROFILE_UI.logout()" class="w-full py-3 rounded-full bg-white border border-[#E2E8F0] text-[#334155] font-extrabold">Đăng xuất</button>');
    },
    open(which) { S.sheet = S.sheet === which ? null : which; rerender(); if (which === "name") setTimeout(() => document.querySelector("[data-prof-name-input]")?.focus(), 50); },
    close() { S.sheet = null; rerender(); },
    reloadStats() { S.stats = null; loadStats(true); rerender(); },
    async patch(body, okMsg) {
      try {
        const p = await req("/me/profile", "PATCH", body);
        window.P2?.profileSaved?.(p);
        S.sheet = null;
        rerender();
        if (okMsg) note(okMsg);
        return p;
      } catch (e) {
        note(e.status === 400 ? "Giá trị chưa hợp lệ: " + e.message : "Chưa lưu được. Kiểm tra mạng rồi thử lại.");
        return null;
      }
    },
    saveName() {
      const v = (document.querySelector("[data-prof-name-input]")?.value || "").trim();
      if (!v) return note("Tên không được để trống.");
      if (/[<>]/.test(v)) return note("Tên không được chứa ký tự < hoặc >.");
      return PROFILE_UI.patch({ name: v.slice(0, 60) }, "Đã lưu tên hiển thị.");
    },
    party(delta) {
      const cur = Number.isInteger(window.P2?.state?.cache?.profile?.data?.party_size) ? window.P2.state.cache.profile.data.party_size : 2;
      const next = Math.max(1, Math.min(20, cur + delta));
      return PROFILE_UI.patch({ party_size: next }, "Đã lưu: " + next + " người ăn.");
    },
    async preset(id) {
      try {
        const d = await req("/me/avatar", "PUT", { preset: id });
        S.avatar = d.avatar; S.sheet = null;
        window.P2?.profileSaved?.(d.profile);
        rerender();
        note("Đã đổi ảnh đại diện.");
      } catch (e) { note("Chưa lưu được ảnh đại diện. Thử lại sau."); }
    },
    // Center-crop to 256×256 JPEG in the browser; only that small copy is sent.
    async shrink(file) {
      const url = URL.createObjectURL(file);
      try {
        const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("Không đọc được ảnh")); i.src = url; });
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const c = document.createElement("canvas");
        c.width = c.height = 256;
        c.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
        for (const q of [0.85, 0.7, 0.5]) {
          const d = c.toDataURL("image/jpeg", q);
          if ((d.length - 23) * 0.75 <= MAX_UPLOAD) return d;
        }
        throw new Error("Ảnh vẫn quá lớn sau khi thu nhỏ");
      } finally { URL.revokeObjectURL(url); }
    },
    async upload(input) {
      const file = input?.files?.[0];
      if (!file) return;
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return note("Chỉ nhận ảnh JPG, PNG hoặc WebP.");
      if (file.size > 15 * 1024 * 1024) return note("Ảnh quá lớn (tối đa 15 MB trước khi thu nhỏ).");
      note("Đang thu nhỏ và tải ảnh…");
      try {
        const data = await PROFILE_UI.shrink(file);
        const d = await req("/me/avatar", "PUT", { image: data });
        S.avatar = d.avatar; S.sheet = null;
        window.P2?.profileSaved?.(d.profile);
        rerender();
        note("Đã cập nhật ảnh đại diện.");
      } catch (e) { note(e.status === 413 ? "Ảnh quá lớn (tối đa 200 KB sau khi thu nhỏ)." : "Chưa tải được ảnh: " + e.message); }
    },
    async removeAvatar() {
      try {
        const d = await req("/me/avatar", "DELETE");
        S.avatar = d.avatar; S.sheet = null;
        window.P2?.profileSaved?.(d.profile);
        rerender();
        note("Đã xóa ảnh đại diện.");
      } catch (e) { note("Chưa xóa được ảnh. Thử lại sau."); }
    },
    logout() {
      window.TOV_AUTH?.logout();
      Object.assign(S, { stats: null, avatar: null, me: null, sheet: null });
      try { window.P2.state.cache = {}; } catch (_) {}
      window.M9Forms?.syncRole?.();
      window.APP_NAV?.syncRole?.(true);
      goScreen("M1-S01");
      note("Đã đăng xuất.");
    },
    askDelete() { S.sheet = "delete"; rerender(); setTimeout(() => document.querySelector("[data-prof-del-input]")?.focus(), 50); },
    confirmDelete() {
      const v = (document.querySelector("[data-prof-del-input]")?.value || "").trim().normalize("NFC").toUpperCase();
      if (v !== "XÓA" && v !== "XOÁ" && v !== "XOA") return note("Gõ XÓA để xác nhận xóa tài khoản.");
      S.sheet = null;
      Object.assign(S, { stats: null, avatar: null, me: null });
      window.P2?.deleteAccount(true);
    },
  });
})();
