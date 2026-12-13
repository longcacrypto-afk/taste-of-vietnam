/* <profile-ui> Hồ sơ (M1-S09) and Cài đặt (M1-S10): the parts added to the two existing screens.
 *   M1-S09 s09(root, p)  avatar (preset mascot or uploaded picture, PUT /me/avatar), the taste rows
 *                        (name, regions, spice, budget, location, party size — each opens its own
 *                        step M1-S03…S08 or saves in place), "Thống kê của tôi" from GET /me/stats,
 *                        shortcuts (Lịch sử ăn uống M3-S07, Món đã lưu M2-S08, Thông báo M8-S01),
 *                        Đăng xuất for a signed-in account.
 *   M1-S10 s10(root, p)  account row, honest wording for the consent switch, Đăng xuất, and the
 *                        delete-account confirmation (type XÓA) that replaces the browser confirm().
 *   profile3 (03/12)     M1-S09 "Mục tiêu năng lượng" (kcal_goal, progress from GET /me/stats
 *                        kcal_today) + chuỗi ngày in the stats card; M1-S10 "Thiết bị đang đăng nhập"
 *                        (GET/DELETE /me/sessions) and deletion with a 14-day grace (POST/DELETE
 *                        /me/deletion; pending banner on both screens).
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
  const S = { stats: null, statsBusy: false, avatar: null, avatarBusy: false, sheet: null, me: null, meBusy: false,
    comp: null, compBusy: false, member: null, showLog: false, sessions: null, sessionsBusy: false, kcalEdit: false };
  // profile3 (03/12): mục tiêu kcal, phiên theo thiết bị, xóa có hạn chờ, chuỗi ngày (docs/plan/PROFILE_AUDIT.md "Đợt 3").
  const KCAL_PRESETS = [1500, 1800, 2000, 2200, 2500];
  // profile2 (03/12): hộ ăn, không thích, bếp, địa chỉ đã lưu, đồng ý từng mục đích (docs/plan/PROFILE_RESEARCH.md).
  const ALLERGY = { shrimp: "Tôm", shellfish: "Cua/mực/sò", peanut: "Đậu phộng", dairy: "Sữa", gluten: "Gluten", egg: "Trứng", soy: "Đậu nành", fish: "Cá/nước mắm", shrimp_paste: "Mắm tôm/ruốc" };
  const AGE = { infant: "Em bé (<2 tuổi)", child: "Trẻ em", teen: "Thiếu niên", adult: "Người lớn", senior: "Người cao tuổi" };
  const TOOLS = { oven: "Lò nướng", microwave: "Lò vi sóng", air_fryer: "Nồi chiên không dầu", pressure_cooker: "Nồi áp suất", steamer: "Xửng / nồi hấp", blender: "Máy xay" };
  const SKILL = { beginner: "Mới tập nấu", home: "Nấu thường ngày", confident: "Nấu thạo" };
  const MINUTES = [15, 30, 45, 60, 90, 120];
  const DISLIKE_SUGGEST = ["rau mùi", "ngò gai", "rau răm", "hành", "tỏi", "nấm", "gan", "lòng", "mắm tôm", "sả", "khổ qua", "tiết"];
  const PLACE_LABEL = { home: "🏠 Nhà", work: "🏢 Công ty", other: "📌 Khác" };
  const PURPOSE = { ai_personalization: "Cá nhân hóa bằng AI (trí nhớ Măm)", precise_location: "Vị trí GPS chính xác", household_health_data: "Dị ứng của thành viên hộ ăn" };
  const prof = () => window.P2?.state?.cache?.profile?.data || {};
  const chip = (on, label, code, attr = "") => `<button type="button" ${attr} aria-pressed="${on}" onclick="${code}" class="px-3 py-1.5 rounded-full text-[11px] font-bold" style="${on ? "background:#FBBF24;color:#0F172A;border:1px solid #FBBF24" : "background:#fff;color:#334155;border:1px solid #E2E8F0"}">${H(label)}</button>`;
  const when = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }); };
  const newId = () => "hh-" + Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, "a").padEnd(6, "0");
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
  async function loadComp(force) {
    if (S.compBusy || (!force && S.comp && !S.comp.error)) return;
    S.compBusy = true;
    try { S.comp = await req("/me/completeness"); } catch (e) { S.comp = { error: e.message }; }
    S.compBusy = false;
    rerender();
  }
  async function loadSessions(force) {
    if (S.sessionsBusy || (!force && S.sessions && !S.sessions.error)) return;
    S.sessionsBusy = true;
    try { S.sessions = await req("/me/sessions"); } catch (e) { S.sessions = { error: e.message }; }
    S.sessionsBusy = false;
    rerender();
  }
  const ago = (iso) => {
    const t = Date.parse(iso); if (!Number.isFinite(t)) return "";
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    return m < 5 ? "vừa dùng" : m < 60 ? m + " phút trước" : m < 1440 ? Math.round(m / 60) + " giờ trước" : Math.round(m / 1440) + " ngày trước";
  };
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
        ${streakHtml(st)}
        <div><div class="text-[10px] font-bold uppercase text-[#64748B] mb-1">Món hay ăn</div>${(st.top_dishes || []).length
          ? `<ol data-prof-top class="space-y-1">${st.top_dishes.map((d, i) => `<li class="flex justify-between"><span>${i + 1}. ${d.dish_id ? `<button type="button" onclick="P2.dish('${H(String(d.dish_id).replace(/'/g, ""))}')" class="font-bold underline decoration-dotted text-left">${H(d.name)}</button>` : `<b>${H(d.name)}</b>`}</span><span class="text-[#64748B]">×${d.count}</span></li>`).join("")}</ol>`
          : '<p class="text-[#64748B]">Chưa đủ dữ liệu.</p>'}</div>`;
    }
    return `<div data-prof-stats data-profile-side class="p-4 rounded-3xl bg-white border border-[#E2E8F0] space-y-3">${head}${body}</div>`;
  }


  // Chuỗi ngày & món mới thử: only from logged meals (GET /me/stats), badges live in M12-S02.
  function streakHtml(st) {
    const alive = st.streak_days > 0;
    return `<div data-prof-streak class="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-[#FFF7ED] border border-[#FED7AA]">
      <div class="min-w-0"><b>🔥 ${alive ? "Chuỗi " + st.streak_days + " ngày" : "Chưa có chuỗi"}</b><div class="text-[10px] text-[#9A3412]">${alive ? (st.logged_today ? "Hôm nay đã ghi bữa." : "Ghi một bữa hôm nay để giữ chuỗi.") : "Ghi “Đã ăn” hoặc nấu xong một món mỗi ngày để bắt đầu."} Dài nhất: ${st.best_streak_days || 0} ngày · Món mới thử 30 ngày: ${st.new_dishes_30d || 0}</div></div>
      <button type="button" onclick="goScreen('M12-S02')" class="shrink-0 font-bold text-[#F59E0B]">Huy hiệu →</button>
    </div>`;
  }
  // Mục tiêu năng lượng (tùy chọn): progress only from logged dishes with a recorded kcal value.
  function kcalHtml(p) {
    const goal = Number.isInteger(p.kcal_goal) ? p.kcal_goal : null;
    const k = S.stats && !S.stats.error ? S.stats.kcal_today : null;
    let today = "";
    if (goal && k) {
      const pct = Math.min(100, Math.round((k.kcal / goal) * 100));
      today = k.meals_today
        ? `<div class="flex justify-between items-baseline"><span>Hôm nay: <b data-kcal-today>${k.kcal.toLocaleString("vi-VN")} / ${goal.toLocaleString("vi-VN")} kcal</b></span><span data-kcal-known class="text-[10px] text-[#64748B]">${k.meals_with_kcal}/${k.meals_today} món có kcal</span></div>
          <div class="h-2 rounded-full bg-[#F1F5F9] overflow-hidden" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${k.kcal}" aria-label="Năng lượng hôm nay"><div class="h-full ${k.kcal > goal ? "bg-[#F97316]" : "bg-[#22C55E]"}" style="width:${pct}%"></div></div>
          ${k.meals_with_kcal < k.meals_today ? '<p class="text-[10px] text-[#64748B]">Món chưa có số kcal không được cộng — con số thật có thể cao hơn.</p>' : ""}`
        : '<p data-kcal-empty class="text-[#334155]">Hôm nay chưa ghi món nào. Bấm “Đã ăn” ở món gợi ý để theo dõi.</p>';
    } else if (goal && !k) today = '<p role="status" class="text-[#64748B]">Đang tải…</p>';
    const editing = S.kcalEdit || !goal;
    return `<div data-prof-kcal class="bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] space-y-2.5">
      <div class="flex justify-between items-center"><b class="text-sm">🎯 Mục tiêu năng lượng</b><span class="text-[10px] text-[#64748B]">tùy chọn</span></div>
      ${goal ? `<div class="flex justify-between items-center"><span>Mỗi ngày: <b>${goal.toLocaleString("vi-VN")} kcal</b></span>${S.kcalEdit ? "" : '<button type="button" data-kcal-edit onclick="PROFILE_UI.kcalEdit()" class="font-bold text-[#F59E0B]">Sửa</button>'}</div>` : '<p class="text-[#334155]">Muốn gợi ý nhẹ bụng hơn hoặc no hơn? Đặt mức kcal/ngày — món có số kcal được ưu tiên khi vừa với phần còn lại trong ngày.</p>'}
      ${today}
      ${editing ? `<div class="flex flex-wrap gap-1.5">${KCAL_PRESETS.map((n) => chip(goal === n, n.toLocaleString("vi-VN"), `PROFILE_UI.kcal(${n})`, `data-kcal-set="${n}"`)).join("")}</div>
      <div class="flex gap-2"><input data-kcal-input type="number" inputmode="numeric" min="1000" max="4000" step="50" placeholder="Số khác (1000–4000)" aria-label="Mục tiêu kcal mỗi ngày" class="flex-1 min-w-0 px-3 py-2 rounded-2xl bg-white border border-[#E2E8F0] focus:outline-none focus:border-[#FBBF24]"><button type="button" onclick="PROFILE_UI.kcalCustom()" class="px-4 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Lưu</button></div>
      ${goal ? `<div class="flex gap-3"><button type="button" data-kcal-clear onclick="PROFILE_UI.kcal(null)" class="text-[10px] text-[#BE123C] font-bold underline">Bỏ mục tiêu</button><button type="button" onclick="PROFILE_UI.kcalEdit()" class="text-[10px] text-[#64748B] underline">Đóng</button></div>` : ""}` : ""}
      <p data-kcal-disclaimer class="text-[10px] text-[#64748B]">Không phải tư vấn y khoa hay dinh dưỡng. Số kcal là ước tính cho 1 phần, chỉ một phần món có số liệu; món chưa có kcal không bị ẩn. Có bệnh lý, đang mang thai hoặc cần ăn kiêng — hỏi bác sĩ/chuyên gia dinh dưỡng.</p>
    </div>`;
  }
  function deletionBanner() {
    const d = S.me?.deletion_pending;
    if (!d) return "";
    return `<div data-prof-deletion-pending role="alert" class="p-4 rounded-3xl bg-[#FFF1F2] border border-[#FECDD3] space-y-2">
      <b class="text-[#BE123C]">Tài khoản đang chờ xóa</b>
      <p class="text-[11px] text-[#334155]">Yêu cầu lúc ${H(when(d.requested_at))}. Sẽ xóa vĩnh viễn lúc <b>${H(when(d.due_at))}</b> (còn ${d.days_left} ngày).</p>
      <button type="button" data-prof-deletion-cancel onclick="PROFILE_UI.cancelDeletion()" class="w-full py-2.5 rounded-full bg-[#0F172A] text-white font-extrabold">Hủy yêu cầu xóa, giữ tài khoản</button>
    </div>`;
  }
  function compHtml() {
    const c = S.comp;
    if (!c || c.error) return c?.error ? `<div data-prof-comp class="text-[10px] text-[#64748B]">Chưa tải được mức hoàn thiện hồ sơ. <button type="button" onclick="PROFILE_UI.reloadComp()" class="font-bold text-[#F59E0B]">Thử lại</button></div>` : "";
    const left = c.items.filter((i) => !i.done);
    return `<div data-prof-comp class="p-4 rounded-3xl bg-white border border-[#E2E8F0] space-y-2">
      <div class="flex justify-between items-center"><b class="text-sm">Hồ sơ hoàn thiện ${c.percent}%</b><span class="text-[10px] text-[#64748B]">${c.done}/${c.total} mục</span></div>
      <div class="h-2 rounded-full bg-[#F1F5F9] overflow-hidden" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${c.percent}" aria-label="Mức hoàn thiện hồ sơ"><div class="h-full bg-[#22C55E]" style="width:${c.percent}%"></div></div>
      ${left.length ? `<div class="flex flex-wrap gap-1.5">${left.map((i) => `<button type="button" data-prof-comp-item="${i.key}" onclick="PROFILE_UI.fill('${i.key}','${i.screen}')" class="px-2.5 py-1 rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[10px] font-bold text-[#92400E]">+ ${H(i.label)}</button>`).join("")}</div><p class="text-[10px] text-[#64748B]">Khai càng đủ, gợi ý càng đúng. Dị ứng và vị trí ảnh hưởng nhiều nhất.</p>` : '<p class="text-[10px] text-[#15803D]">Đã khai đủ các mục chính.</p>'}
    </div>`;
  }
  function memberForm(m) {
    const a = new Set(m.allergies || []);
    return `<div data-prof-sheet="member" class="p-4 rounded-3xl bg-[#FFFBEB] border border-[#FDE68A] space-y-2.5">
      <div class="flex justify-between items-center"><b>${m._new ? "Thêm thành viên" : "Sửa thành viên"}</b><button type="button" onclick="PROFILE_UI.close()" class="font-bold text-[#64748B]">Đóng</button></div>
      <label class="block text-[10px] font-bold" for="hh-name">Tên gọi</label>
      <input id="hh-name" data-hh-name maxlength="40" value="${H(m.name || "")}" placeholder="VD: Bé Na, Bà nội" class="w-full px-3 py-2 rounded-2xl bg-white border border-[#E2E8F0] font-bold focus:outline-none focus:border-[#FBBF24]">
      <div class="text-[10px] font-bold">Nhóm tuổi</div>
      <div class="flex flex-wrap gap-1.5">${Object.entries(AGE).map(([k, v]) => chip(m.age_group === k, v, `PROFILE_UI.mset('age_group','${k}')`, `data-hh-age="${k}"`)).join("")}</div>
      <div class="text-[10px] font-bold">Dị ứng của người này (lọc cứng khi ăn chung)</div>
      <div class="flex flex-wrap gap-1.5">${Object.entries(ALLERGY).map(([k, v]) => chip(a.has(k), v, `PROFILE_UI.mallergy('${k}')`, `data-hh-allergy="${k}"`)).join("")}</div>
      <label class="flex items-center gap-2 text-[11px]"><input type="checkbox" data-hh-eats ${m.eats_with !== false ? "checked" : ""} onchange="PROFILE_UI.mset('eats_with',this.checked)"> Thường ăn chung (áp dị ứng của người này vào mọi gợi ý)</label>
      ${a.size ? `<label class="flex items-start gap-2 text-[11px] p-2 rounded-2xl bg-white border border-[#FECDD3]"><input type="checkbox" data-hh-consent ${m.allergy_consent ? "checked" : ""} onchange="PROFILE_UI.mset('allergy_consent',this.checked)" class="mt-0.5"> <span>Tôi xác nhận người này (hoặc cha mẹ/người giám hộ) đồng ý cho lưu thông tin dị ứng. Đây là <b>dữ liệu sức khỏe — dữ liệu cá nhân nhạy cảm</b>, chỉ dùng để lọc món, không chia sẻ cho quán hay bên khác.</span></label>` : ""}
      <div class="grid grid-cols-2 gap-2">${m._new ? '<button type="button" onclick="PROFILE_UI.close()" class="py-2.5 rounded-full bg-white border border-[#E2E8F0] font-bold">Hủy</button>' : `<button type="button" data-hh-remove onclick="PROFILE_UI.removeMember('${m.id}')" class="py-2.5 rounded-full bg-white border border-[#FECDD3] text-[#BE123C] font-bold">Xóa thành viên</button>`}<button type="button" data-hh-save onclick="PROFILE_UI.saveMember()" class="py-2.5 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Lưu</button></div>
    </div>`;
  }
  function householdHtml(p) {
    const list = Array.isArray(p.household) ? p.household : [];
    const eating = list.filter((m) => m.eats_with !== false);
    const union = (p.hard_allergies || []).map((t) => ALLERGY[t] || t);
    const want = 1 + eating.length;
    return `<div data-prof-household class="bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] space-y-2.5">
      <div class="flex justify-between items-center"><b class="text-sm">👨‍👩‍👧 Hộ ăn</b><span class="text-[10px] text-[#64748B]">${list.length ? list.length + " thành viên" : "chưa có thành viên"}</span></div>
      ${list.length ? `<ul class="space-y-2">${list.map((m) => `<li data-hh-row="${H(m.id)}" class="flex justify-between items-center gap-2 p-2.5 rounded-2xl bg-white border border-[#E2E8F0]"><div class="min-w-0"><b>${H(m.name)}</b> <span class="text-[10px] text-[#64748B]">· ${H(AGE[m.age_group] || "")}</span><div class="text-[10px] ${m.allergies?.length ? "text-[#BE123C]" : "text-[#64748B]"} truncate">${m.allergies?.length ? "Dị ứng: " + H(m.allergies.map((t) => ALLERGY[t] || t).join(", ")) : "Không khai dị ứng"}</div></div>
        <div class="flex items-center gap-2 shrink-0"><button type="button" role="switch" aria-checked="${m.eats_with !== false}" aria-label="Ăn chung: ${H(m.name)}" onclick="PROFILE_UI.toggleEats('${H(m.id)}')" class="px-2 py-1 rounded-full text-[10px] font-bold" style="${m.eats_with !== false ? "background:#DCFCE7;color:#15803D" : "background:#F1F5F9;color:#475569"}">${m.eats_with !== false ? "Ăn chung" : "Không ăn chung"}</button><button type="button" onclick="PROFILE_UI.editMember('${H(m.id)}')" class="font-bold text-[#F59E0B]">Sửa</button></div></li>`).join("")}</ul>` : '<p class="text-[#334155]">Nấu hay ăn cùng người nhà? Thêm từng người với dị ứng riêng — mọi gợi ý sẽ tránh dị ứng của <b>tất cả người ăn chung</b>.</p>'}
      ${eating.length ? `<p data-hh-union class="text-[10px] text-[#BE123C]">Đang lọc cứng cho cả nhà: ${H(union.join(", ") || "không có dị ứng")}.</p>` : ""}
      ${eating.length && p.party_size !== want ? `<button type="button" data-hh-party onclick="PROFILE_UI.partySet(${want})" class="w-full py-2 rounded-full bg-white border border-[#E2E8F0] font-bold">Đặt số người ăn = ${want} (bạn + ${eating.length} người ăn chung)</button>` : ""}
      ${list.length < 10 ? `<button type="button" data-hh-add onclick="PROFILE_UI.addMember()" class="w-full py-2 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">+ Thêm thành viên</button>` : '<p class="text-[10px] text-[#64748B]">Tối đa 10 thành viên.</p>'}
    </div>`;
  }
  function dislikeHtml(p) {
    const list = p.disliked_ingredients || [];
    const hard = p.dislike_mode === "hard";
    const hidden = (p.disliked_dish_ids || []).length;
    const sugg = DISLIKE_SUGGEST.filter((x) => !list.includes(x)).slice(0, 8);
    return `<div data-prof-dislikes class="bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] space-y-2.5">
      <div class="flex justify-between items-center"><b class="text-sm">🙅 Nguyên liệu không thích</b><span class="text-[10px] text-[#64748B]">${list.length} mục</span></div>
      ${list.length ? `<div class="flex flex-wrap gap-1.5">${list.map((x, i) => `<span data-dislike="${H(x)}" class="inline-flex items-center gap-1 pl-3 pr-1 py-1 rounded-full bg-white border border-[#E2E8F0] text-[11px] font-bold">${H(x)}<button type="button" aria-label="Bỏ ${H(x)}" onclick="PROFILE_UI.dislikeRemove(${i})" class="w-5 h-5 rounded-full text-[#64748B]">×</button></span>`).join("")}</div>` : '<p class="text-[#334155]">Không ăn được rau mùi, hành hay nội tạng? Thêm vào đây — khác với dị ứng, đây là sở thích.</p>'}
      <div class="flex gap-2"><input data-dislike-input maxlength="40" placeholder="VD: rau mùi" aria-label="Thêm nguyên liệu không thích" onkeydown="if(event.key==='Enter')PROFILE_UI.dislikeAdd()" class="flex-1 min-w-0 px-3 py-2 rounded-2xl bg-white border border-[#E2E8F0] focus:outline-none focus:border-[#FBBF24]"><button type="button" onclick="PROFILE_UI.dislikeAdd()" class="px-4 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Thêm</button></div>
      ${sugg.length ? `<div class="flex flex-wrap gap-1.5">${sugg.map((x) => `<button type="button" onclick="PROFILE_UI.dislikeAdd('${H(x)}')" class="px-2.5 py-1 rounded-full bg-white border border-dashed border-[#CBD5E1] text-[10px]">+ ${H(x)}</button>`).join("")}</div>` : ""}
      <div class="flex gap-1.5 items-center"><span class="text-[10px] font-bold mr-1">Cách xử lý:</span>${chip(!hard, "Xếp sau", "PROFILE_UI.dislikeMode('soft')", 'data-dislike-mode="soft"')}${chip(hard, "Ẩn hẳn", "PROFILE_UI.dislikeMode('hard')", 'data-dislike-mode="hard"')}</div>
      <p class="text-[10px] text-[#64748B]">${hard ? "Ẩn hẳn: món có nguyên liệu này không được gợi ý (Hôm nay, Măm, Vòng quay, Thực đơn tuần, Tủ lạnh)." : "Xếp sau: món vẫn có thể hiện nhưng đứng sau, kèm ghi chú “bạn không thích”."} Khớp theo tên món và tên nguyên liệu trong công thức.</p>
      ${hidden ? `<div class="flex justify-between items-center pt-1"><span class="text-[11px]">Món đã bấm “không thích”: <b>${hidden}</b></span><button type="button" data-unhide onclick="PROFILE_UI.unhideAll()" class="font-bold text-[#F59E0B]">Bỏ ẩn tất cả</button></div>` : ""}
    </div>`;
  }
  function kitchenHtml(p) {
    const tools = Array.isArray(p.kitchen_tools) ? p.kitchen_tools : null;
    return `<div data-prof-kitchen class="bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] space-y-2.5">
      <div class="flex justify-between items-center"><b class="text-sm">🍳 Bếp của tôi</b><span class="text-[10px] text-[#64748B]">cho gợi ý tự nấu</span></div>
      <div class="text-[10px] font-bold">Thời gian nấu tối đa (cả sơ chế, chờ)</div>
      <div class="flex flex-wrap gap-1.5">${chip(!Number.isInteger(p.cook_max_minutes), "Không giới hạn", "PROFILE_UI.kset('cook_max_minutes',null)", 'data-cook-min="none"')}${MINUTES.map((n) => chip(p.cook_max_minutes === n, n < 60 ? n + " phút" : n / 60 + " giờ", `PROFILE_UI.kset('cook_max_minutes',${n})`, `data-cook-min="${n}"`)).join("")}</div>
      <div class="text-[10px] font-bold">Trình độ nấu</div>
      <div class="flex flex-wrap gap-1.5">${Object.entries(SKILL).map(([k, v]) => chip(p.cook_skill === k, v, `PROFILE_UI.kset('cook_skill','${k}')`, `data-cook-skill="${k}"`)).join("")}</div>
      <div class="text-[10px] font-bold">Dụng cụ có sẵn ${tools ? "" : '<span class="font-normal text-[#64748B]">· chưa khai (không lọc theo dụng cụ)</span>'}</div>
      <div class="flex flex-wrap gap-1.5">${Object.entries(TOOLS).map(([k, v]) => chip(!!tools?.includes(k), v, `PROFILE_UI.tool('${k}')`, `data-cook-tool="${k}"`)).join("")}${tools ? `<button type="button" onclick="PROFILE_UI.kset('kitchen_tools',null)" class="px-2.5 py-1 text-[10px] text-[#64748B] underline">Bỏ khai dụng cụ</button>` : ""}</div>
      <p class="text-[10px] text-[#64748B]">Công thức dài hơn thời gian đã chọn, món “Khó” khi bạn mới tập, hoặc cần dụng cụ bạn không có sẽ không được gợi ý tự nấu (vẫn gợi ý quán). Món chưa ghi thời gian không bị lọc. Dụng cụ nhận biết từ chữ trong công thức.</p>
    </div>`;
  }
  // Giao diện (UI mới): người dùng tự chọn; khách lưu trên máy (localStorage), tài khoản lưu vào hồ sơ (ui_theme).
  function themeHtml() {
    const T = window.TOV_THEME;
    if (!T) return "";
    const cur = T.get();
    const dark = T.resolve(cur) === "dark";
    const hint = cur === "system" ? "Đang theo cài đặt thiết bị: " + (dark ? "tối." : "sáng.")
      : cur === "dark" ? "Nền charcoal, điểm nhấn vàng — phong cách AI Chef như bản điện thoại." : "Giao diện sáng gốc của ứng dụng.";
    return `<div data-prof-theme class="bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] space-y-2.5">
      <div class="flex justify-between items-center"><b class="text-sm">🎨 Giao diện</b><span class="text-[10px] text-[#64748B]">${signedIn() ? "lưu theo tài khoản" : "lưu trên máy này"}</span></div>
      <div class="flex flex-wrap gap-1.5">${T.VALUES.map((v) => chip(cur === v, T.LABELS[v], `PROFILE_UI.theme('${v}')`, `data-ui-theme="${v}"`)).join("")}</div>
      <p class="text-[10px] text-[#64748B]">${hint}</p>
    </div>`;
  }
  function placesHtml(p) {
    const list = Array.isArray(p.saved_places) ? p.saved_places : [];
    const cur = (sp) => Math.abs(sp.lat - p.lat) < 1e-6 && Math.abs(sp.lng - p.lng) < 1e-6;
    return `<div data-prof-places class="bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] space-y-2.5">
      <div class="flex justify-between items-center"><b class="text-sm">📍 Địa chỉ đã lưu</b><span class="text-[10px] text-[#64748B]">đổi nhanh vị trí tìm quán</span></div>
      ${list.length ? `<div class="space-y-1.5">${list.map((sp) => `<div data-place-row="${sp.id}" class="flex justify-between items-center gap-2 p-2.5 rounded-2xl bg-white border ${cur(sp) ? "border-[#FBBF24]" : "border-[#E2E8F0]"}"><button type="button" onclick="PROFILE_UI.usePlace('${sp.id}')" class="min-w-0 text-left"><b>${PLACE_LABEL[sp.id]}</b><div class="text-[10px] text-[#64748B] truncate">${H(sp.name)}${sp.source === "gps" ? " · GPS" : ""}${cur(sp) ? " · đang dùng" : ""}</div></button><button type="button" aria-label="Xóa ${PLACE_LABEL[sp.id]}" onclick="PROFILE_UI.removePlace('${sp.id}')" class="text-[#BE123C] font-bold">Xóa</button></div>`).join("")}</div>` : '<p class="text-[#334155]">Trưa ở công ty, tối ở nhà? Lưu từng nơi để đổi bán kính tìm quán bằng một chạm.</p>'}
      ${p.location_set ? `<div class="text-[10px] font-bold">Lưu vị trí đang dùng (${H(p.area_name || "vị trí đã chọn")}) làm:</div><div class="flex flex-wrap gap-1.5">${Object.keys(PLACE_LABEL).map((id) => chip(false, PLACE_LABEL[id], `PROFILE_UI.savePlace('${id}')`, `data-place-save="${id}"`)).join("")}</div>` : `<button type="button" onclick="goScreen('M1-S08')" class="w-full py-2 rounded-full bg-white border border-[#E2E8F0] font-bold">Chọn vị trí trước →</button>`}
    </div>`;
  }
  function privacyHtml(p) {
    const gps = p.gps_consent === true;
    const members = (p.household || []).filter((m) => (m.allergies || []).length).length;
    const log = Array.isArray(p.consent_log) ? p.consent_log.slice().reverse() : [];
    return `<div data-prof-privacy class="bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] space-y-3">
      <div><b class="text-sm">🔒 Đồng ý theo từng mục đích</b><div class="text-[10px] text-[#64748B]">Theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và Nghị định 356/2025: mỗi mục đích một lựa chọn, không chọn sẵn, rút lại bất cứ lúc nào.</div></div>
      <div class="flex justify-between items-center gap-3"><div><b>Vị trí GPS chính xác</b><div class="text-[10px] text-[#64748B]">Dữ liệu nhạy cảm. Chỉ dùng khi bạn bấm “Dùng vị trí hiện tại” để tìm quán gần. Tắt = xóa tọa độ GPS đã lưu (khu vực đã chọn vẫn giữ).</div></div><button type="button" role="switch" data-consent-gps aria-checked="${gps}" aria-label="Đồng ý dùng vị trí GPS" onclick="PROFILE_UI.gps(${!gps})" class="shrink-0 px-3 py-1 rounded-full text-[10px] font-bold" style="${gps ? "background:#DCFCE7;color:#15803D" : "background:#F1F5F9;color:#475569"}">${gps ? "Đang bật" : "Đang tắt"}</button></div>
      <div class="flex justify-between items-center gap-3"><div><b>Dị ứng của bạn & hộ ăn</b><div class="text-[10px] text-[#64748B]">Dữ liệu sức khỏe — chỉ dùng để lọc món, luôn áp dụng khi bạn đã khai. ${members ? members + " thành viên đã xác nhận đồng ý." : "Chưa khai dị ứng cho thành viên nào."}</div></div><button type="button" onclick="goScreen('M1-S09')" class="shrink-0 font-bold text-[#F59E0B]">Xem →</button></div>
      <div class="flex justify-between items-center"><b>Lịch sử đồng ý</b><button type="button" data-consent-log-toggle onclick="PROFILE_UI.toggleLog()" class="font-bold text-[#1D4ED8]">${S.showLog ? "Ẩn" : "Xem (" + log.length + ")"}</button></div>
      ${S.showLog ? (log.length ? `<ol data-consent-log class="space-y-1 text-[10px]">${log.slice(0, 12).map((l) => `<li class="flex justify-between gap-2"><span>${l.granted ? "✅ Đồng ý" : "⛔ Rút lại"} · ${H(PURPOSE[l.purpose] || l.purpose)}</span><span class="text-[#64748B] shrink-0">${H(when(l.at))}</span></li>`).join("")}</ol><p class="text-[10px] text-[#64748B]">Toàn bộ lịch sử có trong tệp Tải dữ liệu về.</p>` : '<p class="text-[10px] text-[#64748B]">Chưa có lần đồng ý/rút lại nào được ghi.</p>') : ""}
    </div>`;
  }
  function linkedHtml() {
    const me = S.me;
    if (!me || me.error || me.guest) return "";
    const L = me.linked || {};
    const r = (label, ok, sub) => `<div class="flex justify-between items-center"><span>${label}</span><span class="text-[10px] font-bold ${ok === null ? "text-[#94A3B8]" : ok ? "text-[#15803D]" : "text-[#64748B]"}">${H(sub)}</span></div>`;
    return `<div data-prof-linked class="bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] space-y-2">
      <b class="text-sm">🔗 Liên kết tài khoản</b>
      ${r("📱 Số điện thoại", !!L.phone, L.phone ? "Đã liên kết" : "Chưa liên kết")}
      ${r("🟢 Google", !!L.google, L.google ? "Đã liên kết" + (L.google_email ? " · " + L.google_email : "") : "Chưa liên kết")}
      ${r("💬 Zalo", null, "Sắp có")}${r("🍎 Apple", null, "Sắp có")}
      <p class="text-[10px] text-[#64748B]">Zalo / Apple chưa mở (cần đăng ký với nhà cung cấp). Liên kết Google: đăng nhập bằng Google khi đang ở tài khoản này.</p>
    </div>`;
  }
  function sessionListHtml() {
    const d = S.sessions;
    if (!d || (S.sessionsBusy && !d)) return '<p role="status" class="text-[10px] text-[#64748B]">Đang tải danh sách phiên…</p>';
    if (d.error) return `<p role="alert" class="text-[10px] text-[#BE123C]">Chưa tải được danh sách phiên. <button type="button" onclick="PROFILE_UI.reloadSessions()" class="font-bold underline">Thử lại</button></p>`;
    const rows = (d.items || []).map((x) => `<li data-ses-row="${H(x.id)}" class="flex justify-between items-center gap-2 p-2.5 rounded-2xl bg-white border ${x.current ? "border-[#FBBF24]" : "border-[#E2E8F0]"}">
        <div class="min-w-0"><b>${/iPhone|iPad|Android/.test(x.os) ? "📱" : "💻"} ${H(x.label)}</b><div class="text-[10px] text-[#64748B]">${x.current ? "Thiết bị này · " : ""}${H(ago(x.last_seen_at))} · đăng nhập ${H(when(x.signed_in_at))}</div></div>
        ${x.current ? '<span class="shrink-0 text-[10px] font-bold text-[#15803D]">Đang dùng</span>' : `<button type="button" data-ses-remove="${H(x.id)}" onclick="PROFILE_UI.removeSession('${H(x.id)}')" class="shrink-0 font-bold text-[#BE123C]">Đăng xuất</button>`}</li>`).join("");
    return `${rows ? `<ul data-ses-list class="space-y-1.5">${rows}</ul>` : ""}
      ${d.legacy_current ? '<p class="text-[10px] text-[#64748B]">Thiết bị này đăng nhập trước khi có danh sách phiên nên chưa hiện tên. Đăng nhập lại để thấy tên thiết bị.</p>' : ""}
      <p class="text-[10px] text-[#64748B]">Chỉ lưu tên trình duyệt + hệ điều hành và lần dùng gần nhất, không lưu địa chỉ IP. Thiết bị đăng nhập trước 03/12/2026 không có trong danh sách — dùng nút dưới để thoát hết.</p>`;
  }
  function sessionsHtml() {
    if (!signedIn()) return "";
    if (!S.sessions && !S.sessionsBusy) loadSessions();
    const list = `<div data-prof-session-list class="bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] space-y-2"><div class="flex justify-between items-center"><b class="text-sm">📲 Thiết bị đang đăng nhập</b><span class="text-[10px] text-[#64748B]">${S.sessions?.items ? S.sessions.items.length + " phiên" : ""}</span></div>${sessionListHtml()}</div>`;
    if (S.sheet === "sessions") return `<div data-prof-sheet="sessions" class="p-4 rounded-3xl bg-[#FFFBEB] border border-[#FDE68A] space-y-2.5" role="alertdialog" aria-labelledby="prof-ses-title">
      <b id="prof-ses-title">Đăng xuất mọi thiết bị khác?</b>
      <p class="text-[10px] text-[#334155]">Mọi trình duyệt / điện thoại khác đang đăng nhập tài khoản này sẽ phải đăng nhập lại. Thiết bị này vẫn giữ đăng nhập.</p>
      <div class="grid grid-cols-2 gap-2"><button type="button" onclick="PROFILE_UI.close()" class="py-2.5 rounded-full bg-white border border-[#E2E8F0] font-bold">Hủy</button><button type="button" data-ses-confirm onclick="PROFILE_UI.revokeOthers()" class="py-2.5 rounded-full bg-[#0F172A] text-white font-extrabold">Đăng xuất thiết bị khác</button></div>
    </div>` + list;
    return list + `<button type="button" data-prof-sessions onclick="PROFILE_UI.open('sessions')" class="w-full py-3 rounded-full bg-white border border-[#E2E8F0] text-[#334155] font-extrabold">🔐 Đăng xuất mọi thiết bị khác</button>`;
  }

  const PROFILE_UI = (window.PROFILE_UI = {
    state: S,
    invalidate() { S.stats = null; S.comp = null; },
    s09(root, p) {
      if (!S.stats && !S.statsBusy) loadStats();
      if (!S.avatar && !S.avatarBusy) loadAvatar();
      if (!S.comp && !S.compBusy) loadComp();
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
      const eatingN = (p.household || []).filter((m) => m.eats_with !== false).length;
      const allergyTile = root.querySelector(".grid.grid-cols-2 b");
      if (allergyTile && eatingN && !/gồm hộ ăn/.test(allergyTile.textContent)) allergyTile.textContent += " · gồm hộ ăn";
      const summary = card?.querySelector(".text-\\[10px\\].text-gray-300");
      if (summary) summary.textContent = "Ngân sách " + budgetText(p) + ((p.regions || []).length ? " · Vị " + p.regions.map((r) => REGION[r] || r).join(" & ") : "");
      // Taste rows + sheet, before the settings button (main column on wide screens).
      const settings = root.querySelector('[onclick*="M1-S10"]');
      const tiles = root.querySelector(".grid.grid-cols-2");
      const anchor = tiles || settings;
      if (!anchor) return;
      const area = p.location_set ? (p.area_name || "Vị trí đã lưu") : "Chưa chọn (đang dùng mặc định Biên Hòa)";
      const party = Number.isInteger(p.party_size) ? p.party_size : null;
      if (signedIn() && !S.me && !S.meBusy) loadMe();
      const html = deletionBanner() + compHtml() + sheetHtml(p) + `<div data-prof-taste class="bg-[#F8FAFC] rounded-3xl p-4 border border-[#E2E8F0] divide-y divide-[#E2E8F0] space-y-3">
          <div class="flex justify-between items-center"><b class="text-sm">🍜 Khẩu vị & thói quen</b><span class="text-[10px] text-[#64748B]">bấm để sửa</span></div>
          ${row("Tên hiển thị", p.name || "Chưa đặt", "PROFILE_UI.open('name')")}
          ${row("Vùng miền yêu thích", (p.regions || []).map((r) => "Miền " + (REGION[r] || r)).join(", ") || "Chưa chọn", "goScreen('M1-S03')")}
          ${row("Độ cay", "Mức " + (p.spice_level ?? 0) + " · " + (SPICE[p.spice_level] || ""), "goScreen('M1-S04')")}
          ${row("Ngân sách mỗi bữa / người", budgetText(p), "goScreen('M1-S07')")}
          ${row("Vị trí tìm quán", area + " · bán kính " + Math.round((p.radius_m || 3000) / 100) / 10 + " km", "goScreen('M1-S08')")}
          <div data-prof-party class="flex justify-between items-center pt-3"><div><b>Số người ăn thường ngày</b><div class="text-[10px] text-[#64748B]">${party ? "Măm dùng khi bạn không nói số người" : "Chưa đặt · Măm tạm tính 2 người"}</div></div>
            <div class="flex items-center gap-2"><button type="button" aria-label="Bớt 1 người" onclick="PROFILE_UI.party(-1)" ${party === 1 ? 'disabled style="opacity:.4"' : ""} class="w-8 h-8 rounded-full bg-white border border-[#E2E8F0] font-extrabold">−</button><b data-prof-party-n class="w-6 text-center">${party ?? "–"}</b><button type="button" aria-label="Thêm 1 người" onclick="PROFILE_UI.party(1)" ${party === 20 ? 'disabled style="opacity:.4"' : ""} class="w-8 h-8 rounded-full bg-white border border-[#E2E8F0] font-extrabold">+</button></div></div>
        </div>`
        + themeHtml() + (S.sheet === "member" && S.member ? memberForm(S.member) : "") + householdHtml(p) + dislikeHtml(p)
        + statsHtml() + kcalHtml(p) + kitchenHtml(p) + placesHtml(p)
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
          : (me.phone ? "Số điện thoại " + String(me.phone).replace(/^(\+?\d{3})\d+(\d{3})$/, "$1•••$2") : "Tài khoản Google") + (me.role && me.role !== "user" ? " · " + me.role : "");
        box.insertAdjacentHTML("afterbegin", `<div data-prof-account class="flex justify-between items-center pt-1"><div><b>Tài khoản</b><div class="text-[10px] text-[#64748B]">${H(who)}</div></div>${me?.guest ? `<button type="button" onclick="goScreen('M1-S01')" class="font-bold text-[#F59E0B]">Đăng nhập →</button>` : ""}</div>`);
      }
      const del = root.lastElementChild;
      if (S.sheet === "delete" && del) {
        del.insertAdjacentHTML("beforebegin", `<div data-prof-sheet="delete" class="p-4 rounded-3xl bg-[#FFF1F2] border border-[#FECDD3] space-y-2.5" role="alertdialog" aria-labelledby="prof-del-title">
          <b id="prof-del-title" class="text-[#BE123C]">Xóa vĩnh viễn tài khoản và dữ liệu?</b>
          <p class="text-[10px] text-[#334155]">Sẽ xóa hồ sơ khẩu vị, dị ứng, ảnh đại diện, món đã lưu, lịch sử ăn uống, trí nhớ Măm, tủ lạnh, thực đơn tuần. Nên <button type="button" onclick="P2.exportData()" class="font-bold text-[#1D4ED8] underline">tải dữ liệu về</button> trước.</p>
          <p data-prof-del-grace class="text-[10px] text-[#334155]">${signedIn() ? "<b>Có 14 ngày để đổi ý:</b> mọi thiết bị bị đăng xuất ngay; đăng nhập lại trước hạn để hủy. Hết hạn, dữ liệu bị xóa vĩnh viễn, không khôi phục được." : "Dữ liệu khách trên trình duyệt này bị xóa <b>ngay</b>, không thể hoàn tác."}</p>
          <label for="prof-del-input" class="block text-[10px] font-bold">Gõ <b>XÓA</b> để xác nhận</label>
          <input id="prof-del-input" data-prof-del-input autocomplete="off" class="w-full px-3 py-2.5 rounded-2xl bg-white border border-[#FECDD3] font-bold focus:outline-none">
          <div class="grid grid-cols-2 gap-2"><button type="button" onclick="PROFILE_UI.close()" class="py-2.5 rounded-full bg-white border border-[#E2E8F0] font-bold">Hủy</button><button type="button" data-prof-del-confirm onclick="PROFILE_UI.confirmDelete()" class="py-2.5 rounded-full bg-[#BE123C] text-white font-extrabold">${signedIn() ? "Hẹn xóa sau 14 ngày" : "Xóa ngay"}</button></div>
        </div>`);
      }
      if (del && !root.querySelector("[data-prof-privacy]")) del.insertAdjacentHTML("beforebegin", deletionBanner() + privacyHtml(p) + linkedHtml() + sessionsHtml());
      if (signedIn() && del) del.insertAdjacentHTML("beforebegin", '<button type="button" data-prof-logout onclick="PROFILE_UI.logout()" class="w-full py-3 rounded-full bg-white border border-[#E2E8F0] text-[#334155] font-extrabold">Đăng xuất</button>');
    },
    open(which) { S.sheet = S.sheet === which ? null : which; rerender(); if (which === "name") setTimeout(() => document.querySelector("[data-prof-name-input]")?.focus(), 50); },
    close() { S.sheet = null; rerender(); },
    reloadStats() { S.stats = null; loadStats(true); rerender(); },
    reloadComp() { S.comp = null; loadComp(true); rerender(); },
    fill(key, screen) {
      if (key === "name") return PROFILE_UI.open("name");
      if (key === "avatar") return PROFILE_UI.open("avatar");
      if (screen === "M1-S09") return document.querySelector(key === "kitchen" ? "[data-prof-kitchen]" : "[data-prof-household]")?.scrollIntoView({ behavior: "smooth", block: "center" });
      goScreen(screen);
    },
    partySet(n) { return PROFILE_UI.patch({ party_size: Math.max(1, Math.min(20, n)) }, "Đã lưu: " + n + " người ăn."); },
    addMember() { S.member = { _new: true, id: newId(), name: "", age_group: "adult", allergies: [], eats_with: true, allergy_consent: false }; S.sheet = "member"; rerender(); setTimeout(() => document.querySelector("[data-hh-name]")?.focus(), 50); },
    editMember(id) { const m = (prof().household || []).find((x) => x.id === id); if (!m) return; S.member = structuredClone(m); S.sheet = "member"; rerender(); },
    keepName() { const v = document.querySelector("[data-hh-name]")?.value; if (S.member && typeof v === "string") S.member.name = v; },
    mset(k, v) { PROFILE_UI.keepName(); if (S.member) S.member[k] = v; rerender(); },
    mallergy(t) { PROFILE_UI.keepName(); const a = new Set(S.member?.allergies || []); a.has(t) ? a.delete(t) : a.add(t); S.member.allergies = [...a]; rerender(); },
    async saveMember() {
      PROFILE_UI.keepName();
      const m = S.member; if (!m) return;
      const name = (m.name || "").trim();
      if (!name) return note("Nhập tên gọi của thành viên.");
      if (/[<>]/.test(name)) return note("Tên không được chứa ký tự < hoặc >.");
      if (m.allergies.length && !m.allergy_consent) return note("Đánh dấu xác nhận đồng ý lưu thông tin dị ứng của người này.");
      const { _new, ...clean } = { ...m, name: name.slice(0, 40) };
      if (!clean.allergies.length) delete clean.allergy_consent;
      const list = (prof().household || []).filter((x) => x.id !== m.id);
      const next = _new ? [...list, clean] : (prof().household || []).map((x) => (x.id === m.id ? { ...x, ...clean } : x));
      const r = await PROFILE_UI.patch({ household: next }, (_new ? "Đã thêm " : "Đã lưu ") + name + (clean.allergies.length && clean.eats_with ? " — dị ứng được lọc cứng ngay." : "."));
      if (r) S.member = null;
    },
    async removeMember(id) {
      const m = (prof().household || []).find((x) => x.id === id);
      const r = await PROFILE_UI.patch({ household: (prof().household || []).filter((x) => x.id !== id) }, "Đã xóa " + (m?.name || "thành viên") + " và thông tin dị ứng của người này.");
      if (r) S.member = null;
    },
    toggleEats(id) {
      const next = (prof().household || []).map((x) => (x.id === id ? { ...x, eats_with: x.eats_with === false } : x));
      const m = next.find((x) => x.id === id);
      return PROFILE_UI.patch({ household: next }, m?.eats_with ? m.name + " ăn chung: dị ứng của người này được lọc cứng." : m.name + " không ăn chung: bỏ dị ứng của người này khỏi bộ lọc.");
    },
    dislikeAdd(v) {
      const input = document.querySelector("[data-dislike-input]");
      const term = String(v ?? input?.value ?? "").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
      if (!term) return note("Nhập tên nguyên liệu.");
      if (term.length > 40 || /[<>]/.test(term)) return note("Tên nguyên liệu tối đa 40 ký tự, không có < >.");
      const list = prof().disliked_ingredients || [];
      if (list.includes(term)) return note("Đã có “" + term + "” trong danh sách.");
      if (list.length >= 30) return note("Tối đa 30 nguyên liệu.");
      return PROFILE_UI.patch({ disliked_ingredients: [...list, term] }, "Đã thêm “" + term + "”.");
    },
    dislikeRemove(i) { const list = [...(prof().disliked_ingredients || [])]; const [x] = list.splice(i, 1); return PROFILE_UI.patch({ disliked_ingredients: list }, "Đã bỏ “" + x + "”."); },
    dislikeMode(m) { return PROFILE_UI.patch({ dislike_mode: m }, m === "hard" ? "Món có nguyên liệu không thích sẽ bị ẩn." : "Món có nguyên liệu không thích sẽ được xếp sau."); },
    unhideAll() { return PROFILE_UI.patch({ disliked_dish_ids: [] }, "Đã bỏ ẩn các món đã bấm không thích."); },
    kset(k, v) { return PROFILE_UI.patch({ [k]: v }, "Đã lưu Bếp của tôi — gợi ý tự nấu cập nhật ngay."); },
    // Giao diện: áp ngay trên máy; tài khoản đăng nhập lưu thêm vào hồ sơ để máy khác cùng giao diện.
    theme(v) {
      const T = window.TOV_THEME;
      if (!T || !T.VALUES.includes(v)) return;
      T.set(v);
      rerender();
      if (signedIn()) return PROFILE_UI.patch({ ui_theme: v }, "Đã lưu giao diện: " + T.LABELS[v] + ".");
      note("Đã đổi giao diện: " + T.LABELS[v] + " (lưu trên máy này).");
    },
    tool(t) { const cur = Array.isArray(prof().kitchen_tools) ? prof().kitchen_tools : []; return PROFILE_UI.kset("kitchen_tools", cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]); },
    savePlace(id) {
      const p = prof();
      if (!p.location_set) return note("Chọn vị trí trước.");
      const src = p.location_source === "gps" ? "gps" : "area";
      const list = (p.saved_places || []).filter((x) => x.id !== id);
      return PROFILE_UI.patch({ saved_places: [...list, { id, name: String(p.area_name || "Vị trí đã chọn").slice(0, 80), lat: p.lat, lng: p.lng, source: src }] }, "Đã lưu làm " + PLACE_LABEL[id].slice(2) + ".");
    },
    usePlace(id) {
      const sp = (prof().saved_places || []).find((x) => x.id === id);
      if (!sp) return;
      return PROFILE_UI.patch({ lat: sp.lat, lng: sp.lng, location_set: true, area_name: sp.name, location_source: sp.source === "gps" ? "gps" : "saved" }, "Đang tìm quán quanh " + PLACE_LABEL[id].slice(2) + ".");
    },
    removePlace(id) { return PROFILE_UI.patch({ saved_places: (prof().saved_places || []).filter((x) => x.id !== id) }, "Đã xóa địa chỉ đã lưu."); },
    gps(on) { return PROFILE_UI.patch({ gps_consent: on === true }, on ? "Đã đồng ý dùng vị trí GPS." : "Đã rút lại đồng ý GPS — tọa độ GPS đã lưu đã được xóa."); },
    // P2.locate() asks here first when GPS consent was never given (no pre-ticked consent).
    askGps(proceed) {
      document.querySelector("[data-gps-ask]")?.remove();
      const box = document.createElement("div");
      box.setAttribute("data-gps-ask", "");
      box.setAttribute("role", "alertdialog");
      document.getElementById("p2-action-status")?.remove();
      box.className = "fixed inset-x-3 top-20 z-[80] max-w-md mx-auto p-4 rounded-3xl bg-white border border-[#FDE68A] shadow-xl space-y-2.5 text-xs";
      box.innerHTML = `<b>Cho phép dùng vị trí GPS?</b><p class="text-[11px] text-[#334155]">Vị trí chính xác là <b>dữ liệu cá nhân nhạy cảm</b>. Chỉ dùng để tìm quán gần bạn, lưu trong hồ sơ của bạn, không chia sẻ cho quán. Rút lại bất cứ lúc nào ở Cài đặt.</p><div class="grid grid-cols-2 gap-2"><button type="button" data-gps-no class="py-2.5 rounded-full bg-white border border-[#E2E8F0] font-bold">Không, chọn khu vực</button><button type="button" data-gps-yes class="py-2.5 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Đồng ý & định vị</button></div>`;
      document.body.append(box);
      box.querySelector("[data-gps-no]").onclick = () => box.remove();
      box.querySelector("[data-gps-yes]").onclick = async () => { box.remove(); const r = await PROFILE_UI.patch({ gps_consent: true }); if (r && typeof proceed === "function") proceed(); };
    },
    toggleLog() { S.showLog = !S.showLog; rerender(); },
    kcalEdit() { S.kcalEdit = !S.kcalEdit; rerender(); },
    async kcal(n) {
      const r = await PROFILE_UI.patch({ kcal_goal: n }, n ? "Đã đặt mục tiêu " + n.toLocaleString("vi-VN") + " kcal/ngày — chỉ là ưu tiên mềm khi gợi ý." : "Đã bỏ mục tiêu năng lượng.");
      if (r) { S.kcalEdit = false; S.stats = null; loadStats(true); }
    },
    kcalCustom() {
      const v = Number(document.querySelector("[data-kcal-input]")?.value);
      if (!Number.isInteger(v) || v < 1000 || v > 4000) return note("Nhập số nguyên từ 1000 đến 4000 kcal.");
      return PROFILE_UI.kcal(v);
    },
    reloadSessions() { S.sessions = null; loadSessions(true); rerender(); },
    async removeSession(id) {
      try {
        const d = await req("/me/sessions/" + encodeURIComponent(id), "DELETE");
        S.sessions = d; rerender();
        note("Đã đăng xuất thiết bị đó.");
      } catch (e) { note(e.status === 404 ? "Phiên này đã kết thúc." : "Chưa đăng xuất được. Thử lại sau."); PROFILE_UI.reloadSessions(); }
    },
    async cancelDeletion() {
      try {
        await req("/me/deletion", "DELETE");
        if (S.me) S.me.deletion_pending = null;
        rerender();
        note("Đã hủy yêu cầu xóa. Tài khoản được giữ nguyên.");
      } catch (e) { note(e.status === 404 ? "Không còn yêu cầu xóa nào." : "Chưa hủy được. Thử lại sau."); S.me = null; loadMe(); }
    },
    // Called by TOV_AUTH after a sign-in whose account has a pending deletion.
    deletionNotice(d) { if (!d) return; S.me = null; note("Tài khoản đang chờ xóa (còn " + d.days_left + " ngày). Vào Hồ sơ để hủy yêu cầu."); },
    async revokeOthers() {
      try {
        const d = await req("/me/sessions/revoke-others", "POST", {});
        window.TOV_AUTH?.adopt?.(d);
        S.sheet = null;
        window.P2?.profileSaved?.(d.profile);
        rerender();
        note("Đã đăng xuất mọi thiết bị khác. Thiết bị này vẫn đăng nhập.");
      } catch (e) { note("Chưa thực hiện được. Thử lại sau."); }
    },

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
      return PROFILE_UI.requestDeletion(v);
    },
    // profile3: POST /me/deletion — tài khoản: hẹn xóa sau 14 ngày (đăng xuất mọi nơi); khách: xóa ngay.
    // P2.deleteAccount (DELETE /me, xóa ngay) stays for old callers.
    async requestDeletion(typed) {
      try {
        const d = await req("/me/deletion", "POST", { confirm: typed });
        window.TOV_AUTH?.logout();
        Object.assign(S, { stats: null, avatar: null, me: null, sessions: null, sheet: null });
        try { window.P2.state.cache = {}; } catch (_) {}
        window.M9Forms?.syncRole?.();
        window.APP_NAV?.syncRole?.(true);
        goScreen("M1-S01");
        note(d.scheduled ? "Đã hẹn xóa tài khoản lúc " + when(d.pending?.due_at) + ". Mọi thiết bị đã đăng xuất — đăng nhập lại trước hạn để hủy." : "Đã xóa dữ liệu khách.");
        const box = document.getElementById("p2-action-status"); if (box && d.scheduled) box.dataset.sticky = "1";
      } catch (e) { note(e.status === 409 ? e.message : "Chưa gửi được yêu cầu xóa. Thử lại sau."); rerender(); }
    },
  });
})();
