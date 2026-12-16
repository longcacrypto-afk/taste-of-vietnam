/* <web-shell> APP_NAV_PLAN Phần 3: the web app on wide screens + real URLs.
 *
 * 1. Real URLs + browser Back (every width, product routes only): each goScreen() pushes
 *    a path (ROUTES below, e.g. /app/mam, /app/quan, /app/mon/DISH-D001); popstate and a
 *    direct visit open the same screen. The server answers index.html for /app/*
 *    (ui-design/servePages.js).
 * 2. Wide screens (>=1024px, body.web-app-mode set in app_shell.html initPwaMobileMode):
 *    a left sidebar (#web-shell-nav) — Trang chủ, Khám phá, Măm, Quán gần, Đã lưu, Tiện ích
 *    (the Home "Tiện ích" list from app_nav.js), Profile, + Quản lý quán / Quản trị by the
 *    role GET /auth/me returns (APP_NAV.profileEntries). The content column shows the same
 *    existing screens; no new screens. Phones (<1024px) keep the phone layout and bottom bar.
 * The old 18-tab Live App grid is only on /studio now.
 * WEB_SHELL.pathFor / WEB_SHELL.parse / WEB_SHELL.NAV are read by tests/web-shell.test.js. */
(function () {
  const MOD_SLUG = {
    M1: "tai-khoan", M2: "kham-pha", M3: "goi-y", M4: "quan", M5: "dat-mon", M6: "quan-ly-quan",
    M7: "quang-cao", M8: "thong-bao", M9: "quan-tri", M10: "phan-tich", M11: "thuc-don-tuan",
    M12: "nhom", M13: "dat-ban", M14: "van-hoa", M15: "food-trail", M16: "dich-menu",
    M17: "du-lich", M18: "tu-lanh", M19: "dinh-duong", M20: "bep-cong-dong", W: "web",
  };
  // Named paths (checked first, both ways).
  const NAMED = {
    "M3-S01": "/app", "M2-S01": "/app/kham-pha", "M2-S02": "/app/tim-kiem", "M2-S03": "/app/vung-mien",
    "M2-S08": "/app/da-luu", "M3-S03": "/app/quay-mon", "M3-S04": "/app/mam", "M3-S05": "/app/mam/ket-qua",
    "M3-S07": "/app/lich-su-goi-y", "M4-S01": "/app/quan", "M4-S02": "/app/ban-do",
    "M1-S01": "/app/dang-nhap", "M1-S09": "/app/profile", "M1-S10": "/app/cai-dat", "M8-S01": "/app/thong-bao",
  };
  // Screens about one dish / one place carry its id in the path.
  const DISH = { "M2-S04": "", "M2-S05": "dinh-duong", "M2-S06": "nguyen-lieu", "M2-S07": "nau", "M3-S02": "goi-y", "M3-S06": "gop-y" };
  const PLACE = { "M4-S03": "", "M4-S04": "thuc-don", "M4-S05": "mon-hom-nay", "M4-S06": "bao-sai" };
  const NAMED_BY_PATH = Object.fromEntries(Object.entries(NAMED).map(([k, v]) => [v, k]));
  const SLUG_MOD = Object.fromEntries(Object.entries(MOD_SLUG).map(([k, v]) => [v, k]));
  const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

  function genericPath(id) {
    const m = /^(M\d{1,2}|W)-S(\d{2})$/.exec(id);
    if (!m || !MOD_SLUG[m[1]]) return null;
    const n = parseInt(m[2], 10);
    return "/app/" + MOD_SLUG[m[1]] + (n === 1 ? "" : "/" + n);
  }
  function pathFor(id, ctx = {}) {
    if (id in DISH && ctx.dish && ID_RE.test(ctx.dish))
      return "/app/mon/" + encodeURIComponent(ctx.dish) + (DISH[id] ? "/" + DISH[id] : "");
    if (id in PLACE && ctx.place && ID_RE.test(ctx.place))
      return "/app/quan/" + encodeURIComponent(ctx.place) + (PLACE[id] ? "/" + PLACE[id] : "");
    return NAMED[id] || genericPath(id) || "/app";
  }
  function parse(pathname) {
    let p = String(pathname || "/").replace(/\/+$/, "") || "/";
    if (p === "/") return { id: "M3-S01" };
    if (NAMED_BY_PATH[p]) return { id: NAMED_BY_PATH[p] };
    const parts = p.split("/").slice(2).map((x) => { try { return decodeURIComponent(x); } catch (_) { return ""; } });
    if (parts[0] === "mon" && ID_RE.test(parts[1] || "")) {
      const id = Object.keys(DISH).find((k) => DISH[k] === (parts[2] || ""));
      if (id && parts.length <= 3) return { id, dish: parts[1] };
    }
    const mod = SLUG_MOD[parts[0]];
    if (mod && parts.length <= 2 && (parts.length === 1 || /^\d{1,2}$/.test(parts[1]))) {
      const id = mod + "-S" + String(parts.length === 1 ? 1 : parseInt(parts[1], 10)).padStart(2, "0");
      return { id };
    }
    if (parts[0] === "quan" && ID_RE.test(parts[1] || "")) {
      const id = Object.keys(PLACE).find((k) => PLACE[k] === (parts[2] || ""));
      if (id && parts.length <= 3) return { id, place: parts[1] };
    }
    return { id: "M3-S01", unknown: true };
  }

  // Sidebar entries. "Quán gần" opens every place nearby (P2.allPlaces), like the Tiện ích row.
  const NAV = [
    { key: "home", id: "M3-S01", label: "Trang chủ", icon: "home", match: (id) => /^M3-/.test(id) && !/^M3-S0[345]/.test(id) && id !== "M3-S03" },
    { key: "explore", id: "M2-S01", label: "Khám phá", icon: "compass", match: (id) => /^M2-/.test(id) && id !== "M2-S08" },
    { key: "mam", id: "M3-S04", label: "Măm", icon: "chefHat", match: (id) => id === "M3-S04" || id === "M3-S05" },
    { key: "nearby", id: "M4-S01", label: "Quán gần", icon: "pin", match: (id) => /^M[45]-/.test(id) },
    { key: "saved", id: "M2-S08", label: "Đã lưu", icon: "bookmark", match: (id) => id === "M2-S08" },
    { key: "utilities", label: "Tiện ích", icon: "sparkles", group: true },
    { key: "profile", id: "M1-S09", label: "Hồ sơ", icon: "user", match: (id) => /^M1-|^M8-/.test(id) },
  ];
  const UTIL_IDS = () => (window.APP_NAV?.UTILITIES || []).filter((u) => u.id !== "M4-S01");
  const ROLE_GROUP = { merchant: { label: "Quản lý quán", icon: "store" }, admin: { label: "Quản trị", icon: "shield" } };

  // Phần 4 — wide layouts (>=1024px only; body[data-web-layout], CSS in app_shell.html):
  //   grid    Trang chủ / Khám phá / Tìm kiếm / Vùng miền / Đã lưu: dish grids in several columns
  //   split   Quán gần M4-S01 / Bản đồ M4-S02: place list beside the map (the other screen's
  //           own map / list, rendered by its own render(); no new screen)
  //   chat    Măm M3-S04: a wide centred chat column
  //   profile Profile M1-S09: two columns
  //   week    Thực đơn tuần M11-S01: one mâm-cơm card per day in a 2-column grid (CSS only)
  //   default every other screen: a ~960px content column (desktop-design screens stay full width)
  function layoutFor(id) {
    if (/^(M3-S01|M2-S0[1238])$/.test(id)) return "grid";
    if (/^M4-S0[12]$/.test(id)) return "split";
    if (id === "M3-S04") return "chat";
    if (id === "M1-S09") return "profile";
    if (id === "M11-S01") return "week";
    return "default";
  }
  const api = (window.WEB_SHELL = { pathFor, parse, NAV, MOD_SLUG, NAMED, DISH, PLACE, layoutFor });
  if (typeof location === "undefined") return;
  const lp = location.pathname;
  if (!(lp === "/" || lp === "/app" || lp.startsWith("/app/"))) return;
  if (!document.body.classList.contains("pwa-mobile-mode")) return; // dev studio view (/?studio=1)
  const P2 = window.P2;
  const S = () => window.appState || {};
  const ctx = () => ({ dish: P2?.state?.dish || null, place: P2?.state?.place || null });
  const H = window.escHtml || ((s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]));
  const K = () => window.UI_KIT;

  // ---- routing ----
  let applying = false;
  const inner = goScreen;
  function currentPath() {
    const id = S().activeScreenId || "M3-S01";
    return pathFor(id, ctx());
  }
  function sync(replace) {
    if (applying) return;
    const id = S().activeScreenId || "M3-S01";
    const path = currentPath();
    const here = location.pathname.replace(/\/+$/, "") || "/";
    if (path === here || (id === "M3-S01" && here === "/")) return;
    const st = { tovScreen: id, ...ctx() };
    try { history[replace ? "replaceState" : "pushState"](st, "", path + location.search); } catch (_) {}
  }
  goScreen = function (id) {
    setLayout(id);
    const r = inner.apply(this, arguments);
    sync(false);
    renderNav();
    applyWide();
    return r;
  };
  function open(route) {
    applying = true;
    try {
      if (P2?.state) {
        if (route.dish) P2.state.dish = route.dish;
        if (route.place) P2.state.place = route.place;
        if (/^M4-S0[12]$/.test(route.id) && !route.dish) P2.state.placeScopeNext = null;
      }
      if (route.id === "M4-S01" && !route.dish && P2?.allPlaces && S().activeScreenId !== "M4-S01") P2.allPlaces();
      else goScreen(route.id);
    } finally { applying = false; }
    renderNav();
  }
  window.addEventListener("popstate", (e) => {
    const st = e.state;
    if (st && st.tovScreen) open({ id: st.tovScreen, dish: st.dish, place: st.place });
    else open(parse(location.pathname));
  });
  api.open = open;
  api.go = function (id) {
    if (id === "M4-S01" && P2?.allPlaces) { P2.allPlaces(); return; }
    goScreen(id);
  };

  // ---- wide layouts (Phần 4) ----
  function setLayout(id) {
    const ds = document.body.dataset;
    if (!ds) return;
    if (wide()) ds.webLayout = layoutFor(id || S().activeScreenId || "M3-S01");
    else delete ds.webLayout;
  }
  const screenRoot = () => document.querySelector("#stage-container .phone-frame > .overflow-y-auto > *");
  // Render another existing screen (its own render(), same data cache) and keep some parts.
  function borrow(otherId, pick) {
    const scr = window.ALL_SCREENS?.[otherId] || (typeof ALL_SCREENS !== "undefined" ? ALL_SCREENS[otherId] : null);
    if (!scr) return [];
    const t = document.createElement("template");
    try { t.innerHTML = scr.render(); } catch (_) { return []; }
    const root = t.content.firstElementChild;
    if (!root || root.querySelector('[role="status"],[role="alert"]')) return []; // still loading / failed
    return pick(root).filter(Boolean);
  }
  function columns(root, splitAt) {
    const kids = [...root.children];
    const head = kids[0]?.matches(".flex.items-center.justify-between") ? kids.shift() : null;
    const cut = splitAt ? Math.max(0, kids.indexOf(splitAt)) : kids.length;
    const wrap = document.createElement("div");
    wrap.dataset.webCols = "";
    const a = document.createElement("div"), b = document.createElement("div");
    a.className = b.className = "space-y-3.5 min-w-0";
    a.dataset.webCol = "main"; b.dataset.webCol = "side";
    kids.slice(0, cut).forEach((n) => a.append(n));
    kids.slice(cut).forEach((n) => b.append(n));
    wrap.append(a, b);
    root.append(wrap);
    if (head) root.prepend(head);
    return [a, b];
  }
  function applyWide() {
    const id = S().activeScreenId || "M3-S01";
    setLayout(id);
    if (!wide()) return;
    const root = screenRoot();
    const kind = layoutFor(id);
    if (!root || root.dataset.webWide || kind === "default" || kind === "chat" || kind === "week") return;
    root.dataset.webWide = kind;
    if (kind === "grid") {
      root.querySelectorAll(".grid.grid-cols-2").forEach((g) => {
        if (g.querySelector("img")) g.dataset.webGrid = "";
      });
      // Home: the 3 "Gợi ý Hôm nay" cards (2 photo cards + the horizontal third) in one row.
      const h = [...root.querySelectorAll("h4")].find((x) => /Gợi ý Hôm nay/.test(x.textContent));
      const sec = h?.closest(".space-y-2\\.5");
      if (id === "M3-S01" && sec && sec.querySelector(".grid.grid-cols-2")) sec.dataset.webHomeSug = "";
      return;
    }
    if (kind === "profile") {
      const settings = root.querySelector('[onclick*="M1-S10"]');
      if (!settings || settings.parentElement !== root) return;
      // Profile: identity + taste on the left; stats, shortcuts, settings on the right (profile_ui.js).
      const side = root.querySelector(":scope > [data-profile-side]");
      columns(root, side || settings);
      return;
    }
    if (kind === "split") {
      const kids = [...root.children];
      const list = kids.find((n) => n.matches(".space-y-3") && n.querySelector("button"));
      const [mainCol, side] = columns(root); // own content in the main column
      side.dataset.webAside = id === "M4-S01" ? "map" : "list";
      // M4-S01 → the map of M4-S02 beside the list; M4-S02 → the place list of M4-S01 beside the map.
      const parts = id === "M4-S01"
        ? borrow("M4-S02", (r) => [...r.children].slice(1))
        : borrow("M4-S01", (r) => [r.querySelector(":scope > p"), r.querySelector(":scope > .space-y-3")]);
      if (!parts.length || (id === "M4-S01" && !list)) {
        // Nothing to show beside it yet: keep the one column.
        root.querySelector("[data-web-cols]")?.replaceWith(...mainCol.children);
        delete root.dataset.webWide;
        return;
      }
      parts.forEach((n) => side.append(n));
      if (typeof window.hydrateImages === "function") { try { window.hydrateImages(); } catch (_) {} }
      try { P2?.polish?.(side); } catch (_) {}
    }
  }
  api.applyWide = applyWide;
  if (typeof MutationObserver !== "undefined") {
    const stage = document.getElementById?.("stage-container");
    let queued = false;
    if (stage) new MutationObserver(() => {
      if (queued) return;
      queued = true;
      Promise.resolve().then(() => { queued = false; applyWide(); });
    }).observe(stage, { childList: true });
  }

  // ---- sidebar ----
  let nav = null, utilOpen = null;
  function wide() { return document.body.classList.contains("web-app-mode"); }
  function item(id, label, icon, active, extra = "") {
    return `<button type="button" onclick="WEB_SHELL.go('${id}')" data-web-nav="${id}" ${active ? 'aria-current="page"' : ""}
      class="tov-tap tov-top-nav-item inline-flex items-center gap-1.5 px-1 py-2 text-[13.5px] whitespace-nowrap border-b-2 transition-colors ${active ? "border-[#C85225] text-[var(--text-main)] font-semibold" : "border-transparent text-[var(--text-secondary)] font-medium hover:text-[var(--text-main)]"} ${extra}">
      <span>${H(label)}</span></button>`;
  }
  function dropItem(id, label, icon, active) {
    return `<button type="button" onclick="WEB_SHELL.go('${id}');WEB_SHELL.toggleUtilities(false)" data-web-nav="${id}" ${active ? 'aria-current="page"' : ""}
      class="tov-tap w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[12.5px] text-left transition-colors ${active ? "bg-[var(--tov-primary-soft)] text-[var(--tov-primary)] font-bold" : "text-[var(--text-secondary)] font-medium hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"}">
      <span class="${active ? "text-[var(--tov-primary)]" : "text-[var(--text-muted)]"}">${K() ? K().icon(icon, "w-4 h-4") : ""}</span><span class="truncate">${H(label)}</span></button>`;
  }
  function renderNav() {
    if (!nav || !wide()) return;
    const id = S().activeScreenId || "M3-S01";
    const utils = UTIL_IDS();
    const utilActive = utils.some((u) => u.id.split("-")[0] === id.split("-")[0] && (u.id === id || !/^M[1-5]-/.test(id)));
    if (utilOpen === null) utilOpen = false;
    const role = window.APP_NAV?.role;
    const entries = role === undefined ? [] : (window.APP_NAV?.profileEntries?.(role) || []);
    const groups = {};
    entries.forEach((e) => (groups[e.group] = groups[e.group] || []).push(e));
    const clean = (s) => String(s).replace(/\s*→\s*$/, "").replace(/^[^\p{L}\p{N}]+/u, "");
    const isDark = typeof document !== "undefined" && document.documentElement?.classList?.contains("dark");
    const mainLinks = NAV.filter((n) => !n.group && n.id !== "M1-S09");
    const profileNav = NAV.find((n) => n.id === "M1-S09");
    const utilGroup = NAV.find((n) => n.group);
    let roleHtml = "";
    for (const g of ["merchant", "admin"]) {
      if (!groups[g]) continue;
      roleHtml += `<div class="pt-2.5 pb-1 px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]" data-web-nav-role="${g}">${H(ROLE_GROUP[g].label)}</div>`;
      const mod = id.split("-")[0];
      const lit = groups[g].find((e) => e.id === id) || groups[g].find((e) => e.id.split("-")[0] === mod);
      roleHtml += `<div class="grid grid-cols-1 gap-0.5">${groups[g].map((e) => dropItem(e.id, clean(e.label), ROLE_GROUP[g].icon, e === lit)).join("")}</div>`;
    }
    const utilDrop = utilOpen
      ? `<div class="absolute right-0 top-full mt-2 w-[380px] p-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] shadow-xl z-50" data-web-nav-list="utilities">
          <div class="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--text-muted)]">Tiện ích ứng dụng</div>
          <div class="grid grid-cols-2 gap-1">${utils.map((u) => dropItem(u.id, u.label, u.icon, u.id.split("-")[0] === id.split("-")[0] && (u.id === id || !/^M[1-5]-/.test(id)))).join("")}</div>
          ${roleHtml}
        </div>`
      : (roleHtml ? `<div class="hidden">${roleHtml}</div>` : "");
    let html = `<div class="w-full max-w-[1220px] mx-auto h-full px-6 flex items-center justify-between gap-4">
      <button type="button" onclick="WEB_SHELL.go('M3-S01')" class="tov-tap flex items-center gap-2.5 shrink-0">
        <span class="w-2.5 h-2.5 rounded-full bg-[#C85225] shrink-0"></span>
        <span class="tov-editorial-title font-medium text-[20px] tracking-tight text-[var(--text-main)]">Taste of Vietnam</span>
      </button>
      <div class="flex items-center gap-6 h-full">
        ${mainLinks.map((n) => item(n.id, n.label, n.icon, n.match(id))).join("")}
        ${utilGroup ? `<div class="relative flex items-center h-full">
          <button type="button" data-web-nav-group="utilities" aria-expanded="${utilOpen ? "true" : "false"}" onclick="WEB_SHELL.toggleUtilities()"
            class="tov-tap inline-flex items-center gap-1 px-1 py-2 text-[13.5px] whitespace-nowrap border-b-2 transition-colors ${utilActive || utilOpen ? "border-[#C85225] text-[var(--text-main)] font-semibold" : "border-transparent text-[var(--text-secondary)] font-medium hover:text-[var(--text-main)]"}">
            <span>${H(utilGroup.label)}</span><span class="text-[11px] opacity-70">${utilOpen ? "▴" : "▾"}</span>
          </button>
          ${utilDrop}
        </div>` : ""}
      </div>
      <div class="flex items-center gap-2.5 shrink-0">
        <button type="button" onclick="typeof toggleTheme==='function'&&toggleTheme()" aria-label="Đổi giao diện sáng tối"
          class="tov-tap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11.5px] font-medium text-[var(--text-secondary)] hover:border-[#C85225] transition-colors">
          ${K() ? K().icon(isDark ? "sun" : "moon", "w-3.5 h-3.5") : ""}<span data-tov-theme-label>${isDark ? "Sáng" : "Tối"}</span>
        </button>
        ${groups.account ? `<button type="button" onclick="WEB_SHELL.go('M1-S01')" data-web-nav="M1-S01" ${id === "M1-S01" ? 'aria-current="page"' : ""} class="tov-tap px-3.5 py-1.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11.5px] font-semibold text-[var(--text-main)] hover:border-[#C85225] transition-colors">Đăng nhập</button>` : ""}
        ${profileNav ? `<button type="button" onclick="WEB_SHELL.go('M1-S09')" data-web-nav="M1-S09" ${profileNav.match(id) ? 'aria-current="page"' : ""} aria-label="Hồ sơ" title="Hồ sơ"
          class="tov-tap inline-flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-[var(--bg-card)] border ${profileNav.match(id) ? "border-[#C85225]" : "border-[var(--border-subtle)]"} text-[12px] font-medium text-[var(--text-main)] hover:border-[#C85225] transition-colors">
          ${K() ? K().mascotSVG("mam", "w-7 h-7") : ""}<span class="sr-only sm:not-sr-only">Hồ sơ</span>
        </button>` : ""}
      </div>
    </div>`;
    nav.innerHTML = html;
    if (typeof window.hydrateImages === "function") { try { window.hydrateImages(); } catch (_) {} }
  }
  api.toggleUtilities = function (force) { utilOpen = typeof force === "boolean" ? force : !utilOpen; renderNav(); };
  api.renderNav = renderNav;

  function ensureNav() {
    if (nav) return;
    nav = document.createElement("nav");
    nav.id = "web-shell-nav";
    nav.setAttribute("aria-label", "Điều hướng chính");
    document.body.prepend(nav);
  }
  // Crossing 1024px switches between the web-app shell and the phone layout.
  let lastWide = wide();
  window.addEventListener("resize", () => {
    const w = window.innerWidth >= 1024;
    if (w === lastWide) return;
    lastWide = w;
    document.body.classList.toggle("web-app-mode", w);
    setLayout();
    if (w) { ensureNav(); renderNav(); }
    if (typeof renderStage === "function") renderStage();
  });

  ensureNav();
  setLayout();
  // Direct visit / reload on a real URL: open that screen.
  const first = parse(location.pathname);
  if (first.id !== (S().activeScreenId || "M3-S01") || first.dish || first.place) open(first);
  if (first.unknown) try { history.replaceState({ tovScreen: "M3-S01" }, "", "/app" + location.search); } catch (_) {}
  else try { history.replaceState({ tovScreen: S().activeScreenId, ...ctx() }, "", location.pathname + location.search); } catch (_) {}
  renderNav();
  applyWide();
  // Role rows (Quản lý quán / Quản trị) follow GET /auth/me, re-read after sign-in/out.
  const roleSync = () => window.APP_NAV?.syncRole?.().then(renderNav, renderNav);
  roleSync();
  const oldSync = window.M9Forms?.syncRole;
  if (oldSync && !oldSync.__webShell) {
    window.M9Forms.syncRole = function () { const r = oldSync.apply(this, arguments); setTimeout(roleSync, 0); return r; };
    window.M9Forms.syncRole.__webShell = true;
    if (oldSync.__appNav) window.M9Forms.syncRole.__appNav = true;
  }
})();
