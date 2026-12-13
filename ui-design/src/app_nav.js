/* <app-nav> Phone entry points (APP_NAV_PLAN Phần 1). No new screens: every entry opens an
 * existing screen with goScreen().
 *   M3-S01 (Home)    "Tiện ích" icon row → M3-S03, M4-S01, M11–M16, M18–M20, W-S01.
 *   Sub-screens with no other way in (SUBLINKS): one link on the screen that leads to them.
 *   M1-S09 (Profile) role rows, copies of the screen's own settings button:
 *                    "Quản lý quán" (merchant roles) → M6-S02, M6-S01, M7-S01; a plain account (user) → M6-S01 (nhận quán)
 *                    "Quản trị" (admin roles) → M9-S01; super_admin also M10-S01, M17-S01
 *                    "Đăng nhập" for a guest session → M1-S01
 * Role comes from GET /api/v1/auth/me (the server's answer, not a client guess).
 * The original elements of both screens stay untouched; rows are appended after them.
 * APP_NAV.UTILITIES / APP_NAV.profileEntries(role) are also read by tests/app-nav-reachability.test.js. */
(function () {
  const UTILITIES = [
    { id: "M3-S03", label: "Quay món", icon: "wheel", tone: "amber" },
    { id: "M4-S01", label: "Quán gần", icon: "pin", tone: "emerald" },
    { id: "M11-S01", label: "Thực đơn tuần", icon: "calendar", tone: "sky" },
    { id: "M12-S01", label: "Bình chọn nhóm", icon: "users", tone: "violet" },
    { id: "M13-S01", label: "Đặt bàn", icon: "cloche", tone: "rose" },
    { id: "M14-S01", label: "Văn hóa món", icon: "lantern", tone: "orange" },
    { id: "M15-S01", label: "Food trail", icon: "route", tone: "amber" },
    { id: "M16-S01", label: "Dịch menu", icon: "translate", tone: "sky" },
    { id: "M18-S01", label: "Tủ lạnh", icon: "fridge", tone: "emerald" },
    { id: "M19-S01", label: "Dinh dưỡng", icon: "nutrition", tone: "rose" },
    { id: "M20-S01", label: "Bếp cộng đồng", icon: "pot", tone: "orange" },
    { id: "W-S01", label: "Bản web", icon: "monitor", tone: "slate" },
  ];
  const MERCHANT_ROLES = ["merchant", "merchant_owner", "merchant_staff"];
  const ADMIN_ROLES = ["admin", "content_moderator", "ops_admin", "super_admin"];
  const TOP_ADMIN = ["admin", "super_admin"]; // /analytics/* and /enterprise/* answer super_admin only
  function profileEntries(role) {
    const out = [];
    if (!role || role === "guest" || role === "user_guest")
      out.push({ group: "account", id: "M1-S01", label: "🔐 Đăng nhập tài khoản →" });
    // A plain signed-in account can claim its place (M6-S01: evidence → admin review → Chủ quán).
    if (role === "user") out.push({ group: "merchant", id: "M6-S01", label: "🔑 Nhận quán của tôi (chủ quán) →" });
    if (MERCHANT_ROLES.includes(role)) {
      out.push({ group: "merchant", id: "M6-S02", label: "🏪 Tổng quan quán của tôi →" });
      out.push({ group: "merchant", id: "M6-S01", label: "🔑 Nhận quán / xác minh chủ quán →" });
      out.push({ group: "merchant", id: "M7-S01", label: "📣 Quảng bá & chiến dịch →" });
    }
    if (ADMIN_ROLES.includes(role)) {
      out.push({ group: "admin", id: "M9-S01", label: "🛡️ Quản trị nội dung →" });
      if (TOP_ADMIN.includes(role)) {
        out.push({ group: "admin", id: "M10-S01", label: "📊 Phân tích sản phẩm →" });
        out.push({ group: "admin", id: "M17-S01", label: "🗺️ Du lịch & thương hiệu →" });
      }
    }
    return out;
  }
  // Sub-screens with no way in on the phone: one link at the end of the module's own screen.
  const SUBLINKS = {
    "M2-S01": { id: "M2-S03", label: "Món theo vùng miền →", icon: "map", after: ".grid.grid-cols-5" },
    "M2-S04": { id: "M3-S02", label: "Vì sao Măm gợi ý món này? →", icon: "bulb" },
    "M3-S02": { id: "M3-S06", label: "Góp ý cho gợi ý này →", icon: "thumbsUp" },
    "M12-S02": { id: "M12-S03", label: "Đánh giá quán đã ăn →", icon: "camera" },
    "M19-S01": { id: "M19-S02", label: "Xem phân bổ đạm / tinh bột / béo →", icon: "salad" },
  };
  const GROUP_TITLE = { account: "Tài khoản", merchant: "Quản lý quán", admin: "Quản trị" };

  const api = (window.APP_NAV = { UTILITIES, SUBLINKS, MERCHANT_ROLES, ADMIN_ROLES, profileEntries, role: undefined });
  if (typeof location === "undefined" || !(location.pathname === "/" || location.pathname === "/app" || location.pathname.startsWith("/app/"))) return;

  const H = window.escHtml || ((s) => String(s ?? ""));
  let checking = null, checkedFor = null;
  const phone = () => document.body.classList.contains("pwa-mobile-mode");
  const authKey = () => {
    try { return (localStorage.getItem("tov_token") || "").slice(-16) + ":" + (window.TOV_AUTH?.role?.() || ""); } catch (_) { return ""; }
  };
  function syncRole(force) {
    const key = authKey();
    if (!force && checkedFor === key && api.role !== undefined) return Promise.resolve(api.role);
    if (checking) return checking;
    checking = fetch("/api/v1/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { api.role = d ? (d.guest ? "guest" : d.role || "guest") : "guest"; })
      .catch(() => { api.role = "guest"; })
      .finally(() => {
        checking = null; checkedFor = authKey();
        mount(document.querySelector("#stage-container"), window.appState?.activeScreenId);
      });
    return checking;
  }
  api.syncRole = syncRole;
  // Sign-in / sign-out already call M9Forms.syncRole(); re-read the role at the same moments.
  const m9 = window.M9Forms;
  if (m9 && typeof m9.syncRole === "function" && !m9.syncRole.__appNav) {
    const orig = m9.syncRole.bind(m9);
    m9.syncRole = function () { syncRole(true); return orig(); };
    m9.syncRole.__appNav = true;
  }

  function homeRow(root) {
    if (root.querySelector("[data-app-nav=home]")) return;
    const anchor = [...root.querySelectorAll("h4")].find((h) => /Gợi ý Hôm nay/.test(h.textContent));
    const section = anchor?.closest(".space-y-2\\.5");
    const K = window.UI_KIT;
    if (!section || !K) return;
    const box = document.createElement("div");
    box.className = "space-y-2.5";
    box.dataset.appNav = "home";
    box.innerHTML = `<div class="flex items-center justify-between"><h4 class="font-extrabold text-sm text-[#0F172A]">Tiện ích</h4><span data-app-nav-hint class="text-[10px] font-semibold text-[#64748B]">Vuốt để xem thêm ›</span></div>
      <div data-app-nav-grid class="flex gap-1 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1 text-center snap-x">${UTILITIES.map((u) => `
        <button type="button" onclick="goScreen('${u.id}')" data-app-nav-item="${u.id}" style="width:76px" class="shrink-0 snap-start flex flex-col items-center gap-1 group">
          <div class="w-11 h-11 tov-tile flex items-center justify-center group-hover:scale-105 transition" data-tone="${u.tone}">${K.icon(u.icon, "w-5 h-5")}</div>
          <span class="text-[10px] font-semibold text-[#334155] leading-tight">${H(u.label)}</span>
        </button>`).join("")}
      </div>`;
    section.after(box);
  }

  function profileRows(root) {
    if (api.role === undefined) return;
    root.querySelectorAll("[data-app-nav=profile]").forEach((n) => n.remove());
    const settings = root.querySelector('[onclick*="M1-S10"]');
    if (!settings) return;
    const entries = profileEntries(api.role);
    if (!entries.length) return;
    const box = document.createElement("div");
    box.dataset.appNav = "profile";
    box.className = "space-y-2";
    let group = null;
    for (const e of entries) {
      if (e.group !== group) {
        group = e.group;
        const t = document.createElement("div");
        t.className = "pt-1 px-1 text-[10px] font-extrabold uppercase tracking-wide text-[#64748B]";
        t.textContent = GROUP_TITLE[group];
        box.append(t);
      }
      const b = settings.cloneNode(false);
      b.removeAttribute("data-m9-entry");
      b.type = "button";
      b.setAttribute("onclick", `goScreen('${e.id}')`);
      b.dataset.appNavItem = e.id;
      b.textContent = e.label;
      box.append(b);
    }
    settings.after(box);
  }

  function subLink(root, id) {
    const l = SUBLINKS[id];
    if (!l || root.querySelector("[data-app-nav=sub]")) return;
    const body = root.querySelector(".phone-frame .overflow-y-auto > *") || root.querySelector(".phone-frame > div:nth-child(2) > *");
    if (!body) return;
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.appNav = "sub";
    b.setAttribute("onclick", `goScreen('${l.id}')`);
    b.className = "w-full py-3 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] font-extrabold text-xs text-[#0F172A] inline-flex items-center justify-center gap-1.5";
    // Icon SVG cùng họ (ui_kit.js) thay emoji đầu nhãn; chữ vẫn là l.label.
    const K = window.UI_KIT;
    b.innerHTML = (l.icon && K ? K.icon(l.icon, "w-4 h-4 text-[#D97706]") : "") + `<span>${H(l.label)}</span>`;
    const spot = l.after && body.querySelector(l.after);
    if (spot) { spot.after(b); return; }
    const wrap = document.createElement("div");
    wrap.className = "px-4 pb-4";
    wrap.append(b);
    body.after(wrap);
  }

  function mount(scope, id) {
    if (!scope || !phone()) return;
    if (SUBLINKS[id]) subLink(scope, id);
    if (id === "M3-S01") homeRow(scope);
    if (id === "M1-S09") {
      if (api.role === undefined || checkedFor !== authKey()) syncRole();
      profileRows(scope);
    }
  }
  api.mount = mount;
  // product_runtime.js painted once before this file loaded.
  mount(document.querySelector("#stage-container"), window.appState?.activeScreenId);
})();
