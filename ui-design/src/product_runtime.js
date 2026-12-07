/* P2 wiring for the repo's existing designs. No replacement product shell.
 * /studio retains the unmodified design-tool behavior. On product routes, bind
 * those same screen templates/components to API data and real user actions.
 */
(function () {
  if (!(location.pathname === "/" || location.pathname === "/app" || location.pathname.startsWith("/app/"))) return;
  document.body.classList.add("product-mode");
  document.title = "Hôm nay ăn gì · Taste of Vietnam";
  const H = window.escHtml,
    J = window.escJs,
    K = window.UI_KIT;
  const $ = (s, r = document) => r.querySelector(s),
    $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const money = (n) => Number(n || 0).toLocaleString("vi-VN") + "đ";
  // Cleanup 03/12: user-facing names of each module. Studio module labels ("M7 · Quảng bá & Chiến
  // dịch", "M6 · Merchant Portal…") carry codes and English, so product screens never read them;
  // the generic loading/error card and consumer_mode.js (bare "M9" in copy) use these instead.
  const MODULE_NAMES = (window.TOV_MODULE_NAMES = Object.freeze({
    W: "Hôm nay ăn gì", M1: "Hồ sơ khẩu vị", M2: "Khám phá món ngon", M3: "Gợi ý bữa ăn", M4: "Quán quanh bạn",
    M5: "Thưởng thức", M6: "Cổng Quán", M7: "Quảng bá & chiến dịch", M8: "Thông báo & nhắc bữa",
    M9: "Quản trị nội dung", M10: "Phân tích", M11: "Thực đơn & đi chợ", M12: "Ăn cùng nhóm & huy hiệu",
    M13: "Đặt bàn & voucher", M14: "Câu chuyện món", M15: "Hành trình ẩm thực", M16: "Dịch thực đơn",
    M17: "Du lịch & thương hiệu", M18: "Tủ lạnh", M19: "Dinh dưỡng", M20: "Bếp cộng đồng",
  }));
  // Title for a screen whose own header could not be reused: never a screen/module code.
  const screenLabel = (id) => MODULE_NAMES[String(id || "").split("-")[0]] || "Hôm nay ăn gì";
  // <m2-real-data> Pure helpers: screen text comes from API data, never invented.
  // Owner rule (26/11): original elements stay in place. A feature that is not live
  // shows a "chưa mở / sắp có" state; flip its flag (or return data from its hook)
  // to switch it on. Flags only enable code paths that already exist below.
  const FEATURES = (window.TOV_FEATURES = {
    placeFilters: true, // M4-S01 chips "Dưới 50k / Máy lạnh / Giao hàng" → GET /places?max_price&has_ac&delivery
    mealReminders: true, // M1-S10 "Lịch nhắc bữa ăn" ← GET /me/meal-schedule (M8-S04, live)
    adsModeration: true, // M9-S07 "Kiểm duyệt Ads M7" ← GET /admin/ads + POST /admin/ads/:id/moderate (M7 live)
    adminMetrics: true, // M9 p95/NLU/safety figures ← /analytics/overview + /analytics/ai-performance (M10 live, super_admin)
    phoneLogin: false, // M1-S01 phone/OTP card + desktop login phone fields (SMS not set up)
    zaloLogin: false, // M1-S01 "Zalo" button (no Zalo login)
    appleLogin: false, // M1-S01 "Apple" button (no Apple login)
    searchFilters: true, // M2-S02 chips "Dưới 55k / Món nước / Ẩn Hải sản" → GET /dishes?budget_max&soup&exclude_seafood
    collections: true, // M2-S08 per-card collection chip "N món" (GET /me/collections dish_count)
    liveMap: true, // M4-S02 / M5-S03: real Leaflet map in the original frame (m7)
    // M5-S02: partners the server redirect allowlist accepts (src/services/redirectService.js).
    orderPartners: ["grabfood", "shopeefood"],
    // <m5-frozen> Owner decision 26/11 "Mở lại, xem được thiết kế": the 54 out-of-scope
    // screens show their original design as an inert "sắp có" preview. One switch for all
    // (false = the old "chưa mở" block everywhere) plus one per module:
    //   "preview" = design view, no API calls; "off" = old block; "live" = reserved for a
    //   module that has real wiring registered in FROZEN_LIVE (none yet → falls back to preview).
    frozenPreview: true,
    frozenModules: {
      W: "preview", M6: "preview", M7: "preview", M8: "preview", M10: "preview",
      M11: "preview", M12: "preview", M13: "preview", M14: "preview", M15: "preview",
      M16: "preview", M17: "preview", M18: "preview", M19: "preview", M20: "preview",
    },
    ...(window.TOV_FEATURES || {}),
  });
  const SOON = " · sắp có";
  function soon(el, why) {
    // Visible "not live yet" state for an original element; keeps it in the layout.
    if (!el) return;
    el.setAttribute("aria-disabled", "true");
    el.title = why;
    el.style.opacity = "0.6";
    el.removeAttribute("onclick");
    if (el.tagName === "BUTTON") el.disabled = true;
  }
  // Frozen modules with real wiring would register here (module → true).
  // <live-modules> Modules registered through window.TOV_LIVE (ui-design/src/live/*.js)
  // go live automatically unless TOV_FEATURES.liveModules === false.
  const FROZEN_LIVE = Object.fromEntries(Object.keys((window.TOV_LIVE || {}).modules || {}).map((m) => [m, true]));
  const moduleOf = (id) => String(id).split("-")[0];
  function frozenMode(id) {
    if (/^M[1-59]-/.test(id)) return "core";
    if (!FEATURES.frozenPreview) return "off";
    let m = (FEATURES.frozenModules || {})[moduleOf(id)] || "off";
    if (m === "preview" && FROZEN_LIVE[moduleOf(id)] && FEATURES.liveModules !== false) m = "live";
    return m === "live" && !FROZEN_LIVE[moduleOf(id)] ? "preview" : m;
  }
  // API paths owned by frozen modules (payments, orders, merchant, bookings, ...). The
  // product UI never calls them unless that module is live; previews make no calls at all.
  const FROZEN_API = [
    ["/api/v1/merchant/", "M6"], ["/api/v1/ads/payments/", "M7"], ["/api/v1/ads/campaigns", "M7"],
    ["/api/v1/payments/", "M7"], ["/api/v1/notifications", "M8"], ["/api/v1/me/meal-schedule", "M8"],
    ["/api/v1/analytics/", "M10"], ["/api/v1/meal-plans", "M11"], ["/api/v1/meal-planner", "M11"],
    ["/api/v1/groceries", "M11"], ["/api/v1/polls", "M12"], ["/api/v1/reviews/gps", "M12"],
    ["/api/v1/bookings", "M13"], ["/api/v1/vouchers", "M13"], ["/api/v1/stories", "M14"],
    ["/api/v1/tourism/", "M15"], ["/api/v1/translate/menu", "M16"], ["/api/v1/enterprise/", "M17"],
    ["/api/v1/fridge/", "M18"], ["/api/v1/health/", "M19"], ["/api/v1/community/recipes", "M20"],
  ];
  function frozenApi(pathname) {
    const hit = FROZEN_API.find(([p]) => (p.endsWith("/") ? pathname.startsWith(p) : pathname === p || pathname.startsWith(p + "/")));
    if (!hit) return null;
    // Only a module switched to "live" with real wiring registered may reach its API.
    return frozenMode(hit[1] + "-S01") === "live" ? null : hit[1];
  }
  // Preview-only content that could mislead a real user is blanked (see notes).
  const FROZEN_BLANK = [
    [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "email-mau@…"],
    [/\b0121000889999\b/g, "•••• (mẫu)"],
  ];
  const NAV_CALL = /^\s*goScreen\('([A-Za-z0-9-]+)'\)\s*;?\s*$/;
  const NOTICE = 'P2.frozenNotice()';
  function frozenInert(html, screens = {}) {
    // String-level so it runs before the markup reaches the DOM (and in tests).
    let out = String(html || "").replace(/\s(on[a-z]+)\s*=\s*("([^"]*)"|'([^']*)')/gi, (all, name, _q, dq, sq) => {
      const v = dq ?? sq ?? "";
      const nav = v.match(NAV_CALL);
      if (name.toLowerCase() === "onclick") return nav && screens[nav[1]] ? ` onclick="goScreen('${nav[1]}')"` : ` onclick="${NOTICE}"`;
      return "";
    });
    out = out.replace(/\s(href|action|formaction|src)\s*=\s*("javascript:[^"]*"|'javascript:[^']*')/gi, "")
      .replace(/\s(href|action|formaction)\s*=\s*("[^"]*"|'[^']*')/gi, "")
      .replace(/<a\b(?![^>]*\sonclick=)/gi, `<a onclick="${NOTICE}"`)
      .replace(/<form\b/gi, `<form onsubmit="event.preventDefault();${NOTICE}"`)
      .replace(/\stype\s*=\s*("submit"|'submit')/gi, ' type="button"')
      .replace(/<select\b/gi, "<select disabled")
      .replace(/<textarea\b/gi, "<textarea readonly")
      .replace(/<input\b([^>]*)>/gi, (all, attrs) => {
        const t = (attrs.match(/\stype\s*=\s*["']?(\w+)/i) || [])[1]?.toLowerCase() || "text";
        if (["checkbox", "radio"].includes(t))
          return `<input${attrs.replace(/\sonclick="[^"]*"/i, "")} onclick="event.preventDefault();${NOTICE}">`;
        if (["file", "range", "color", "date", "time"].includes(t)) return `<input disabled${attrs}>`;
        return `<input readonly${attrs}>`;
      });
    for (const [re, to] of FROZEN_BLANK) out = out.replace(re, to);
    return out;
  }
  const FROZEN_LABEL = "Bản xem trước thiết kế · sắp có";
  function frozenBanner(id) {
    return `<div data-frozen-banner="${H(id)}" role="note" style="position:sticky;top:0;z-index:30" class="m-2 p-2.5 rounded-xl bg-[#FEF3C7] border border-[#F59E0B] text-[#92400E] text-[11px] font-extrabold shadow-sm">👁️ ${FROZEN_LABEL}<span class="block font-medium mt-0.5">Số tiền, tên, tài khoản và số liệu trên màn này là mẫu minh hoạ, không phải dữ liệu thật. Các nút chưa hoạt động.</span></div>`;
  }
  function frozenPreviewHtml(id, html, screens) {
    return `<div data-frozen-preview="${H(id)}" data-module="${H(moduleOf(id))}">${frozenBanner(id)}${frozenInert(html, screens)}</div>`;
  }
  // Desktop Live App tabs that belong to frozen modules, and the designs they show.
  const FROZEN_TABS = {
    mealplan: ["M11"], poll: ["M12"], merchant: ["M6", "M7"], booking: ["M13"],
    stories: ["M14", "M15"], translator: ["M16"], insights: ["M17"], analytics: ["M10"],
    notifications: ["M8"], fridge: ["M18"], health: ["M19"], community: ["M20"],
  };
  const tabMode = (tab) => {
    const mods = FROZEN_TABS[tab] || [];
    if (mods.length && mods.every((m) => frozenMode(m + "-S01") === "live")) return "live";
    return mods.some((m) => ["preview", "live"].includes(frozenMode(m + "-S01"))) ? "preview" : "off";
  };
  // </m5-frozen>
  // <m6-wording> Owner decision 26/11 "Sửa cho đúng thực tế": copy that claims more than
  // the code does is reworded (words only, same element/place/style). Allergy copy says
  // what is filtered and asks the user to confirm with the restaurant.
  const ALLERGY_VI = {
    shrimp: "tôm/hải sản", peanut: "đậu phộng", shrimp_paste: "mắm tôm", dairy: "sữa", milk: "sữa",
    egg: "trứng", gluten: "gluten", fish: "cá", soy: "đậu nành", shellfish: "hải sản có vỏ",
  };
  function allergyLine(tags) {
    // From /suggestions/today applied_allergies (the tags the list was really filtered by).
    const list = [...new Set((tags || []).map((t) => ALLERGY_VI[t] || t))];
    return list.length
      ? "Đã lọc món có " + list.join(", ") + " theo thành phần đã ghi, hãy xác nhận lại với quán"
      : "Chưa khai báo dị ứng, chưa lọc món nào";
  }
  const WORDING = [
    // M1-S05 (allergy step): the filter removes dishes whose recorded tags match.
    [/Hard Filter · Chặn tuyệt đối 100%/g, "Lọc cứng theo thành phần món"],
    [/Mọi thành phần anh đánh dấu dưới đây sẽ bị chặn cứng 100%, kể cả trong slot Tài trợ\./g,
      "Món có thành phần anh đánh dấu dưới đây sẽ không được gợi ý, kể cả slot Tài trợ (theo thành phần đã ghi của món). Hãy xác nhận lại với quán khi gọi món."],
    [/🚫 Dị ứng \(Chặn cứng\)/g, "🚫 Dị ứng (Lọc khỏi gợi ý)"],
    [/Định dạng JSON chuẩn PDPD/g, "Định dạng JSON"],
    [/✨ Món ngon ngày mát/g, "✨ Món ngon hôm nay"],
    [/M3-S03 · Đã lọc 100% dị ứng & Cooldown 3 ngày/g, "M3-S03 · Lọc theo dị ứng đã khai báo & không lặp món 3 ngày"],
    [/Bộ lọc AI: 0% Dị ứng · 0% Lặp món 3 ngày qua/g, "Đã lọc: dị ứng đã khai báo · món đã ăn 3 ngày qua"],
    [/M4-S04 · Chuẩn hóa bởi AI OCR/g, "M4-S04 · Theo thực đơn quán đã nhập"],
    [/M4-S05 · Cập nhật thời gian thực/g, "M4-S05 · Theo thực đơn đã nhập, chưa cập nhật trực tiếp"],
    [/Grab \/ Shopee \/ Xanh SM/g, "Grab / Shopee"],
    [/, Kcal và vector 1536-dim cho tìm kiếm tương đồng/g, ", Kcal; vector tìm kiếm tương đồng sắp có"],
    [/Chuẩn hóa định lượng gram\/ml và thông số Kcal cùng chuyên gia dinh dưỡng/g, "Chuẩn hóa định lượng gram/ml và thông số Kcal"],
    [/LLM không tự nghĩ ra quán ăn, mọi quán đều được xác minh thực tế/g, "LLM không tự nghĩ ra quán ăn, quán chỉ được xác minh khi có bằng chứng thực tế"],
    [/^Đạt chuẩn An toàn$/g, "Chưa kiểm duyệt · sắp có"],
    [/✔ Có nhãn Tài trợ · ✔ Đã khai báo mắm ruốc\/độ cay · ✔ Trần hiển thị ≤ 1\/3 slot/g, "Cần kiểm: nhãn Tài trợ · khai báo mắm ruốc/độ cay · trần hiển thị ≤ 1/3 slot"],
    // Desktop Live App.
    [/Đã loại trừ hải sản & đậu phộng/g, "Lọc theo dị ứng đã khai báo"],
    [/Trợ lý đầu bếp thông minh · Am hiểu 600\+ món ăn Việt Nam/g, "Trợ lý đầu bếp thông minh · Gợi ý từ thư viện món của ứng dụng"],
    [/Thư viện 600\+ món ăn truyền thống/g, "Thư viện món ăn truyền thống"],
    [/Quán ngon đang mở cửa trong bán kính 3km/g, "Quán ngon trong bán kính 3km"],
    [/⭐ [\d.—]+ \([\d—]+ đánh giá\)/g, "Chưa có đánh giá thực tế"],
    [/⭐ [\d.—]+ \(([\d—]+m)\)/g, "📍 $1"],
    [/Cổng Quản Trị CMS & Kiểm Duyệt Tự Động/g, "Cổng Quản Trị CMS & Kiểm Duyệt"],
    [/Quản lý chiến dịch quảng cáo · /g, "Quản lý chiến dịch quảng cáo (sắp có) · "],
    [/chặn 100% dị ứng & tuân thủ nghiêm ngặt Nghị định/g, "lọc theo dị ứng đã khai báo & quyền dữ liệu theo Nghị định"],
    [/\(Hard Allergy Filter — Chặn 100%\):/g, "(Hard Allergy Filter):"],
    [/Tuyệt đối không đề xuất món có dị ứng/g, "Không gợi ý món có thành phần trùng dị ứng đã chọn · hãy xác nhận lại với quán"],
    [/hoặc xóa vĩnh viễn không lưu trữ bản sao/g, "hoặc xóa vĩnh viễn tài khoản (chứng từ thanh toán được giữ lại nhưng bỏ liên kết)"],
    [/^100% Compliant$/g, "Tải về & xóa dữ liệu"],
    [/Tuân Thủ Nghị Định 13\/2023\/NĐ-CP \(PDPD\) Về Dữ Liệu Cá Nhân/g, "Quyền Dữ Liệu Cá Nhân Theo Nghị Định 13/2023/NĐ-CP (PDPD)"],
    [/được bảo mật tuyệt đối, không chia sẻ/g, "được lưu để gợi ý món và quán, không chia sẻ"],
    // Phần 4: engine names are not user wording (M1-S08, M4-S01, M4-S02, W-S03, M9).
    [/PostGIS Geo Search/g, "Tìm quán trên bản đồ"],
    [/Bán kính PostGIS 3km/g, "Bán kính 3km"],
    [/ · PostGIS Geo\b/g, " · trên bản đồ"],
    [/ghim tọa độ PostGIS/g, "ghim tọa độ"],
    // sweep-core 02/12: English / engine words in M1–M5 + W headings (words only, same elements).
    [/^Ingredients \(Nguyên liệu\)$/g, "Nguyên liệu"],
    [/^Step by Step$/g, "Các bước nấu"],
    [/Start Cooking \(Bắt đầu nấu\)/g, "Bắt đầu nấu"],
    [/Macro & Kcal Ring/g, "Năng lượng & dinh dưỡng"],
    [/^Carbs$/g, "Tinh bột"], [/^Protein$/g, "Đạm"], [/^Fat$/g, "Chất béo"],
    [/Xem Định lượng & Scale khẩu phần/g, "Xem định lượng & đổi khẩu phần"],
    [/^Step by Step Cooking$/g, "Nấu Từng Bước"],
    [/^Lucky Food Spin · Vòng Quay Ẩm Thực$/g, "Vòng Quay Ẩm Thực"],
    [/Onboarding Khẩu vị < 45 giây/g, "Thiết lập khẩu vị"],
    [/Deep-link Siêu ứng dụng/g, "Mở ứng dụng đối tác"],
    [/Ghi nhận call_click/g, "Gọi trực tiếp cho quán"],
    [/Khép kín vòng lặp AI/g, "Xác nhận bữa ăn"],
    [/Gửi về Admin M9-S06/g, "Gửi đội kiểm duyệt"],
    [/\(Guest Mode\)/g, "(chế độ khách)"],
    [/Bếp Hướng dẫn Step-by-Step/g, "Các bước nấu"],
  ];
  const reword = (s) => WORDING.reduce((t, [re, to]) => t.replace(re, to), s);
  // </m6-wording>
  const REGIONS = ["bac", "trung", "nam"];
  // M2-S03 cards: the three original region cards + one "Toàn quốc" card (region=toan_quoc).
  const REGION_CARDS = [...REGIONS, "toan_quoc"];
  // Segment under the pointer after the original 1560deg wheelSpin (4 turns + 120deg).
  const WHEEL_LAND = 4;
  const meters = (m) => (Number.isFinite(m) ? Math.round(m) + "m" : null);
  function wheelLabels(names, picked, slots = 8, land = WHEEL_LAND) {
    const pool = [...new Set((names || []).filter(Boolean))];
    if (picked && !pool.includes(picked)) pool.unshift(picked);
    if (!pool.length) return Array(slots).fill("");
    const start = picked ? pool.indexOf(picked) : 0;
    // The original wheel fits about 10 characters per segment at font-size 8.
    const short = (n) => (n.length > 10 ? n.slice(0, 9).trim() + "…" : n);
    return Array.from({ length: slots }, (_, i) =>
      short(pool[(((start + i - land) % pool.length) + pool.length) % pool.length]),
    );
  }
  function openStatus(p) {
    return p?.open_status?.status || (p?.is_currently_open ? "open" : "unknown");
  }
  function openChipText(items) {
    const st = (items || []).map(openStatus);
    const open = st.filter((s) => s === "open").length,
      unknown = st.filter((s) => s === "unknown" || s === "stale").length;
    return open || !unknown
      ? "● Đang mở (" + open + ")"
      : "● Chưa rõ giờ mở (" + unknown + ")";
  }
  function placeLine(p) {
    const label = {
      open: "Đang mở",
      closed: "Đang đóng",
      stale: "Giờ mở cần xác minh lại",
    }[openStatus(p)] || "Hỏi quán để xác nhận";
    return [meters(p?.distance_m), label].filter(Boolean).join(" · ");
  }
  // Quán gần "all" scope: the place's first dish on sale (its signature row in the menu
  // data), named. Real menu rows only.
  function cheapestLine(menu) {
    const on = (menu || []).filter((x) => x.available !== false && Number.isFinite(Number(x.price)));
    if (!on.length) return "Chưa có giá";
    const m = on[0];
    return money(m.price) + (m.name ? " · " + m.name : "");
  }
  function menuPrice(menu, dishId) {
    const m = (menu || []).find((x) => x.dish_id === dishId);
    return m ? money(m.price) + (m.name ? " · " + m.name : "") : "Chưa có giá";
  }
  // <core-filters> Filter chips of M2-S02 and M4-S01, keyed by the original design label.
  // Each chip is a query parameter the server filters on (src/services/dishContract.js,
  // src/services/placeQuery.js); the UI never filters or guesses on its own.
  const SEARCH_CHIPS = { "Dưới 55k": "budget_max=55000", "Món nước": "soup=true", "🚫 Ẩn Hải sản": "exclude_seafood=true" };
  const PLACE_CHIPS = { "Dưới 50k": "max_price=50000", "Máy lạnh": "has_ac=true", "Giao hàng": "delivery=true" };
  const chipLabel = (t) => String(t || "").replace(SOON, "").replace(/\s*✓\s*$/, "").trim();
  function chipQuery(map, active) {
    return Object.keys(map)
      .filter((k) => (active || []).includes(k))
      .map((k) => "&" + map[k])
      .join("");
  }
  function bindChip(chip, map, active, fn) {
    const label = chipLabel(chip.textContent);
    if (!map[label]) return false;
    const on = (active || []).includes(label);
    chip.textContent = label + (on ? " ✓" : "");
    chip.setAttribute("role", "button");
    chip.setAttribute("aria-pressed", String(on));
    chip.style.cursor = "pointer";
    click(chip, `P2.${fn}('${J(label)}')`);
    return true;
  }
  // M2-S08: "<collection> · N món" for the first of the user's collections holding the dish
  // (N = server dish_count); title lists every collection it is in. null → plain "Đã lưu".
  function collectionChip(collections, dishId) {
    const mine = (collections || []).filter((c) => (c.dish_ids || []).includes(dishId));
    if (!mine.length) return null;
    const n = Number.isInteger(mine[0].dish_count) ? mine[0].dish_count : (mine[0].dish_ids || []).length;
    return {
      text: mine[0].name + " · " + n + " món" + (mine.length > 1 ? " +" + (mine.length - 1) : ""),
      title: "Trong bộ sưu tập: " + mine.map((c) => c.name).join(", "),
    };
  }
  // "N quán bị ẩn" line under the M4-S01 list, from the server's filtered_out count.
  function placeFilterNote(d) {
    const n = Number(d?.filtered_out) || 0;
    return n > 0 ? "Bộ lọc đang ẩn " + n + " quán (chưa ghi nhận đủ thông tin hoặc không khớp). Bỏ chọn để xem tất cả." : "";
  }
  // </core-filters>
  // sweep-core: context line for M4-S03/S04/S06 (only values the API returned: hours, phone).
  const hh2 = (h) => String(h).padStart(2, "0") + ":00";
  function placeCtx(p, opts = {}) {
    const parts = [];
    if (opts.name) parts.push("<b>" + H(p.name) + "</b>");
    if (Number.isInteger(p.open_hour) && Number.isInteger(p.close_hour)) parts.push("🕒 " + hh2(p.open_hour) + "–" + hh2(p.close_hour) + " (" + hoursNote(p).toLowerCase() + ")");
    if (opts.phone && /^\+?[\d\s().-]{8,}$/.test(p.phone || "")) parts.push('📞 <a href="tel:' + H(p.phone.replace(/[^\d+]/g, "")) + '" class="underline">' + H(p.phone) + "</a>");
    return parts.length ? '<div data-place-ctx class="text-[11px] text-[#475569] flex flex-wrap gap-x-2 gap-y-0.5">' + parts.map((x) => "<span>" + x + "</span>").join("") + "</div>" : "";
  }
  function hoursNote(p) {
    return {
      open: "Quán đang mở theo giờ đã xác minh",
      closed: "Quán đang đóng",
      stale: "Giờ mở cần xác minh lại",
    }[openStatus(p)] || "Giờ mở chưa xác minh";
  }
  function weatherPill(w) {
    // live_weather comes from the server weather hook (null when there is no real reading).
    // A reading for the default area (no location chosen yet) names that area.
    return w?.label ? { text: (w.emoji || "🌡️") + " " + w.label + weatherArea(w), live: true } : { text: "🌤️ Thời tiết" + SOON, live: false };
  }
  function weatherArea(w) {
    return w?.location?.source === "default" && w.location.name ? " · " + w.location.name : "";
  }
  // sweep-core M3-S02: say "đã lọc" only when the list was really filtered by declared allergies
  // (applied_allergies of /suggestions/today); otherwise say none is declared.
  function allergyPill() {
    const applied = typeof appState === "undefined" ? undefined : appState.liveToday?.applied_allergies;
    if (!Array.isArray(applied)) return "🚫 Lọc theo dị ứng đã khai báo";
    const list = [...new Set(applied.map((t) => ALLERGY_VI[t] || t))];
    return list.length ? "🚫 Đã lọc: " + list.join(", ") : "🚫 Chưa khai báo dị ứng";
  }
  function whyText(d) {
    const s = d?.suggestion,
      place = s?.nearest_place;
    const weather = weatherPill(d?.live_weather);
    if (!s)
      return {
        title: "Món này không có trong gợi ý hôm nay",
        message: d?.description || "",
        price: d?.ref_price,
        pills: [weather.text, "📍 Chưa có quán gợi ý", "🚫 Chưa lọc dị ứng (món ngoài gợi ý)"],
        weather,
      };
    const where = place
      ? [place.place_name, meters(place.distance_m) && "cách " + meters(place.distance_m)].filter(Boolean).join(" · ")
      : "Chưa có quán gần bạn bán món này, có thể tự nấu";
    return {
      title: s.reason || "Hợp điều kiện bữa ăn bạn đã chọn",
      message: where + " · Giá " + money(s.price_vnd ?? d.ref_price) + (s.is_sponsored ? " · Gợi ý có tài trợ" : ""),
      price: s.price_vnd ?? d.ref_price,
      pills: [weather.text, place && meters(place.distance_m) ? "📍 Cách " + meters(place.distance_m) : "📍 Chưa có quán gần", allergyPill()],
      weather,
      place,
    };
  }
  // <core-static-controls> Meal chips (UI_KIT.categoryRow) filter GET /dishes by meal_slot
  // (docs/M2_API.md). "Tráng miệng" has no meal_slot in the API: the chip stays, "sắp có".
  const MEAL_CHIPS = { "Bữa sáng": "breakfast", "Bữa trưa": "lunch", "Bữa tối": "dinner", "Ăn vặt": "snack", "Tráng miệng": null };
  // M1-S07: the range each card saves (P2.budget). A card is ticked only when the saved
  // profile range is exactly that card's range; any other range ticks none.
  const BUDGETS = [[0, 35000], [35000, 65000], [60000, 120000]];
  function budgetIndex(p) {
    return BUDGETS.findIndex(([min, max]) => p?.budget_min === min && p?.budget_max === max);
  }
  // M3-S05: subtitle and cards come from the last POST /chat answer, not the design sample.
  function chatSubtitle(intent) {
    const n = intent?.party_size, b = intent?.total_budget_vnd;
    return ["M3-S05", Number.isInteger(n) && n > 0 ? n + " người" : "",
      Number.isFinite(b) && b > 0 ? "Ngân sách <= " + money(b) : ""].filter(Boolean).join(" · ");
  }
  function chatOptionCard(o, i) {
    const place = o?.place || null, away = place && meters(place.distance_m);
    const cost = o?.estimated_group_cost_vnd, prep = o?.prep_minutes;
    return {
      pill: "Phương án " + (i + 1) + " · " + (place ? (away ? "Cách " + away : "Ăn tại quán")
        : "Tự nấu" + (Number.isFinite(prep) && prep > 0 ? " " + prep + "p" : "")),
      total: Number.isFinite(cost) && cost > 0 ? "Tổng ~" + money(cost) : "Chưa có giá",
      name: (place ? place.place_name : o?.dish_name) || "",
      detail: place ? o?.dish_name || "" : "Có công thức tự nấu",
    };
  }
  // </core-static-controls>
  // </m2-real-data>
  // <m3-controls> Pure helpers for controls added inside existing screens.
  const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.0005;
  function areaRows(areas, profile) {
    const list = (areas || []).map((a) => ({
      ...a,
      selected: near(a.lat, profile?.lat) && near(a.lng, profile?.lng),
    }));
    const saved = Number.isFinite(profile?.lat) && Number.isFinite(profile?.lng) && !list.some((a) => a.selected);
    return { list, saved };
  }
  const AUDIT_ROLES = ["ops_admin", "super_admin"];
  const ADS_ROLES = ["ops_admin", "super_admin"]; // adminPolicy permission "ads"
  function activityBars(totals, now = new Date()) {
    const days = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
    const max = Math.max(1, ...totals.map((t) => t.count));
    return totals.map((t) => ({
      ...t,
      label: days[new Date(t.day + "T12:00:00+07:00").getUTCDay()],
      height: Math.round((t.count / max) * 100),
    }));
  }
  function vnDays(n = 7, now = new Date()) {
    // Calendar days in Asia/Ho_Chi_Minh (UTC+7, no DST), oldest first.
    const local = new Date(now.getTime() + 7 * 3600000);
    return Array.from({ length: n }, (_, i) =>
      new Date(local.getTime() - (n - 1 - i) * 86400000).toISOString().slice(0, 10),
    );
  }
  // </m3-controls>
  // <m4-restore> Sample-data slots kept as visible empty placeholders (owner rule 26/11).
  function emptySlot(node, title) {
    if (!node) return;
    [node, ...$$("[onclick]", node)].forEach((n) => n.removeAttribute("onclick"));
    $$("button", node).forEach((b) => (b.disabled = true));
    const name = $(".font-extrabold", node);
    text(name, title);
    $$('[class*="D97736"]', node).forEach((n) => text(n, "—"));
    $$("span", node).forEach((n) => {
      if (/kcal/.test(n.textContent)) n.lastChild.textContent = " — kcal";
      if (/^Tài trợ$/.test(n.textContent.trim())) text(n, "Trống");
    });
    const sub = $(".text-\\[10px\\].truncate", node);
    if (sub) text(sub, "Chưa có dữ liệu");
    $$("img", node).forEach((i) => {
      i.style.filter = "grayscale(1)";
      i.style.opacity = "0.35";
      i.alt = "Chưa có món";
    });
    node.setAttribute("aria-disabled", "true");
    node.style.opacity = "0.6";
  }
  const WEATHER_SOON = "🌤️ Thời tiết · sắp có";
  // Open-Meteo licence (CC BY 4.0): a visible link next to every place its data is shown.
  // One sibling link per element, added with a live reading and removed without one.
  const WEATHER_CREDITS = { "Open-Meteo": { href: "https://open-meteo.com/", text: "Thời tiết: Open-Meteo.com" } };
  function weatherCredit(el, w, cls = "text-[10px] underline opacity-80") {
    if (!el?.parentElement) return null;
    const credit = w?.label ? WEATHER_CREDITS[w.source] : null;
    let a = el.nextElementSibling?.hasAttribute?.("data-weather-credit") ? el.nextElementSibling : null;
    if (!credit) return a?.remove(), null;
    if (!a) {
      a = document.createElement("a");
      a.setAttribute("data-weather-credit", "");
      a.target = "_blank";
      a.rel = "noopener";
      el.after(a);
    }
    a.className = cls;
    a.href = credit.href;
    a.textContent = credit.text;
    return a;
  }
  function desktopWeather() {
    // Desktop Live App header + "Cá nhân hóa theo thời tiết …" line: live_weather hook only.
    const w = appState.liveToday?.live_weather;
    const badge = document.getElementById("live-weather-badge");
    const want = w?.label ? (w.emoji || "🌡️") + " " + w.label + weatherArea(w) : WEATHER_SOON;
    if (badge && badge.textContent !== want) {
      badge.textContent = want;
      badge.title = w?.label ? "Nguồn: " + (w.source || "nhà cung cấp thời tiết") : "Chưa lấy được thời tiết thật.";
      badge.style.opacity = w?.label ? "" : "0.7";
    }
    weatherCredit(badge, w, "ml-1.5 text-[10px] underline text-white/70");
    $$("#lpanel-today p").forEach((n) => {
      if (!/theo thời tiết/.test(n.textContent)) return;
      // The reading's own " · " would split this " · "-separated line, so use a comma here.
      const reading = w?.label ? w.label.replace(/ · /g, ", ") : "(sắp có)";
      let next = n.textContent.replace(/theo thời tiết [^·]*·/, "theo thời tiết " + reading + " ·");
      // Second segment: the allergens this list was really filtered by (m6-wording).
      const applied = appState.liveToday?.applied_allergies;
      if (Array.isArray(applied)) {
        const parts = next.split(" · ");
        if (parts.length >= 3) { parts[1] = allergyLine(applied); next = parts.join(" · "); }
      }
      if (next !== n.textContent) n.textContent = next;
      weatherCredit(n, w, "block text-[10px] underline opacity-70");
    });
  }
  // </m4-restore>
  // <m7-live> Real map inside the original map frames (M4-S02, M5-S03): Leaflet
  // (vendored in /assets/leaflet) + OpenStreetMap tiles. Pins come only from /places
  // items that have coordinates. If Leaflet or the tiles do not load, the frame goes
  // back to exactly what it showed before (design image + pins), nothing invented.
  // Switch: TOV_FEATURES.liveMap (false = old frame). Tiles: TOV_FEATURES.mapTiles
  // = { url, attribution, maxZoom } (e.g. a MapTiler URL with a key for production).
  const MAP_TILES = {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    maxZoom: 19,
    ...(FEATURES.mapTiles || {}),
  };
  const coord = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
  const hasCoords = (p) => !!p && coord(p.lat) && coord(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
  /** Map spec stored on the frame: centre (search point), radius, and real pins only. */
  function mapSpec(center, places) {
    const pins = (places || []).filter(hasCoords).map((p) => ({ id: p.id, lat: Number(p.lat), lng: Number(p.lng) }));
    const c = hasCoords(center) ? { lat: Number(center.lat), lng: Number(center.lng), radius_m: Number(center.radius_m) || null } : null;
    return pins.length ? { center: c, pins } : null;
  }
  let leafletPromise = null;
  function loadLeaflet() {
    if (window.L?.map) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise((resolve, reject) => {
      if (!document.querySelector('link[href="/assets/leaflet/leaflet.css"]')) {
        const css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = "/assets/leaflet/leaflet.css";
        document.head.append(css);
      }
      const js = document.createElement("script");
      js.src = "/assets/leaflet/leaflet.js";
      js.onload = () => (window.L?.map ? resolve(window.L) : reject(new Error("leaflet")));
      js.onerror = () => reject(new Error("leaflet"));
      document.head.append(js);
    }).catch((e) => {
      leafletPromise = null; // allow a retry on the next render
      throw e;
    });
    return leafletPromise;
  }
  function mountLiveMaps(root = document) {
    if (!FEATURES.liveMap || !root) return;
    $$("[data-live-map]", root).forEach((frame) => {
      if (frame.dataset.mapState) return;
      let spec;
      try { spec = JSON.parse(frame.dataset.liveMap); } catch (_) { return; }
      if (!spec?.pins?.length) return;
      frame.dataset.mapState = "loading";
      loadLeaflet().then((L) => mountMap(L, frame, spec)).catch(() => mapFallback(frame));
    });
  }
  function mapFallback(frame, map) {
    // Pins go back to their original absolute slots; pins added for the map only are dropped.
    const pins = frame._mapPins || $$("[data-map-pin]", frame);
    try { map?.remove(); } catch (_) {}
    $$("[data-map-layer]", frame).forEach((n) => n.remove());
    pins.forEach((n) => {
      if (n.hasAttribute("data-map-extra")) return n.remove();
      n.className = n.dataset.pinClass || n.className;
      n.style.transform = "";
      n.style.whiteSpace = "";
      n.style.display = "";
      frame.append(n);
    });
    const note = frame.parentElement && $("[data-map-note]", frame.parentElement);
    if (note) note.textContent = note.dataset.fallback;
    frame.dataset.mapState = "fallback";
    // sweep-core: the design picture behind the pins is a screenshot of another app (shops and
    // prices that are not ours). Dim it and say plainly that the map did not load.
    $$("img", frame).filter((i) => !i.closest("[data-map-pin]")).forEach((i) => { i.style.filter = "grayscale(1) blur(2px)"; i.style.opacity = "0.25"; });
    if (!$("[data-map-off]", frame)) frame.insertAdjacentHTML("beforeend", '<div data-map-off class="absolute inset-x-0 bottom-2 text-center pointer-events-none"><span class="inline-block px-3 py-1 rounded-full bg-white/90 text-[10px] font-bold text-[#334155] shadow">🗺️ Chưa tải được bản đồ · ghim là quán thật, nền chỉ minh họa</span></div>');
  }
  function mountMap(L, frame, spec) {
    if (!frame.isConnected) return;
    const layer = document.createElement("div");
    layer.setAttribute("data-map-layer", "");
    layer.setAttribute("role", "region");
    layer.setAttribute("aria-label", "Bản đồ quán quanh bạn");
    layer.style.cssText = "position:absolute;inset:0;z-index:0;background:#E2E8F0;font:inherit";
    frame.append(layer);
    const map = L.map(layer, { zoomControl: false, scrollWheelZoom: false, attributionControl: true });
    map.attributionControl.setPrefix(false);
    let loaded = 0, failed = 0, done = false;
    const fail = () => { if (!done) { done = true; mapFallback(frame, map); } };
    const tiles = L.tileLayer(MAP_TILES.url, { attribution: MAP_TILES.attribution, maxZoom: MAP_TILES.maxZoom });
    tiles.on("tileload", () => {
      loaded += 1;
      if (!done) {
        done = true;
        frame.dataset.mapState = "live";
        const note = frame.parentElement && $("[data-map-note]", frame.parentElement);
        if (note) note.textContent = (spec.center ? note.dataset.live : note.dataset.liveNoCenter) || note.dataset.live;
      }
    });
    tiles.on("tileerror", () => { failed += 1; if (!loaded && failed >= 4) fail(); });
    setTimeout(() => { if (!loaded) fail(); }, 10000);
    tiles.addTo(map);
    const bounds = [];
    if (spec.center) {
      if (spec.center.radius_m)
        L.circle([spec.center.lat, spec.center.lng], { radius: spec.center.radius_m, color: "#FBBF24", weight: 1, fillOpacity: 0.06, interactive: false }).addTo(map);
      L.circleMarker([spec.center.lat, spec.center.lng], { radius: 6, color: "#fff", weight: 2, fillColor: "#2563EB", fillOpacity: 1, interactive: false })
        .bindTooltip("Vị trí của bạn", { direction: "top" }).addTo(map);
      bounds.push([spec.center.lat, spec.center.lng]);
    }
    // The original pin elements become the markers (same text, colours and click).
    // Padding 90px left/right keeps a centred pill label inside the frame.
    frame._mapPins = $$("[data-map-pin]", frame);
    frame._mapPins.forEach((el) => {
      const lat = Number(el.dataset.lat), lng = Number(el.dataset.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      el.dataset.pinClass = el.className;
      el.className = el.className.replace(/\b(absolute|top-\d+|left-\d+|bottom-\d+|right-\d+)\b/g, "").trim();
      el.style.transform = "translate(-50%,-50%)";
      el.style.display = "inline-block"; // a transform is ignored on an inline <span>
      el.style.whiteSpace = "nowrap";
      L.marker([lat, lng], { icon: L.divIcon({ html: el, className: "", iconSize: null }), keyboard: false }).addTo(map);
      bounds.push([lat, lng]);
    });
    const fit = () => (bounds.length > 1 ? map.fitBounds(bounds, { padding: [90, 40], maxZoom: 17 }) : map.setView(bounds[0], 16));
    fit();
    // The stage animates in, so the frame can still change size after mount: refit until
    // the user moves the map themselves.
    let touched = false;
    map.on("dragstart zoomstart", (e) => { if (e.originalEvent || e.type === "dragstart") touched = true; });
    if (window.ResizeObserver)
      new ResizeObserver(() => { if (!layer.isConnected) return; map.invalidateSize(); if (!touched) fit(); }).observe(layer);
  }
  // </m7-live>
  // sweep-core: a dish/place without its own picture shows a neutral "Chưa có ảnh" tile instead of
  // the phở photo (a phở picture on "Bánh chưng" reads as that dish's photo). Keys that are not in
  // the bundled photo set fall back the same way. `kind` "ing" = ingredient tile (the bundled
  // pictures are dish photos, never ingredient photos).
  const NO_PHOTO = (label, emoji) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90"><rect width="120" height="90" fill="#F1F5F9"/><text x="60" y="46" font-size="30" text-anchor="middle">${emoji}</text><text x="60" y="72" font-size="10" fill="#64748B" text-anchor="middle" font-family="sans-serif">${label}</text></svg>`);
  const noPhoto = (el, kind) => {
    if (!el) return;
    el.removeAttribute("data-img");
    el.src = kind === "ing" ? NO_PHOTO("", "🥬") : NO_PHOTO("Chưa có ảnh", "🍲");
    el.alt = kind === "ing" ? "" : "Chưa có ảnh món";
    el.dataset.noPhoto = "1";
    // The tile is 4:3; in wide card slots object-cover cropped the "Chưa có ảnh" line into the
    // dish name below. Fit the whole tile and fill the rest with the tile's own background.
    el.style.objectFit = "contain";
    el.style.backgroundColor = "#F1F5F9";
  };
  const img = (el, key, kind) => {
    if (!el) return;
    if (kind === "ing" || !/^\d+$/.test(key || "") || (window.CHATGPT_IMAGES && !window.CHATGPT_IMAGES[key])) return noPhoto(el, kind);
    delete el.dataset.noPhoto;
    el.style.objectFit = ""; el.style.backgroundColor = "";
    const k = key;
    // The original stylesheet shrinks img[data-img="034"] to the 36px logo.
    // A dish photo that uses the same picture must keep its card size.
    if (k === "034" && window.CHATGPT_IMAGES?.[k]) {
      el.removeAttribute("data-img");
      if (!el.hasAttribute("loading")) el.loading = "lazy";
      el.src = window.CHATGPT_IMAGES[k];
    } else el.setAttribute("data-img", k);
    el.alt = "Ảnh minh họa";
  };
  const text = (el, v) => {
    if (el) el.textContent = v ?? "";
  };
  const click = (el, code) => {
    if (el) el.setAttribute("onclick", code);
  };
  const state = {
    cache: {},
    dish: null,
    place: null,
    query: "",
    region: "",
    meal: "", // meal chip filter on M2-S01 (GET /dishes?meal_slot=)
    searchChips: [], // M2-S02 active SEARCH_CHIPS labels (server-side filters)
    placeChips: [], // M4-S01 active PLACE_CHIPS labels (server-side filters)
    // Quán gần scope: "dish" = places selling the selected dish (GET /places?dish_id),
    // "all" = every place nearby (GET /places). Set on entry to M4/M5 (see nextPlaceScope).
    placeScope: "dish",
    placeScopeNext: null, // P2.dish(id, 'M4-…') asks for the dish scope explicitly
    chat: [],
    chatIntent: null, // intent of the last /chat answer (M3-S05 subtitle)
    phone: "",
    otp: "",
    order: null,
  };
  const request = window.fetch.bind(window);
  window.M9_AUTH_FETCH = request;
  let lastButton = null,
    retryWrite = null;
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("button,[onclick]");
      if (b && !b.closest("#p2-action-status")) lastButton = b;
    },
    true,
  );
  function status(message, retry = false) {
    let box = $("#p2-action-status");
    if (!box) {
      box = document.createElement("div");
      box.id = "p2-action-status";
      box.className = "genui-card p-3 text-xs";
      box.setAttribute("aria-live", "polite");
      document.body.append(box);
    }
    box.innerHTML = `<p>${H(message)}</p>${retry ? '<button type="button" onclick="P2.retryWrite()" class="mt-2 px-4 py-2 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Thử lại</button>' : ""}<button type="button" onclick="this.parentElement.remove()" aria-label="Đóng thông báo" class="ml-3 p-2">Đóng</button>`;
    // sweep-core: an information note closes by itself (it used to stay over the bottom tab bar
    // until "Đóng" was tapped); a retry prompt and "Đang xử lý…" stay until handled.
    clearTimeout(box._t);
    box.dataset.sticky = retry || /Đang xử lý/.test(message) ? "1" : "";
    if (!box.dataset.sticky) box._t = setTimeout(() => box.isConnected && !box.dataset.sticky && box.remove(), 6000);
  }
  // Preserve the P0 token wrapper. Add bounded requests and truthful HTTP errors.
  // GET auth responses remain available to the repo's login-required renderer.
  window.fetch = async function (input, init = {}) {
    const u = new URL(
      typeof input === "string" ? input : input.url,
      location.href,
    );
    if (u.origin !== location.origin || !u.pathname.startsWith("/api/v1/"))
      return request(input, init);
    // <m5-frozen> Frozen-module APIs (payments, orders, merchant, bookings...) are never
    // called from the product UI while the module is not live.
    if (frozenApi(u.pathname)) {
      const e = new Error("Tính năng này chưa mở trong bản hiện tại.");
      e.status = 423;
      e.frozen = true;
      throw e;
    }
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 15000);
    const method = (init.method || "GET").toUpperCase(),
      button = method !== "GET" ? lastButton : null;
    if (button) button.disabled = true;
    try {
      const res = await request(input, {
        ...init,
        signal: init.signal || controller.signal,
      });
      const read = res.json.bind(res);
      res.json = async () => {
        if (!res.ok) {
          const e = new Error("Không tải được dữ liệu. Vui lòng thử lại.");
          e.status = res.status;
          throw e;
        }
        return read();
      };
      if (
        !res.ok &&
        method !== "GET" &&
        !u.pathname.startsWith("/api/v1/auth/")
      ) {
        const e = new Error(
          "Chưa lưu được. Kiểm tra kết nối hoặc đăng nhập rồi thử lại.",
        );
        e.status = res.status;
        throw e;
      }
      return res;
    } catch (e) {
      if (method !== "GET" && button) {
        retryWrite = () => button.click();
        status(
          "Chưa thực hiện được. Nội dung đã nhập vẫn được giữ. Kiểm tra kết quả trước khi gửi lại.",
          true,
        );
      }
      throw e;
    } finally {
      clearTimeout(timer);
      if (button) button.disabled = false;
    }
  };
  // Existing alerts are feedback, not proof of an API write. Errors have retry.
  window.alert = (message) => status(String(message));
  async function api(path, method = "GET", body) {
    const r = await fetch("/api/v1" + path, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
    return r.json();
  }
  const action = async (job, done) => {
    retryWrite = () => action(job, done);
    try {
      status("Đang xử lý…");
      const d = await job();
      $("#p2-action-status")?.remove();
      await done?.(d);
    } catch (e) {
      if(e.status===409) {
        // Reuse the existing retry control to reload, never replay a stale version.
        retryWrite=()=>{$("#p2-action-status")?.remove();P2.reload();};
        status("Bản này đã thay đổi hoặc được xử lý. Bấm Thử lại để tải dữ liệu mới.",true);
        return;
      }
      status(
        e.status === 403
          ? "Tài khoản chưa có quyền. Hãy đăng nhập bằng số đã được cấp quyền."
          : "Chưa thực hiện được. Kiểm tra mạng hoặc phiên đăng nhập rồi thử lại.",
        true,
      );
    }
  };
  // The dish the user really picked (card, search, spin); null when none was chosen.
  // selected() falls back to today's first pick or the first seed dish for browsing lists;
  // that fallback must never become a recorded meal.
  // A dish counts only when this place's menu (as the server sent it) offers it: the "every
  // place" list (places scope "all") holds places that do not sell it, and the server hides
  // menu rows with a declared allergen. /orders/redirect refuses both with 409, so the call or
  // route is then for the place alone.
  const chosenDish = (place) => {
    const d = state.dish || null;
    if (!d || !place) return d;
    return (place.menu || []).some((x) => x.dish_id === d && x.available === true) ? d : null;
  };
  let calling = false;
  function selected() {
    return (
      state.dish || window.appState.liveToday?.items?.[0]?.dish_id || "DISH-101"
    );
  }
  // <places-scope> Quán gần opened on its own (Tiện ích, Home, web, bottom links) lists every
  // place nearby; opened from a dish (dish detail, Măm, a suggestion card) keeps the dish
  // filter. Moving inside M4/M5 keeps the scope that was chosen on entry.
  const DISH_CONTEXT = /^(M2-S0[4-7]|M3-S0[2-6])$/;
  function nextPlaceScope(prev, id, current, pending) {
    if (!/^M[45]-/.test(id)) return current;
    if (pending) return pending;
    if (/^M[45]-/.test(prev || "")) return current;
    return id.startsWith("M5-") || DISH_CONTEXT.test(prev || "") ? "dish" : "all";
  }
  const placesAll = () => state.placeScope === "all";
  function placesKey() {
    return "places:" + (placesAll() ? "all" : selected());
  }
  function placesPath(extra = "") {
    return placesAll() ? "/places" + (extra ? "?" + extra.slice(1) : "") : "/places?dish_id=" + encodeURIComponent(selected()) + extra;
  }
  // </places-scope>
  function config(id) {
    if (!/^M[1-59]-/.test(id) && frozenMode(id) === "live") {
      const L = window.TOV_LIVE?.screen(id);
      if (!L || !L.load) return null;
      return ["live:" + id + (L.key ? ":" + L.key(liveCtx()) : ""), () => L.load(liveCtx())];
    }
    if (/^M1-S(0[3-9]|10)$/.test(id))
      return ["profile", () => api("/me/profile")];
    if (id === "M2-S03")
      return [
        "regions",
        async () => {
          // Count per region from the API totals, independent of the active Explore filter.
          const r = await Promise.all(
            REGION_CARDS.map((g) => api("/dishes?limit=" + (g === "toan_quoc" ? 10 : 1) + "&region=" + g)),
          );
          return {
            counts: Object.fromEntries(REGION_CARDS.map((g, i) => [g, r[i].total])),
            // Picture of the "Toàn quốc" card: a dish photo of that region not already on one of
            // the three original cards, else the app's generic dish illustration (298).
            cover: { toan_quoc: (r[3].items || []).map((a) => a.img_key).find((k) => k && !["034", "310", "304"].includes(k)) || "298" },
          };
        },
      ];
    if (id === "M3-S02")
      return [
        "why:" + selected() + ":" + appState.servings,
        async () => {
          const cached = state.cache.today?.status === "success" ? state.cache.today.data : null;
          const [dish, today] = await Promise.all([
            api("/dishes/" + encodeURIComponent(selected()) + "?servings=" + (appState.servings || 2)),
            cached || api("/suggestions/today").catch(() => null),
          ]);
          if (!cached && Array.isArray(today?.items)) {
            state.cache.today = { status: "success", data: today };
            appState.liveToday = today;
          }
          return {
            ...dish,
            suggestion: today?.items?.find((a) => a.dish_id === dish.id) || null,
            live_weather: today?.live_weather ?? null,
          };
        },
      ];
    if (id === "M3-S03") return ["spin-pool", () => api("/suggestions/spin")];
    if (["M2-S01", "M2-S02"].includes(id)) {
      // <core-filters> Search chips apply on M2-S02 only (server-side GET /dishes params).
      const chips = id === "M2-S02" && FEATURES.searchFilters ? chipQuery(SEARCH_CHIPS, state.searchChips) : "";
      return [
        "dishes:" + state.query + ":" + state.region + ":" + state.meal + chips,
        // page: "Xem thêm" (P2.more) asks for page 2, 3… of the same query.
        (page = 1) =>
          api(
            "/dishes?q=" +
              encodeURIComponent(state.query) +
              (state.region ? "&region=" + encodeURIComponent(state.region) : "") +
              (state.meal ? "&meal_slot=" + encodeURIComponent(state.meal) : "") +
              chips +
              (page > 1 ? "&page=" + page : ""),
          ),
      ];
    }
    // <recipes-cooking> M2-S06 (Tự nấu) / M2-S07 (Cooking Mode): dish detail + scaled recipe
    // (GET /dishes/:id/recipe, docs/RECIPES_COOKING.md); an unfinished cook resumes with its servings.
    if ((id === "M2-S06" || id === "M2-S07") && window.TOV_COOK) {
      if (id === "M2-S07") appState.servings = window.TOV_COOK.servingsFor(selected(), appState.servings || 2);
      const sv = appState.servings || 2, dish = encodeURIComponent(selected());
      return [
        "cook:" + selected() + ":" + sv + ":" + window.TOV_COOK.key(),
        async () => {
          const [d, recipe] = await Promise.all([api("/dishes/" + dish + "?servings=" + sv), api("/dishes/" + dish + "/recipe" + window.TOV_COOK.query(sv))]);
          return { ...d, recipe };
        },
      ];
    }
    if (/^M2-S0[4-7]$/.test(id) || id === "M3-S06")
      return [
        "dish:" + selected() + ":" + appState.servings,
        () =>
          api(
            "/dishes/" +
              encodeURIComponent(selected()) +
              "?servings=" +
              (appState.servings || 2),
          ),
      ];
    if (id === "M2-S08")
      return [
        "saved",
        async () => {
          const d = await api("/me/collections");
          const ids = [
            ...new Set((d.collections || []).flatMap((c) => c.dish_ids || [])),
          ];
          return {
            items: await Promise.all(
              ids.map((id) => api("/dishes/" + encodeURIComponent(id))),
            ),
            collections: d.collections || [], // M2-S08 per-card collection chip
          };
        },
      ];
    if (id === "M3-S01") return ["today", () => api("/suggestions/today")];
    if (id === "M3-S07") return ["history", () => api("/suggestions/history")];
    // <core-filters> M4-S01 chips → server-side GET /places params, under their own cache
    // key; every other M4/M5 screen keeps the unfiltered list.
    if (id === "M4-S01" && FEATURES.placeFilters && state.placeChips.length) {
      const chips = chipQuery(PLACE_CHIPS, state.placeChips);
      return [placesKey() + ":" + chips, () => api(placesPath(chips))];
    }
    if (/^M[45]-/.test(id))
      return [placesKey(), () => api(placesPath())];
    if (/^M9-/.test(id))
      return [
        "admin",
        async () => {
          const [d, identity] = await Promise.all([api("/admin/dashboard"), api("/auth/me")]);
          let activity = null;
          if (AUDIT_ROLES.includes(identity.role))
            activity = await Promise.all(
              vnDays(7).map(async (day) => ({
                day,
                count: (await api("/admin/audit-logs?limit=1&from=" + encodeURIComponent(day + "T00:00:00+07:00") +
                  "&to=" + encodeURIComponent(day + "T23:59:59.999+07:00"))).total,
              })),
            );
          // Live sources for the shared admin chrome and M9-S07; a failed or forbidden read
          // leaves that part in its honest "no access / no data" state, never a sample figure.
          const soft = (p) => api(p).catch((e) => ({ __error: e.status || 0 }));
          const [overview, ai, ads] = await Promise.all([
            FEATURES.adminMetrics && identity.role === "super_admin" && liveApi("/analytics/overview") ? soft("/analytics/overview?days=7") : null,
            FEATURES.adminMetrics && identity.role === "super_admin" && liveApi("/analytics/ai-performance") ? soft("/analytics/ai-performance") : null,
            FEATURES.adsModeration && ADS_ROLES.includes(identity.role) && liveApi("/ads/campaigns") ? soft("/admin/ads") : null, // M7 must be live
          ]);
          const metrics = overview && ai && !overview.__error && !ai.__error ? {
            p95_ms: overview.suggestion_latency?.p95_ms ?? null,
            latency_samples: overview.suggestion_latency?.samples ?? 0,
            sla_ms: overview.suggestion_latency?.sla_ms ?? null,
            nlu_accuracy_pct: ai.nlu?.accuracy_pct ?? null,
            nlu_cases: ai.nlu?.cases ?? 0,
            nlu_history: Array.isArray(ai.history) ? ai.history : [],
            allergy_violation_pct: ai.safety?.allergy_violation_pct ?? null,
            audit_items: ai.safety?.items ?? 0,
            ran_at: ai.ran_at || null,
            is_demo: !!(overview.is_demo || ai.is_demo),
          } : null;
          return {
            ...d,
            catalog: d.catalog || [],
            actor_role: identity.role,
            activity,
            metrics,
            ads: ads && !ads.__error && Array.isArray(ads.items) ? ads : null,
          };
        },
      ];
    return null;
  }
  let originalStage = renderStage,
    originalGo = goScreen;
  // Outside config(): tests run config() alone in a vm without `window`.
  if (window.appState) window.appState.bootPending = false; // app_shell.html drew an empty frame until now (no design sample text)
  function paint() {
    originalStage();
    polish($("#stage-container"));
  }
  // Live screens marked `fresh: true` (data other people change: a place answering a booking,
  // votes, inbox) re-fetch on every entry; the cached copy stays on screen until the new one lands.
  async function revalidate(id) {
    const cfg = config(id);
    if (!cfg) return;
    if (state.cache[cfg[0]]?.status !== "success") return load(id, true);
    try {
      const data = await cfg[1]();
      if (data && typeof data === "object") state.cache[cfg[0]] = { status: "success", data };
    } catch (_) { return; }
    if (config(appState.activeScreenId)?.[0] === cfg[0]) paint();
  }
  async function load(id, force = false) {
    const cfg = config(id);
    if (!cfg) return;
    const [key, get] = cfg;
    if (!force && state.cache[key]) return;
    state.cache[key] = { status: "loading" };
    if (appState.activeScreenId === id) paint();
    try {
      const data = await get();
      if (!data || typeof data !== "object" ||
          (/^(dishes:|places:|today$|saved$|history$)/.test(key) && !Array.isArray(data.items)) ||
          ((key.startsWith("dish:") || key.startsWith("why:") || key.startsWith("cook:")) && !data.id) ||
          (key === "regions" && !REGION_CARDS.every((g) => Number.isInteger(data.counts?.[g]))) ||
          (key === "spin-pool" && !Array.isArray(data.candidates)) ||
          (key === "admin" && !Array.isArray(data.ocr_queue)))
        throw new Error("Dữ liệu chưa hợp lệ. Vui lòng thử lại.");
      state.cache[key] = { status: "success", data };
      if (key === "today") { appState.liveToday = data; desktopWeather(); }
    } catch (e) {
      state.cache[key] = { status: "error", error: e };
    }
    if (config(appState.activeScreenId)?.[0] === key) paint();
  }
  // M1-S10 reminder row: words only from GET /me/meal-schedule (M8 settings).
  function reminderCopy(d) {
    const slots = [d.lunch_enabled !== false ? d.lunch : null, d.dinner_enabled !== false ? d.dinner : null].filter(Boolean);
    if (!d.meal_suggestions || !(d.max_per_day > 0) || !slots.length)
      return { title: "Lịch nhắc bữa ăn (đang tắt)", sub: "Chưa bật nhắc bữa · tối đa " + (d.hard_cap_per_day ?? 2) + " thông báo/ngày" };
    return { title: "Lịch nhắc bữa ăn (" + slots.join(" & ") + ")", sub: "Tối đa " + d.max_per_day + " thông báo/ngày · trong ứng dụng" };
  }
  // A core screen reads a live module's API only while that module is live (m5-frozen guard).
  const liveApi = (p) => !frozenApi("/api/v1" + p.split("?")[0]);
  async function loadMealSchedule(force = false) {
    if (!FEATURES.mealReminders || !liveApi("/me/meal-schedule")) return;
    if (!force && state.cache.mealSchedule?.status === "success") return;
    state.cache.mealSchedule = { status: "loading" };
    try {
      const data = await api("/me/meal-schedule");
      if (!data || typeof data.max_per_day !== "number") throw new Error("Dữ liệu chưa hợp lệ.");
      state.cache.mealSchedule = { status: "success", data };
    } catch (e) {
      state.cache.mealSchedule = { status: "error", error: e };
    }
    if (appState.activeScreenId === "M1-S10") paint();
  }
  async function loadAreas(force = false) {
    if (!force && state.cache.areas?.status === "success") return;
    state.cache.areas = { status: "loading" };
    try {
      const data = await api("/areas");
      if (!Array.isArray(data?.items)) throw new Error("Dữ liệu chưa hợp lệ.");
      state.cache.areas = { status: "success", data };
    } catch (e) {
      state.cache.areas = { status: "error", error: e };
    }
    if (appState.activeScreenId === "M1-S08") paint();
  }
  const originals = {};
  function stateHtml(id, s, nested = false, err = null) {
    // Khu Quản trị: a blocked admin screen shows only the sign-in card — no inner admin menu (QA 02/12).
    if (!nested && s === "error" && (err?.status === 401 || err?.status === 403) && window.ADMIN_GATE?.isAdminScreen(id)) return window.ADMIN_GATE.html(id, err.status);
    const msg = s === "loading" ? "Đang tải…" : s === "empty" ? "Chưa có kết quả phù hợp" : (err?.status === 401 || err?.status === 403) ? "Mục này cần đăng nhập bằng tài khoản được cấp quyền." : "Chưa tải được. Kiểm tra mạng rồi thử lại.";
    const needsLogin = s === "error" && (err?.status === 401 || err?.status === 403);
    const card = `<div class="p-5 rounded-3xl bg-[#F8FAFC] border border-[#E2E8F0] text-center space-y-3" role="${s === "loading" ? "status" : "alert"}">${K.mascotSVG("mam", "w-20 h-24 mx-auto")}<div class="font-extrabold">${msg}</div>${s === "error" ? `<button onclick="P2.reload()" class="w-full py-3 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Thử lại</button>${needsLogin ? `<button onclick="goScreen('M1-S01')" class="w-full py-2 rounded-full bg-white border border-[#E2E8F0]">Đăng nhập</button>` : ""}` : ""}</div>`;
    if (nested) return card;
    // Home (M3-S01) is the root screen: no back button and no "Gợi ý bữa ăn" sub-header while
    // /suggestions/today loads — a skeleton of the home layout (the design's own Loading state).
    if (id === "M3-S01") {
      const sk = (c) => `<div class="${c} rounded-2xl bg-[#F1F5F9] animate-pulse"></div>`;
      const body = s === "loading"
        ? `<div data-home-loading class="space-y-3.5" role="status" aria-label="Đang tải gợi ý hôm nay">${sk("h-10 w-1/2")}${sk("h-12 !rounded-full")}${sk("h-36 !rounded-3xl")}<div class="grid grid-cols-2 gap-3">${sk("h-32")}${sk("h-32")}</div>${sk("h-20")}<span class="sr-only">Đang tải…</span></div>`
        : card;
      return `<div class="p-4 space-y-3.5 bg-white text-[#0F172A] text-xs">${body}</div>`;
    }
    // Reuse the screen's own original header (title, subtitle, back target).
    let header = "";
    try {
      const t = document.createElement("template");
      t.innerHTML = originals[id] ? originals[id]() : "";
      const first = t.content.firstElementChild?.firstElementChild;
      if (first && first.matches(".flex.items-center.justify-between.pb-1")) header = first.outerHTML;
    } catch (_) {}
    if (!header) header = K.mobileHeader(screenLabel(id), "", "M3-S01");
    return `<div class="p-4 space-y-3.5 bg-white text-[#0F172A] text-xs">${header}${card}</div>`;
  }
  // Repainting a screen rebuilds its nodes; keep the reader where they were in the list.
  function scrollSpot() {
    const stage = $("#stage-container");
    const outer = [];
    for (let n = stage; n; n = n.parentElement) if (n.scrollTop > 0) outer.push([n, n.scrollTop]);
    const se = document.scrollingElement;
    if (se && se.scrollTop > 0) outer.push([se, se.scrollTop]);
    const inner = stage ? $$(".overflow-y-auto", stage).map((n) => n.scrollTop) : [];
    return () => {
      outer.forEach(([n, t]) => (n.scrollTop = t));
      const now = $("#stage-container");
      if (now) $$(".overflow-y-auto", now).forEach((n, i) => { if (inner[i]) n.scrollTop = inner[i]; });
    };
  }
  // "Xem thêm" under a paged dish list (M2-S01 / M2-S02): next page of the same query.
  function moreButton(after, id, d) {
    if (!after || !Number.isInteger(d?.total)) return;
    const shown = (d.items || []).length;
    const busy = state.cache[config(id)?.[0]]?.more;
    const html = shown < d.total
      ? `<button type="button" data-more onclick="P2.more('${id}')" ${busy ? "disabled" : ""} class="w-full py-3 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] font-extrabold text-[#0F172A]">${busy ? "Đang tải…" : "Xem thêm món"} <span class="font-semibold text-[#64748B]">(${shown}/${d.total})</span></button>`
      : shown > 20 ? `<p data-more-end class="text-center text-[10px] text-[#64748B]">Đã hiện hết ${d.total} món</p>` : "";
    if (html) after.insertAdjacentHTML("afterend", html);
  }
  function rows(parent, template, items, bind) {
    parent.innerHTML = "";
    items.forEach((item, i) => {
      const node = template.cloneNode(true);
      bind(node, item, i);
      parent.append(node);
    });
  }
  function clearAfter(root, count) {
    [...root.children].slice(count).forEach((n) => n.remove());
  }
  // sweep-core: a dish opened directly (link, saved list, history) that carries one of the user's
  // declared allergens (allergy_conflict from GET /dishes/:id) says so at the top, in red.
  function allergyBanner(root, d) {
    if (!root || $("[data-allergy-banner]", root)) return;
    const hit = (d?.allergy_conflict || []).map((t) => ALLERGY_VI[t] || t);
    const msg = hit.length ? "Món này có " + [...new Set(hit)].join(", ") + ", thành phần anh đã khai báo dị ứng. Măm không gợi ý món này cho anh."
      : d?.allergy_unknown ? "Món này chưa có dữ liệu thành phần dị ứng. Hãy hỏi kỹ quán trước khi ăn." : "";
    if (msg) root.insertAdjacentHTML("afterbegin", `<div data-allergy-banner role="alert" class="m-3 p-3 rounded-2xl bg-[#FEE2E2] border border-[#FCA5A5] text-[#991B1B] text-[11px] font-bold">🚫 ${H(msg)}</div>`);
  }
  // Demo catalogue rows (is_demo from the API): the existing "Dữ liệu demo" pill next to
  // the dish name. Inline style (same look as DEMO_PILL) so no screen selector picks it up.
  const DISH_DEMO_PILL='<span data-demo-pill style="display:inline-block;margin:2px 0 0 4px;padding:1px 8px;border-radius:9999px;background:#E0F2FE;color:#075985;font-size:10px;font-weight:800;line-height:1.5;white-space:nowrap;vertical-align:middle">Dữ liệu demo</span>';
  function demoPillAfter(el, d) {
    if (!el || d?.is_demo !== true || el.parentElement?.querySelector(":scope > [data-demo-pill]")) return;
    el.insertAdjacentHTML("afterend", DISH_DEMO_PILL);
  }
  // Ingredient quantity: demo rows carry names only, so no "undefined" amount is shown.
  // Prefers the recipe's kitchen-rounded display amount ("380g", "½ quả", "vừa đủ").
  const qty = (a) => { if (a.display) return a.display; const v = a.scaled_amount ?? a.amount; return v == null || v === "" || Number.isNaN(Number(v)) ? "" : v + " " + (a.unit || ""); };
  function cardFill(node, d) {
    img($("img", node), d.img_key);
    const name = $('b,[class*="font-extrabold"]', node);
    text(name, d.name || d.dish_name);
    demoPillAfter(name, d);
    click(node, `P2.dish('${J(d.id || d.dish_id)}')`);
  }
  function bindMealChips(root, showActive) {
    // Original 5 chips stay. Each filters Explore through the real API; no matching slot = "sắp có".
    $$(".grid.grid-cols-5 > button", root).forEach((b) => {
      const label = $("span", b), name = label?.textContent.trim();
      if (!label || !Object.hasOwn(MEAL_CHIPS, name)) return;
      const slot = MEAL_CHIPS[name];
      if (!slot) {
        text(label, name + SOON);
        soon(b, "Dữ liệu món chưa có nhóm Tráng miệng để lọc.");
        return;
      }
      click(b, `P2.meal('${slot}')`);
      const on = showActive && state.meal === slot;
      b.setAttribute("aria-pressed", String(on));
      if (on) {
        b.firstElementChild.style.boxShadow = "0 0 0 2px #FFFFFF, 0 0 0 4px #FBBF24";
        label.style.color = "#B45309";
        label.style.fontWeight = "800";
      }
    });
  }
  function cookHelpers() {
    return { H, K, $, $$, img, text, money, api, action, status, paint, goScreen: (id) => goScreen(id),
      reload: () => P2.reload(), invalidate: (keys) => keys.forEach((k) => delete state.cache[k]),
      allergyVi: ALLERGY_VI, appState };
  }
  function mobile(id, html, d) {
    const t = document.createElement("template");
    t.innerHTML = html;
    const root = t.content.firstElementChild;
    if (id === "M3-S01") {
      window.MAM_UI?.dayGreeting(root); // "Chào buổi sáng," from the real clock (mam_ui.js)
      // Keep the repo's two photo cards + horizontal sponsored card intact.
      const items = d.items || [];
      if (!items.length) return stateHtml(id, "empty");
      bindMealChips(root, false);
      const cards = $$(".grid-cols-2 > .group", root);
      // Heading count follows the real list ("Gợi ý Hôm nay (3 món AI)" in the design).
      $$("h4", root).forEach((h) => {
        if (/Gợi ý Hôm nay \(\d+ món AI\)/.test(h.textContent))
          h.textContent = h.textContent.replace(/\(\d+ món AI\)/, "(" + items.length + " món AI)");
      });
      cards.forEach((node, i) => {
        const a = items[i];
        if (!a) {
          // Keep the design's 2-column slot; an empty grid cell would change the layout.
          emptySlot(node, "Chưa có thêm món phù hợp");
          return;
        }
        img($("img", node), a.img_key);
        demoPillAfter($('b,[class*="font-extrabold"]', node), a);
        $$('[onclick*="M2-S04"]', node).forEach((n) =>
          click(n, `P2.dish('${J(a.dish_id)}')`),
        );
        const heart = $("span.absolute", node);
        if (heart) click(heart, `event.stopPropagation();P2.save('${J(a.dish_id)}')`);
      });
      const third = $('[onclick*="M4-S03"]', root);
      if (third) {
        const a = items[2];
        if (!a) emptySlot(third, "Chưa có gợi ý thứ ba");
        else {
          img($("img", third), a.img_key);
          click(third, `P2.dish('${J(a.dish_id)}','M4-S01')`);
        }
      }
      text(
        $("div.text-lg > span", root),
        state.cache.profile?.data?.name || "Bạn",
      );
    }
    if (["M2-S01", "M2-S02", "M2-S08"].includes(id)) {
      const items = d.items || [];
      if (id === "M2-S01") {
        const featured = $('[onclick*="M2-S04"]', root),
          small = $(".grid.grid-cols-2", root),
          tpl = small?.firstElementChild?.cloneNode(true);
        bindMealChips(root, true);
        if (!items.length) {
          if (!state.meal) return stateHtml(id, "empty");
          // Keep the header and chips so another meal (or none) can be picked.
          const box = document.createElement("div");
          box.innerHTML = stateHtml(id, "empty", true);
          featured?.replaceWith(box);
          if (small) small.innerHTML = "";
          return root.outerHTML;
        }
        cardFill(featured, items[0]);
        text($("b.text-sm", featured), items[0].name);
        text($('b[class*="D97736"]', featured), money(items[0].ref_price));
        if (small && tpl)
          rows(small, tpl, items.slice(1), (n, a) => {
            cardFill(n, a);
            text(
              $("div.text-\\[10px\\]", n),
              money(a.ref_price) + " · " + a.calories + " kcal",
            );
          });
        moreButton(small || featured, id, d);
      }
      if (id === "M2-S02") {
        const bar = root.children[1];
        bar.innerHTML = `<form onsubmit="event.preventDefault();P2.search(this.query.value)" class="flex gap-2 w-full"><label for="p2-search" class="sr-only">Tìm món</label><input id="p2-search" name="query" value="${H(state.query)}" class="bg-transparent min-w-0 flex-1" placeholder="Tìm món, nguyên liệu…"><button class="font-extrabold">Tìm</button></form>`;
        // Original filter chips stay in place. On: each toggles its GET /dishes parameter
        // (✓ only while applied). Off: marked "sắp có" (no ✓: nothing is applied).
        const chipRow = root.children[2];
        if (chipRow)
          $$(":scope > span", chipRow).forEach((chip) => {
            if (FEATURES.searchFilters && bindChip(chip, SEARCH_CHIPS, state.searchChips, "searchChip")) return;
            chip.textContent = chipLabel(chip.textContent) + SOON;
            soon(chip, "Bộ lọc tìm kiếm chưa hoạt động.");
          });
        const tpl = $('[onclick*="M2-S04"]', root);
        if (tpl) {
          const holder = document.createElement("div");
          holder.className = "space-y-2";
          tpl.replaceWith(holder);
          if (!items.length) holder.innerHTML = stateHtml(id, "empty", true);
          else
            rows(holder, tpl, items, (n, a) => {
              cardFill(n, a);
              text($(".font-extrabold.text-sm", n), a.name);
              text($(".text-\\[10px\\]", n), a.calories + " kcal");
              text($('[class*="D97736"]', n), money(a.ref_price));
            });
          if (items.length) moreButton(holder, id, d);
        }
      }
      if (id === "M2-S08") {
        const grid = $(".grid", root),
          tpl = grid.firstElementChild.cloneNode(true);
        if (!items.length)
          // sweep-core: "Chưa có kết quả phù hợp" read like a failed search; say what is empty and where to save.
          grid.outerHTML = `<div class="p-5 rounded-3xl bg-[#F8FAFC] border border-[#E2E8F0] text-center space-y-3" role="status">${K.mascotSVG("mam", "w-20 h-24 mx-auto")}<div class="font-extrabold">Chưa lưu món nào</div><p class="text-[#64748B]">Bấm 🔖 hoặc ♡ ở trang món để lưu vào đây.</p><button type="button" onclick="goScreen('M2-S01')" class="w-full py-3 rounded-full bg-[#FBBF24] text-[#0F172A] font-extrabold">Khám phá món</button></div>`;
        else
          rows(grid, tpl, items, (n, a) => {
            cardFill(n, a);
            text($(".font-extrabold", n), a.name);
            // The design's collection chip ("6 món"): the user's real collection that holds
            // this dish and its dish_count from GET /me/collections (flag off: "sắp có").
            $$("span", n).forEach((x) => {
              if (!/món/.test(x.textContent)) return;
              if (!FEATURES.collections) {
                text(x, "Bộ sưu tập" + SOON);
                return soon(x, "Nhóm món theo bộ sưu tập chưa mở.");
              }
              const chip = collectionChip(d.collections, a.id) || { text: "Đã lưu", title: "Món đã lưu" };
              text(x, chip.text);
              x.title = chip.title;
              Object.assign(x.style, { display: "inline-block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" });
            });
          });
      }
    }
    if (id === "M2-S03") {
      // Only the three region cards; the header's buttons are not region cards.
      // A fourth card for the dishes of every region (toan_quoc), copied from the last
      // original card; the three original cards stay as they are.
      const cards = $$('[onclick*="M2-S04"]', root);
      if (cards.length === REGIONS.length && Number.isInteger(d.counts?.toan_quoc)) {
        const extra = cards[cards.length - 1].cloneNode(true);
        text($("b", extra), "Món Phổ Biến Toàn Quốc");
        if (d.cover?.toan_quoc) img($("img", extra), d.cover.toan_quoc);
        extra.dataset.region = "toan_quoc";
        cards[cards.length - 1].after(extra);
      }
      $$('[onclick*="M2-S04"]', root).forEach((n, i) => {
        const reg = REGION_CARDS[i];
        // The original stylesheet shrinks img[data-img="034"] to the 36px logo; keep the photo.
        const pic = $('img[data-img="034"]', n);
        if (pic) img(pic, "034");
        const overlay=$(".absolute.inset-0",n);if(overlay)overlay.style.backgroundColor="rgba(0,0,0,0.7)";
        click(n, `P2.region('${reg}')`);
        const pill = $("span", n);
        text(pill, (d.counts?.[reg] ?? 0) + " món");
      });
    }
    if (/^M2-S0[4-7]$/.test(id) || id === "M3-S02") {
      const title = $("h3", root);
      text(title, d.name);
      demoPillAfter(title, d);
      allergyBanner(root, d);
      const hero = $("img", root);
      img(hero, d.img_key);
      if (id === "M2-S04") {
        text(
          $("p.text-\\[11px\\]", root),
          d.description || "Chưa có mô tả món.",
        );
        const heroBadges = $$(".absolute.bottom-7 > span > span", root);
        // <recipes-cooking> Total time = the recipe's critical path (recipe_time_min) when there is one.
        const totalMin = d.recipe_time_min ?? d.prep_minutes;
        text(heroBadges[0], d.has_recipe === false ? "Chưa có công thức" : (totalMin ?? "—") + " phút");
        text(heroBadges[1], d.difficulty || "Chưa rõ độ khó");
        const meta = $(".grid-cols-3", root);
        if (meta) {
          meta.children[0].innerHTML = `<div><b>${H(totalMin || "—")} phút</b><div class="text-[9px] text-[#64748B]">${d.recipe_time_min != null ? "Tổng thời gian" : "Thời gian nấu"}</div></div>`;
          text(
            $(".font-extrabold", meta.children[2]),
            (d.scaled_calories_total ?? d.calories ?? "—") + " kcal",
          );
        }
        const ingredients = $(".grid-cols-4", root);
        if (ingredients) {
          const tpl = ingredients.firstElementChild.cloneNode(true);
          rows(
            ingredients,
            tpl,
            (d.scaled_ingredients || []).slice(0, 4),
            (n, a) => {
              img($("img", n), a.img_key, "ing");
              text($(".font-extrabold", n), a.name);
              text($(".text-\\[9px\\]", n), qty(a));
            },
          );
        }
        const step = $('[onclick*="M2-S07"].cursor-pointer', root);
        if (step) {
          const a = (d.steps || [])[0];
          if (a) {
            text($(".flex-1 .font-extrabold", step), a.title);
            text($("p", step), a.text);
            img($("img", step), d.img_key);
            const duration = $(".flex-1 > span", step);
            if (duration) duration.textContent = (a.duration_min ?? "—") + " phút";
          } else step.innerHTML = "<p>Chưa có công thức cho món này.</p>";
        }
        $$("button", root).forEach((b) => {
          if (
            (b.getAttribute("onclick") || "").includes("M2-S08") || b.innerHTML.includes("bookmark") ||
            b.querySelector("svg")?.outerHTML.includes("M19 21l-7")
          )
            click(b, `P2.save('${J(d.id)}')`);
        });
        const heart = $("button.hover\\:text-\\[\\#EF4444\\]", root);
        if (heart) click(heart, `P2.save('${J(d.id)}')`);
      }
      if (id === "M2-S05") {
        const tip=$(".bg-\\[\\#DCFCE7\\]",root);
        if(tip){text($(".font-extrabold",tip),d.name);text($(".text-\\[\\#334155\\]",tip),d.description||"");}
        text($(".text-2xl", root), d.calories ?? "—");
        const vals = $$(".grid-cols-3 b", root);
        [d.macros?.carbs, d.macros?.protein, d.macros?.fat].forEach((v, i) =>
          text(vals[i], v == null ? "Chưa rõ" : v + "g"),
        );
        const macro = $(".text-\\[9px\\].font-bold", root);
        // sweep-core: the ring is 112px; the long note overflowed it. Short note inside, full one below.
        text(macro, "ước tính");
        const ring = macro?.parentElement;
        if (ring && !$("[data-macro-note]", root)) ring.insertAdjacentHTML("afterend", '<p data-macro-note class="text-[10px] text-[#64748B]">Kcal mỗi phần, ước tính theo dữ liệu món (không phải đo thực tế).</p>');
        const unit = ring && $("span", ring);
        if (unit && /Kcal \/ Tô/.test(unit.textContent)) text(unit, "Kcal / phần");
      }
      if ((id === "M2-S06" || id === "M2-S07") && window.TOV_COOK && d.recipe) {
        window.TOV_COOK.bind(id, root, d, cookHelpers());
      } else if (id === "M2-S06") {
        const grid = $(".grid-cols-2", root),
          tpl = grid.firstElementChild.cloneNode(true);
        rows(grid, tpl, d.scaled_ingredients || [], (n, a) => {
          img($("img", n), a.img_key, "ing");
          text($("b", n), a.name);
          text($(".font-extrabold", n), qty(a));
        });
        // No market cost recorded (demo catalogue rows): say so instead of "0đ".
        text($("b", root), d.market_cost_base == null ? "Chưa có giá đi chợ" : money(d.scaled_market_cost_vnd));
      }
      else if (id === "M2-S07") {
        const holder = root.children[2],
          first = holder.firstElementChild.cloneNode(true),
          other = (holder.children[1] || holder.firstElementChild).cloneNode(true);
        holder.innerHTML = "";
        (d.steps || []).forEach((a, i) => {
          const n = (i === 0 ? first : other).cloneNode(true);
          text(n.firstElementChild, i + 1);
          text($(".flex-1 > .font-extrabold", n), a.title);
          text($(".flex-1 > p", n), a.text);
          img($("img", n), d.img_key);
          $$(".flex-1 span", n).forEach((x) => {
            if (x.textContent.includes("Đang đếm"))
              text(x, "⏱️ " + (a.duration_min || 0) + " phút");
          });
          holder.append(n);
        });
        click(root.lastElementChild, `P2.feedback('eaten')`);
      }
      if (id === "M3-S02") {
        const why = whyText(d);
        const photo = $("img", root)?.parentElement;
        text($("b", photo), d.name);
        text($('b[class*="D97736"]', photo), money(why.price));
        const bubble = $(".rounded-bl-sm", root);
        text($(".font-extrabold", bubble), why.title);
        text($(".text-\\[\\#334155\\]", bubble), why.message);
        // All three original chips stay; weather is "sắp có" until the provider hook returns data.
        const pills = $$(".flex-wrap > span", photo);
        pills.forEach((n, i) => text(n, why.pills[i] ?? n.textContent));
        if (!why.weather.live) soon(pills[0], "Chưa lấy được thời tiết thật cho vị trí của bạn; chip sẽ hiện khi có số đo.");
        else pills[0].title = "Nguồn: " + (d.live_weather.source || "nhà cung cấp thời tiết");
        weatherCredit(pills[0], why.weather.live ? d.live_weather : null, "self-center text-[10px] underline text-[#64748B]");
        const [go, cook] = $$(".grid-cols-2 > button", root);
        if (go) {
          text(go, why.place ? "🛵 Đi ăn" + (meters(why.place.distance_m) ? " (" + meters(why.place.distance_m) + ")" : "") : "🛵 Tìm quán");
          click(go, why.place ? `P2.place('${J(why.place.place_id)}')` : "goScreen('M4-S01')");
        }
        if (cook) {
          text(cook, "👩‍🍳 Tự nấu" + (d.prep_minutes ? " (" + d.prep_minutes + "p)" : ""));
          click(cook, `P2.dish('${J(d.id)}')`);
        }
      }
    }
    if (id === "M3-S05") {
      text($(".pb-1 .text-center > div:last-child", root), chatSubtitle(state.chatIntent));
      const header = root.firstElementChild;
      if (!state.chat.length)
        return `<div class="p-4 space-y-3.5 bg-white text-[#0F172A] text-xs">${header.outerHTML}${stateHtml(id, "empty", true)}</div>`;
      // The three design cards show the real options; a missing one stays as an empty slot.
      [...root.children].slice(1).forEach((n, i) => {
        const o = state.chat[i];
        if (!o) {
          emptySlot(n, "Chưa có thêm phương án");
          text($(".flex.justify-between > span", n), "Phương án " + (i + 1));
          text($(".flex.justify-between > b", n), "—");
          text($("div.text-\\[10px\\]", n), "Chưa có dữ liệu");
          return;
        }
        const c = chatOptionCard(o, i);
        img($("img", n), o.img_key);
        text($(".flex.justify-between > span", n), c.pill);
        text($(".flex.justify-between > b", n), c.total);
        text($("div.font-extrabold", n), c.name);
        text($("div.text-\\[10px\\]", n), c.detail);
        // sweep-core: demo catalogue dish (is_demo) or one of the 8 demo places (docs/DEMO_CATALOG.md)
        // → the "Dữ liệu demo" pill next to the name.
        $$("[data-demo-pill]", n).forEach((x) => x.remove());
        if (window.MAM_CHAT_CORE?.isDemoOption ? window.MAM_CHAT_CORE.isDemoOption(o) : o.is_demo === true) demoPillAfter($("div.font-extrabold", n), { is_demo: true });
        click(n, o.place?.place_id
          ? `P2.dish('${J(o.dish_id)}','M4-S03');P2.place('${J(o.place.place_id)}')`
          : `P2.dish('${J(o.dish_id)}','M2-S06')`);
      });
    }
    // <mam-chat> M3-S04 is the chat thread (ui-design/src/mam_chat.js): source pill per answer,
    // quick replies under the latest answer, option cards inside Măm's bubble.
    if (id === "M3-S04" || id === "M3-S05") {
      const list = $$(".space-y-2", root).find(
        (n) => n.querySelectorAll(':scope > [onclick*="M2-S04"]').length >= 2,
      );
      if (list) {
        const tpl = list.firstElementChild.cloneNode(true);
        if (!state.chat.length)
          list.innerHTML =
            '<p class="p-3 text-[#64748B]">Chưa có đề xuất. Hãy hỏi Măm về bữa ăn của bạn.</p>';
        else
          rows(list, tpl, state.chat, (n, a) => {
            cardFill(n, a);
            text($(".font-extrabold", n), a.dish_name || a.name);
            // <mam-ai> Pills and the info line come from the option (tags, Tài trợ, prep, place,
            // total); the design sample ("Healthy", "20 phút · 2 người · 45.000đ") never stays.
            const pills = $(".flex.gap-1", n), info = $("div.text-\\[10px\\]", n);
            if (pills) pills.innerHTML = [...(a.is_sponsored ? [K.tagPill("Tài trợ", "orange")] : []),
              ...(a.tags || []).slice(0, a.is_sponsored ? 1 : 2).map((t, i) => K.tagPill(H(t), i ? "blue" : "yellow"))].join("");
            if (info) info.innerHTML = (Number.isFinite(a.prep_minutes) && a.prep_minutes > 0 && !a.place
              ? `<span class="inline-flex items-center gap-0.5">${K.icon("clock", "w-3 h-3")} ${a.prep_minutes} phút</span>` : "")
              + `<span class="truncate">${a.place ? H(a.place.place_name) + (meters(a.place.distance_m) ? " · " + meters(a.place.distance_m) : "") : "Tự nấu"}`
              + (a.estimated_group_cost_vnd > 0 ? " · Tổng ~" + money(a.estimated_group_cost_vnd) : "") + "</span>";
            if (a.place?.place_id) click(n, `P2.dish('${J(a.dish_id)}','M4-S03');P2.place('${J(a.place.place_id)}')`);
            // </mam-ai>
          });
      }
    }
    if (id === "M3-S03") {
      const names = (d.candidates || []).map((c) => c.name);
      const labels = wheelLabels(names, state.spin?.name);
      $$("#m3-wheel-svg text", root)
        .filter((t) => t.textContent.trim() !== "QUAY")
        .forEach((t, i) => text(t, labels[i] || ""));
      paintSpinResult(root, names, d.reasons);
    }
    if (id === "M3-S06") {
      // sweep-core: name the dish the feedback is about (it used to ask about "gợi ý hôm nay" with no dish).
      const q = $$("div,p,h3", root).find((n) => /thấy gợi ý hôm nay thế nào/.test(n.textContent) && !n.children.length);
      const at = d?.suggestion?.nearest_place?.place_name;
      if (q && d?.name && !$("[data-fb-ctx]", root))
        q.insertAdjacentHTML("afterend", `<div data-fb-ctx class="mt-1 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#E2E8F0] text-[11px]"><span>🍲 <b>${H(d.name)}</b>${at ? " · " + H(at) : ""}</span></div>`);
      $$("button", root)
        .slice(-3)
        .forEach((b, i) =>
          click(b, `P2.feedback('${["eaten", "liked", "skipped"][i]}')`),
        );
    }
    if (id === "M3-S07") {
      const tpl = root.children[1].cloneNode(true);
      clearAfter(root, 1);
      if (!(d.items || []).length)
        root.insertAdjacentHTML(
          "beforeend",
          '<p class="p-4 text-[#64748B]">Chưa có bữa ăn trong lịch sử.</p>',
        );
      else
        (d.items || []).forEach((a) => {
          const n = tpl.cloneNode(true);
          text($(".font-extrabold", n), a.dish_name + (a.price_vnd ? " (" + money(a.price_vnd) + ")" : ""));
          text(
            $(".text-\\[10px\\]", n),
            new Date(a.created_at).toLocaleDateString("vi-VN") +
              (a.place_name ? " · " + a.place_name : "") +
              (a.cooldown_until ? " · Không gợi ý lại đến " + new Date(a.cooldown_until).toLocaleDateString("vi-VN") : ""),
          );
          // <mam-ai> picture and pill come from the entry, not the design sample.
          const pic = $("img", n);
          if (pic) img(pic, a.img_key);
          const pill = n.lastElementChild;
          if (pill && pill.tagName === "SPAN")
            pill.outerHTML = K.tagPill(a.action_label || a.action || "", a.action === "eaten" ? "green" : a.action === "liked" ? "yellow" : "blue");
          root.append(n);
        });
      window.MAM_UI?.historyInsights(root); // habit insights header (mam_ui.js)
    }
    if (/^M4-/.test(id) || /^M5-/.test(id)) bindPlaces(root, id, d.items || []);
    if (/^M1-/.test(id)) bindProfile(root, id, d || {});
    if (/^M9-/.test(id)) return bindAdmin(root, id, d);
    return root.outerHTML;
  }
  function bindProfile(root, id, p) {
    if (id === "M1-S01") {
      // Phone/OTP card stays: no sample number, input and button shown as "sắp có".
      const phone=$("input",root);
      if(phone && !FEATURES.phoneLogin) {
        // Attributes, not properties: this root is serialised to HTML.
        phone.setAttribute("value",""); phone.setAttribute("placeholder","Số điện thoại"); phone.setAttribute("disabled","");
        const card=phone.closest(".space-y-3");
        const send=card && $("button",card);
        if(send){ text($("span",send)||send,"Nhận mã xác thực OTP"+SOON); soon(send,"Đăng nhập bằng SMS chưa mở."); }
      }
      $$("button",root).forEach(b=>{
        const label=b.textContent.trim();
        if(label==="Zalo" || label==="Apple") {
          if(!FEATURES[label==="Zalo"?"zaloLogin":"appleLogin"]) { b.textContent=label+" · Sắp có"; soon(b,"Đăng nhập "+label+" chưa mở."); }
        }
        else if(label==="Google") {
          b.disabled=!(state.google?.enabled && state.google?.ready);
          b.textContent=state.google?.enabled?"Google":"Google · Sắp có";
          click(b,"P2.google()");
        }
      });
    }
    const choices = (holder, values, key, multi = false) => {
      if (!holder) return;
      // The original marks a chosen card with its own pill; reuse that pill
      // for the cards the saved profile actually selects.
      const isPill = (s) => /Đã chọn|Đang chọn|🚫|^\+$/.test(s.textContent.trim());
      const samplePill = $$("span", holder).find(isPill);
      const pillHtml = samplePill ? samplePill.outerHTML : "";
      [...holder.children].forEach((n, i) => {
        const value = values[i];
        const pillParent = $$("span", n).find(isPill)?.parentElement;
        n.querySelectorAll("span").forEach((s) => {
          if (isPill(s)) s.remove();
        });
        const has = (v) => (Array.isArray(v) ? v.every((x) => (p[key] || []).includes(x)) : (p[key] || []).includes(v));
        const chosen = multi ? has(value) : p[key] === value;
        if (chosen && pillHtml && !/🚫|^\+$/.test(samplePill.textContent.trim()))
          (pillParent || $(".justify-between", n) || n).setAttribute("data-p2-pill", "1");
        n.innerHTML = n.innerHTML.replace(/ ✓/g, "");
        const slot = n.matches("[data-p2-pill]") ? n : $("[data-p2-pill]", n);
        if (slot) { slot.removeAttribute("data-p2-pill"); slot.insertAdjacentHTML("beforeend", pillHtml); }
        click(n, `P2.choose('${key}',${JSON.stringify(value)},${multi})`);
        n.setAttribute("aria-pressed", String(chosen));
        n.style.border =
          n.getAttribute("aria-pressed") === "true"
            ? "2px solid #FBBF24"
            : "1px solid #E2E8F0";
      });
    };
    if (id === "M1-S03")
      choices(root.children[2], ["bac", "trung", "nam"], "regions", true);
    if (id === "M1-S04") choices(root.children[2], [0, 1, 2, 3], "spice_level");
    if (id === "M1-S05") {
      // <profile> "Sữa / Lactose" is the catalogue tag "dairy" (was "milk": the server refused it).
      // "Tôm / Hải sản" covers shrimp + shellfish; three more tags the filter knows get their own tile.
      const grid = $(".grid-cols-2", root);
      const tpl = grid?.lastElementChild;
      if (tpl) [["Cua / Mực / Sò", "🦀"], ["Cá / Nước mắm", "🐟"], ["Mắm tôm / Mắm ruốc", "🦐"]].forEach(([label]) => {
        const n = tpl.cloneNode(true);
        text($("span", n), label);
        grid.append(n);
      });
      // profile2: this step edits the user's own allergies; household members' are added on top (server).
      if (!Array.isArray(p.self_allergies)) p.self_allergies = [...(p.hard_allergies || [])];
      choices(
        grid,
        [["shrimp", "shellfish"], "peanut", "dairy", "gluten", "egg", "soy", "shellfish", "fish", "shrimp_paste"],
        "self_allergies",
        true,
      );
      // The design paints its first two sample cards pink as if chosen: colour follows the saved value instead.
      [...(grid?.children || [])].forEach((n) => { const on = n.getAttribute("aria-pressed") === "true"; n.style.background = on ? "#FFE4E6" : "#F8FAFC"; n.style.color = on ? "#BE123C" : "#0F172A"; });
      const hh = (p.household || []).filter((m) => m.eats_with !== false && (m.allergies || []).length);
      grid?.insertAdjacentHTML("afterend", '<p data-prof-note class="text-[10px] text-[#64748B]">Áp dụng ngay sau khi lưu cho Hôm nay, Măm, Vòng quay, Thực đơn tuần, Tủ lạnh và Khám phá. Dị ứng là <b>dữ liệu sức khỏe (dữ liệu cá nhân nhạy cảm)</b>: chỉ dùng để lọc món, không chia sẻ.</p>'
        + (hh.length ? `<p data-prof-hh-note class="text-[10px] text-[#BE123C]">Cộng thêm dị ứng của người ăn chung: ${H(hh.map((m) => m.name).join(", "))} (sửa ở Hồ sơ → Hộ ăn).</p>` : ""));
    }
    if (id === "M1-S06")
      choices(
        $(".grid-cols-3", root),
        [
          "balanced",
          "vegetarian",
          "eat_clean",
          "high_protein",
          "low_fat",
          "low_carb",
        ],
        "diet_mode",
      );
    if (id === "M1-S06")
      $(".grid-cols-3", root)?.insertAdjacentHTML("afterend", '<p data-prof-note class="text-[10px] text-[#64748B]">Ăn chay: chỉ gợi ý món chay. Eat Clean / Ít dầu mỡ: ưu tiên món ≤ 500 kcal (khi món có số calo). Giàu đạm / Low Carb: chỉ lưu vào hồ sơ, chưa đủ dữ liệu dinh dưỡng để lọc.</p>');
    if (id === "M1-S07") {
      const holder = root.children[2],
        chosen = budgetIndex(p);
      [...holder.children].forEach((n, i) => {
        click(n, `P2.budget(${i})`);
        n.style.border = i === chosen ? "2px solid #FBBF24" : "1px solid #E2E8F0";
        n.setAttribute("aria-pressed", String(i === chosen));
        // The design's "✓" follows the saved range instead of sitting on one card.
        const title = $("b", n);
        if (title) text(title, title.textContent.replace(/\s*✓\s*$/, "") + (i === chosen ? " ✓" : ""));
      });
    }
    const next = {
      "M1-S03": "M1-S04",
      "M1-S04": "M1-S05",
      "M1-S05": "M1-S06",
      "M1-S06": "M1-S07",
      "M1-S07": "M1-S08",
    }[id];
    if (next) {
      click(root.lastElementChild, `P2.saveProfile('${next}')`);
      root.insertAdjacentHTML("beforeend", '<button type="button" data-prof-save-back onclick="P2.saveProfile(\'M1-S09\')" class="w-full py-2 rounded-full bg-white border border-[#E2E8F0] text-[#334155] font-bold">Lưu & về Hồ sơ</button>');
    }
    if (id === "M1-S03") { const b = $('[onclick*="M1-S02"]', root); if (b) b.setAttribute("onclick", "goScreen('M1-S09')"); }
    if (id === "M1-S08") {
      const buttons = $$("button", root).filter((b) =>
        (b.getAttribute("onclick") || "").includes("M3-S01"),
      );
      click(buttons[0], "P2.locate()");
      // The two original area rows are the templates: amber = chosen, grey = other.
      const chosen = buttons[1], other = buttons[2], holder = chosen?.parentElement;
      if (holder && other) {
        const areas = state.cache.areas;
        const tplOn = chosen.cloneNode(true), tplOff = other.cloneNode(true);
        chosen.remove();
        other.remove();
        const row = (tpl, label, mark, code) => {
          const n = tpl.cloneNode(true);
          const [name, end] = $$("span", n);
          text(name, label);
          text(end, mark);
          click(n, code);
          holder.append(n);
          return n;
        };
        if (areas?.status !== "success") {
          const msg = document.createElement("p");
          msg.className = "text-[10px] text-[#64748B]";
          msg.textContent = areas?.status === "error" ? "Chưa tải được danh sách khu vực." : "Đang tải khu vực có dữ liệu quán…";
          holder.append(msg);
        } else {
          const { list, saved } = areaRows(areas.data.items, p);
          if (saved) row(tplOn, "📍 Vị trí đang lưu", "✓", `P2.saveProfile('${state.fromProfile ? "M1-S09" : "M3-S01"}')`);
          list.forEach((a) => {
            const n = row(a.selected ? tplOn : tplOff, "📍 " + a.name + " · " + a.place_count + " quán", a.selected ? "✓" : "→", `P2.area('${J(a.id)}')`);
            n.setAttribute("aria-pressed", String(a.selected));
          });
          // The original second city row stays. It opens once /areas returns an area there.
          const city = $("span", tplOff)?.textContent.replace(/^📍\s*/, "").split(",")[0].replace(/^TP\.\s*/, "").trim();
          if (city && !list.some((a) => a.name.includes(city))) {
            const n = row(tplOff, $("span", tplOff).textContent + SOON, "", "");
            n.removeAttribute("onclick");
            soon(n, "Khu vực này chưa có dữ liệu quán.");
          }
          if (!list.length) {
            const msg = document.createElement("p");
            msg.className = "text-[10px] text-[#64748B]";
            msg.textContent = "Chưa có khu vực nào có quán đã xác minh.";
            holder.append(msg);
          }
        }
      }
    }
    if (id === "M1-S09") {
      text($(".text-base.font-extrabold", root), p.name || "Bạn");
      const summary = $(".text-\\[10px\\].text-gray-300", root);
      text(
        summary,
        "Ngân sách " + money(p.budget_min) + " – " + money(p.budget_max),
      );
      const tags = $$(".grid-cols-2 b", root);
      text(tags[0], (p.hard_allergies || []).map(v => ({shrimp:"Tôm",shellfish:"Cua/mực/sò",peanut:"Đậu phộng",dairy:"Sữa",milk:"Sữa",gluten:"Gluten",egg:"Trứng",soy:"Đậu nành",fish:"Cá/nước mắm",shrimp_paste:"Mắm tôm/ruốc"})[v] || v).join(", ") || "Chưa chọn dị ứng");
      text(tags[1], "Mức cay " + p.spice_level + " · " + ({balanced:"Cân bằng",vegetarian:"Ăn chay",vegan:"Thuần chay",eat_clean:"Ăn sạch",high_protein:"Giàu đạm",low_fat:"Ít béo",low_carb:"Ít tinh bột"}[p.diet_mode] || "Chưa chọn chế độ"));
      $$(".grid-cols-2 > div", root).forEach((n, i) => { if (i < 2) { n.setAttribute("onclick", `goScreen('${i ? "M1-S06" : "M1-S05"}')`); n.setAttribute("role", "button"); n.setAttribute("tabindex", "0"); n.setAttribute("aria-label", i ? "Sửa độ cay & chế độ ăn" : "Sửa dị ứng"); n.style.cursor = "pointer"; } });
      const banner = $(".bg-\\[\\#18181B\\] span", root);
      if (banner && banner.textContent.includes("94%"))
        text(banner, "Khẩu vị đã lưu");
      const card=$(".bg-\\[\\#18181B\\]",root);
      if(card) { click(card,"goScreen('M1-S03')");card.setAttribute("aria-label","Chỉnh sửa khẩu vị"); }
      window.PROFILE_UI?.s09(root, p); // avatar, taste rows, stats, shortcuts, logout (profile_ui.js)
    }
    if (id === "M1-S10") {
      // The original status pill becomes the switch itself: same pill, real saved value.
      const consentRow = $$(".flex.justify-between", root).find((n) => /Đồng ý cá nhân hóa/.test(n.textContent));
      const pill = consentRow?.lastElementChild;
      if (pill) {
        const on = p.pdpd_consent === true;
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "switch");
        b.setAttribute("aria-checked", String(on));
        b.setAttribute("aria-label", "Đồng ý cá nhân hóa bằng AI");
        b.className = pill.className.replace(/bg-\[#DCFCE7\] text-\[#15803D\]/, on ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#F1F5F9] text-[#475569]");
        b.textContent = on ? "Đang bật" : "Đang tắt";
        click(b, `P2.consent(${!on})`);
        pill.replaceWith(b);
      }
      const download = $$("span", root).find(
        (n) => n.textContent.trim() === "Tải về",
      );
      if (download)
        download.outerHTML =
          '<button onclick="P2.exportData()" class="font-bold text-[#1D4ED8]">Tải về</button>';
      click(root.lastElementChild, "PROFILE_UI.askDelete()");
      window.MAM_UI?.memoryRows(root);
      window.PROFILE_UI?.s10(root, p); // account row, consent wording, logout, delete confirmation (profile_ui.js) // "Măm nhớ gì về tôi" + "Xoá trí nhớ" (mam_ui.js)
      // Meal reminders (M8): the original row shows the saved schedule from M8-S04's API;
      // "Sửa →" opens M8-S04. With the flag off the row stays, marked "sắp có".
      if (!FEATURES.mealReminders)
        $$('[onclick*="M8-"]', root).forEach((n) => {
          text(n, "Sắp có");
          soon(n, "Lịch nhắc bữa ăn chưa mở trong bản này.");
        });
      else {
        const edit = $('[onclick*="M8-S04"]', root);
        const row = edit?.parentElement, title = row && $("b", row), sub = row && $(".text-\\[10px\\]", row);
        const sch = state.cache.mealSchedule;
        if (title && sub) {
          if (sch?.status === "success") {
            const m = reminderCopy(sch.data);
            text(title, m.title); text(sub, m.sub);
          } else {
            text(title, "Lịch nhắc bữa ăn");
            text(sub, sch?.status === "error" ? "Chưa tải được lịch nhắc." : "Đang tải lịch nhắc…");
          }
        }
      }
    }
  }
  // <m5-confirm>
  // M5-S05 names only the meal the user really chose (from the redirect record or the
  // catalogue already loaded); with no order it says so instead of showing a sample dish.
  function confirmCopy(order) {
    // A call or route to a place with no dish chosen: the visit is recorded, but there is
    // no meal to mark as eaten (the server refuses confirm-eaten without a dish).
    if (order?.id && !order.dish_id)
      return {
        ready: false,
        heading: "Đã ghi nhận lượt liên hệ quán",
        title: "Chưa chọn món để xác nhận",
        text: "Bạn chưa chọn món nào" + (order.place_name ? " ở " + order.place_name : "") + ", nên chưa thể đánh dấu Đã ăn. Hãy chọn món trước khi gọi điện hoặc chỉ đường.",
      };
    if (!order?.dish_id)
      return {
        ready: false,
        heading: "Chưa có lượt đặt món",
        title: "Chưa có món để xác nhận",
        text: "Hãy chọn quán rồi đặt món, gọi điện hoặc chỉ đường. Sau khi thực sự dùng bữa, quay lại đây để đánh dấu Đã ăn.",
      };
    const dish = order.dish_name ? "món " + order.dish_name : "món bạn đã chọn";
    const at = order.place_name ? " tại " + order.place_name : "";
    return {
      ready: true,
      heading: "Liên kết đã sẵn sàng",
      title: "Bạn chưa đặt món trong ứng dụng này",
      text: "Mở dịch vụ bên ngoài để xem giá và xác nhận. Chỉ đánh dấu Đã ăn sau khi bạn thực sự dùng bữa " + dish + at + ". Măm sẽ không gợi ý lại món này trong 3 ngày.",
    };
  }
  // </m5-confirm>
  // Name of a dish already loaded (dish detail, why, today's picks); used by main's M4-S01 header.
  function knownDishName(id) {
    for (const [k, v] of Object.entries(state.cache))
      if (/^(dish|why):/.test(k) && v?.data?.id === id && v.data.name) return v.data.name;
    return (window.appState.liveToday?.items || []).find((a) => a.dish_id === id)?.name || null;
  }
  function bindPlaces(root, id, items) {
    const place = items.find((p) => p.id === state.place) || items[0];
    // <core-filters> An empty filtered M4-S01 list keeps the screen (and its chips) so the
    // filter can be turned off again; the list itself shows the empty card.
    if (!place && !(id === "M4-S01" && state.placeChips.length)) {
      clearAfter(root, 1);
      root.insertAdjacentHTML("beforeend", stateHtml(id, "empty", true));
      return;
    }
    if (id === "M4-S01") {
      const tile = $('[onclick*="M4-S03"]', root),
        holder = document.createElement("div");
      holder.className = "space-y-3";
      tile.replaceWith(holder);
      rows(holder, tile, items, (n, p) => {
        img($("img", n), p.img_key);
        text($(".font-extrabold", n), p.name);
        text($(".text-\\[10px\\]", n), placeLine(p));
        // Price of this dish's own menu row, named, so a combo is not read as a single bowl.
        text($('[class*="D97736"]', n), placesAll() ? cheapestLine(p.menu) : menuPrice(p.menu, selected()));
        click(n, `P2.place('${J(p.id)}')`);
      });
      // Which list this is: every place nearby, or only those selling the chosen dish
      // (with a link back to every place).
      const dishName = !placesAll() && (knownDishName(selected()) || "món đã chọn");
      holder.insertAdjacentHTML(
        "beforebegin",
        placesAll()
          ? `<p data-place-scope="all" class="text-[10px] text-[#64748B]">Tất cả quán quanh bạn${items.length ? " · " + items.length + " quán" : ""}</p>`
          : `<p data-place-scope="dish" class="text-[10px] text-[#64748B]">Quán có bán ${H(dishName)} · <button type="button" onclick="P2.allPlaces()" class="font-extrabold text-[#16A34A] underline">Xem tất cả quán</button></p>`,
      );
      if (!items.length) holder.innerHTML = stateHtml(id, "empty", true);
      const note = FEATURES.placeFilters && state.placeChips.length ? placeFilterNote(state.cache[config(id)[0]]?.data) : "";
      if (note) holder.insertAdjacentHTML("afterend", `<p data-place-filter-note role="status" class="text-[10px] text-[#64748B]">${H(note)}</p>`);
      const openChip = $(".overflow-x-auto > span", root);
      if (openChip) openChip.textContent = openChipText(items);
      // Longer real labels must not wrap: the original row scrolls sideways.
      $$(".overflow-x-auto > span", root).forEach((chip) => (chip.style.whiteSpace = "nowrap"));
      // The other original chips toggle a GET /places filter (✓ while applied); with the
      // flag off they stay in place, marked "sắp có".
      $$(".overflow-x-auto > span", root).slice(1).forEach((chip) => {
        if (FEATURES.placeFilters && bindChip(chip, PLACE_CHIPS, state.placeChips, "placeChip")) return;
        if (!chip.textContent.includes(SOON)) chip.textContent += SOON;
        soon(chip, "Bộ lọc này chưa hoạt động.");
      });
    }
    if (id === "M4-S02") {
      const pins = $$("button.absolute", root);
      pins.forEach((n, i) => {
        if (!items[i]) n.remove();
        else {
          text(
            n,
            items[i].name + " · " + Math.round(items[i].distance_m) + "m",
          );
          click(n, `P2.place('${J(items[i].id)}')`);
          // <m7-live> real coordinates for the live map (the pin keeps its slot if the map fails)
          if (hasCoords(items[i])) Object.assign(n.dataset, { mapPin: "", lat: items[i].lat, lng: items[i].lng });
        }
      });
      // <m7-live> Every other real place with coordinates gets a pin in the original white
      // pin style; these exist only on the live map (dropped again if the map falls back).
      const frame = pins[0]?.parentElement;
      const spec = FEATURES.liveMap && frame && mapSpec(state.cache[placesKey()]?.data?.center, items);
      if (spec) {
        const tpl = pins[pins.length - 1];
        items.slice(pins.length).filter(hasCoords).forEach((p) => {
          const n = tpl.cloneNode(true);
          text(n, p.name + " · " + Math.round(p.distance_m) + "m");
          click(n, `P2.place('${J(p.id)}')`);
          Object.assign(n.dataset, { mapPin: "", mapExtra: "", lat: p.lat, lng: p.lng });
          frame.append(n);
        });
        frame.dataset.liveMap = JSON.stringify(spec);
      }
      window.MAM_UI?.foodMap(root, frame); // "Bản đồ của tôi" layer (mam_ui.js)
      // The quick card under the map showed sample text ("Cách 400m · Đang mở · 45.000đ").
      const quick = $('.border-2.border-\\[\\#FBBF24\\]', root);
      if (quick) {
        img($("img", quick), place.img_key);
        text($(".font-extrabold", quick), place.name);
        text($(".text-\\[10px\\]", quick), placeLine(place) + " · " + (placesAll() ? cheapestLine(place.menu) : menuPrice(place.menu, selected())).split(" · ")[0]);
        click(quick, `P2.place('${J(place.id)}')`);
      }
      const note = document.createElement("p");
      note.className = "text-[10px] text-[#64748B]";
      note.textContent =
        "Nền bản đồ minh họa. Chọn chỉ đường để mở vị trí thật trên bản đồ.";
      // <m7-live> the same note line, worded for whichever state the frame ends in.
      Object.assign(note.dataset, {
        mapNote: "",
        fallback: note.textContent,
        live: "Bản đồ OpenStreetMap. Ghim là quán thật có tọa độ trong dữ liệu; chấm xanh là vị trí bạn đã lưu.",
        liveNoCenter: "Bản đồ OpenStreetMap. Ghim là quán thật có tọa độ trong dữ liệu. Chọn khu vực hoặc bật định vị để thấy vị trí của bạn.",
      });
      root.append(note);
    }
    if (id === "M4-S03") {
      img($("img", root), place.img_key);
      text($("h3", root), place.name);
      text(
        $("p", root),
        place.address + " · " + Math.round(place.distance_m) + "m",
      );
      if (!$("[data-place-ctx]", root)) $("p", root)?.insertAdjacentHTML("afterend", placeCtx(place, { phone: true }));
      const badges = $$(".space-y-2 > .flex span", root);
      text(
        badges[0],
        place.is_currently_open ? "Đang mở theo dữ liệu" : "Hãy gọi xác nhận",
      );
    }
    if (id === "M4-S05") {
      // Original row styles: plain row = available, amber row = not available now.
      const ok = root.children[1].cloneNode(true),
        out = (root.children[2] || root.children[1]).cloneNode(true);
      clearAfter(root, 1);
      (place.menu || []).forEach((m) => {
        // Stock counts: the API has no per-dish portions yet. If a menu row ever carries
        // remaining_portions, the original amber "Sắp hết / Chỉ còn N phần" row is used.
        const low = m.available && Number.isInteger(m.remaining_portions) && m.remaining_portions <= 10;
        const n = (m.available && !low ? ok : out).cloneNode(true);
        text($("b", n), (m.name || m.dish_id) + " (" + money(m.price) + ")");
        text($(".text-\\[10px\\]", n), low ? "Chỉ còn " + m.remaining_portions + " phần · " + hoursNote(place) : hoursNote(place));
        const pill = $(":scope > span", n);
        // "available" is the menu flag entered by admins, not live stock (m6-wording).
        text(pill, low ? "Sắp hết" : m.available ? "● Đang bán" : "Tạm hết");
        if (pill) pill.style.whiteSpace = "nowrap";
        if (m.available) {
          n.setAttribute("onclick", `P2.dish('${J(m.dish_id)}','M5-S01')`);
          n.classList.add("cursor-pointer");
        } else n.setAttribute("aria-disabled", "true");
        root.append(n);
      });
      if (place.allergy_hidden_count > 0) root.insertAdjacentHTML("beforeend", '<p data-allergy-hidden class="text-[11px] text-[#B91C1C]">🚫 Đã ẩn ' + place.allergy_hidden_count + ' món có thành phần anh khai báo dị ứng.</p>');
      if (!(place.menu || []).length)
        root.insertAdjacentHTML("beforeend", "<p>Chưa có thực đơn.</p>");
    }
    if (id === "M4-S04") {
      const tpl = root.children[1].cloneNode(true),
        plain = (root.children[2] || root.children[1]).cloneNode(true);
      clearAfter(root, 1);
      root.insertAdjacentHTML("beforeend", placeCtx(place, { name: true }));
      (place.menu || []).forEach((m, i) => {
        const n = (i === 0 ? tpl : plain).cloneNode(true);
        text($(".font-extrabold", n), m.name || m.dish_id);
        text($('[class*="D97736"]', n), money(m.price));
        click(n, `P2.dish('${J(m.dish_id)}','M5-S01')`);
        if (!m.available) {
          n.setAttribute("aria-disabled", "true");
          n.removeAttribute("onclick");
        }
        root.append(n);
      });
      if (place.allergy_hidden_count > 0) root.insertAdjacentHTML("beforeend", '<p data-allergy-hidden class="text-[11px] text-[#B91C1C]">🚫 Đã ẩn ' + place.allergy_hidden_count + ' món có thành phần anh khai báo dị ứng.</p>');
      if (!(place.menu || []).length)
        root.insertAdjacentHTML("beforeend", "<p>Chưa có thực đơn.</p>");
    }
    if (id === "M4-S06") {
      click(root.lastElementChild, "P2.report()");
      // sweep-core: say which place the report is about.
      if (!$("[data-place-ctx]", root)) root.children[0]?.insertAdjacentHTML("afterend", '<div data-place-ctx class="text-[11px] text-[#475569]">Báo sai cho quán <b>' + H(place.name) + "</b>" + (place.address ? " · " + H(place.address) : "") + "</div>");
    }
    if (id === "M5-S01") {
      // sweep-core: the design picture (652) is a screenshot of another app; show this place's photo
      // (or the neutral "Chưa có ảnh" tile) instead.
      img($("img[data-img]", root), place.img_key);
      const b = $$('[onclick*="M5-S03"]', root)[0];
      if (b)
        text(b, "Chỉ đường đến quán (" + Math.round(place.distance_m) + "m)");
    }
    if (id === "M5-S02") {
      $$('[onclick*="M5-S05"]', root).forEach((n) => {
        const name = $("b", n)?.textContent || "";
        const partner = { GrabFood: "grabfood", ShopeeFood: "shopeefood", beFood: "befood", "Xanh SM Ngon": "xanhsm" }[name] || null;
        if (!partner || !place.links?.[partner] || !FEATURES.orderPartners.includes(partner)) {
          // Row stays in place: no link for this place, or partner not yet allowed by the server.
          text($(".text-\\[10px\\]", n), place.links?.[partner] ? "Đối tác chưa được kết nối" + SOON : "Quán chưa có liên kết" + SOON);
          const tag = $(":scope > span", n);
          if (tag) text(tag, "Sắp có");
          soon(n, "Chưa mở đặt món qua đối tác này.");
        } else {
          click(n, `P2.order('${partner}')`);
          text(
            $(".text-\\[10px\\]", n),
            "Giá và phí giao hàng do đối tác xác nhận",
          );
        }
      });
    }
    if (id === "M5-S03") {
      text($(".text-\\[10px\\]",root.firstElementChild),Math.round(place.distance_m)+"m");
      // <m7-live> The route picture becomes a real map of you + this place (no route is drawn:
      // there is no routing service; the two buttons below open Google Maps for directions).
      const pic = $('img[data-img]', root);
      const spec = FEATURES.liveMap && pic && mapSpec(state.cache[placesKey()]?.data?.center, [place]);
      if (spec) {
        const frame = document.createElement("div");
        frame.className = "relative w-full h-44 rounded-2xl overflow-hidden border border-[#E2E8F0]";
        pic.replaceWith(frame);
        pic.className = "w-full h-full object-cover object-right";
        frame.append(pic);
        const pin = document.createElement("span");
        pin.className = "absolute top-3 left-3 px-3 py-1.5 rounded-full bg-[#18181B] text-[#FBBF24] font-extrabold shadow-lg";
        pin.textContent = "📍 " + place.name;
        Object.assign(pin.dataset, { mapPin: "", mapExtra: "", lat: place.lat, lng: place.lng });
        frame.append(pin);
        frame.dataset.liveMap = JSON.stringify(spec);
      }
      $$("button", root)
        .slice(-2)
        // sweep-core: the second button says "Apple Maps" and now opens Apple Maps (partner apple_maps).
        .forEach((b, i) => click(b, i === 1 ? "P2.order('apple_maps')" : "P2.order('maps')"));
    }
    if (id === "M5-S04") {
      // sweep-core: the header title also carries .text-sm.font-extrabold; name the card itself, so the
      // design sample name ("Phở Gia Truyền Phát Tài") never stays on another place.
      const card = root.children[1];
      text($(".text-sm.font-extrabold", card) || $(".text-sm.font-extrabold", root), place.name);
      img($("img[data-img]", card), place.img_key);
      text($(".font-mono", root), place.phone || "Chưa có số điện thoại");
      const b = root.lastElementChild?.querySelector("button");
      if (b) {
        b.disabled = !place.phone;
        click(b, "P2.call()");
      }
    }
    if (id === "M5-S05") {
      const copy = confirmCopy(state.order);
      // Header title is the last span of the mobileHeader title row; the tip bubble
      // holds the title div then the text div (k.mascotTip).
      text(root.children[0]?.children[1]?.firstElementChild?.lastElementChild, copy.heading);
      const bubble = $(".font-extrabold", root.children[1])?.parentElement;
      if (bubble) {
        text(bubble.children[0], copy.title);
        text(bubble.children[1], copy.text);
      }
      const b = root.lastElementChild;
      if (copy.ready) click(b, "P2.confirmMeal()");
      else soon(b, "Chưa có lượt đặt món, gọi điện hay chỉ đường để xác nhận.");
    }
  }
  // <core-flags> Admin metrics (M10) and ad moderation (M7) for the M9 shell.
  const DEMO_PILL='<span data-demo-pill class="inline-block px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#075985] text-[10px] font-extrabold">Dữ liệu demo</span>';
  const fmtPct=(v)=>v===null||v===undefined?"—":String(v).replace(".",",")+"%";
  const fmtSec=(ms)=>ms===null||ms===undefined?"chưa có dữ liệu":(ms/1000).toFixed(2).replace(".",",")+"s";
  function nluLine(line,M,noMetrics) {
    const head=line.firstElementChild, title=head?.firstElementChild, value=head?.lastElementChild;
    const svg=$("svg",line);
    if(!M) {
      // No figures for this role: same frame, no sample curve.
      text(title,"Độ chính xác NLU tiếng Việt"); text(value,noMetrics); line.style.opacity="0.6";
      if(svg) $$("path,circle",svg).forEach(n=>n.remove());
      return;
    }
    text(title,"Độ chính xác NLU tiếng Việt ("+M.nlu_cases+" câu chuẩn)");
    text(value,fmtPct(M.nlu_accuracy_pct)+" Accuracy");
    line.title=M.ran_at?"Lần chạy benchmark gần nhất: "+new Date(M.ran_at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",hour12:false}):"";
    // Same chart frame; the curve is the stored benchmark runs (oldest → newest).
    if(!svg) return;
    const pts=(M.nlu_history||[]).filter(h=>Number.isFinite(h.accuracy_pct));
    const xy=pts.map((h,i)=>[pts.length>1?Math.round(i*320/(pts.length-1)):320,Math.round(80-h.accuracy_pct*0.7)]);
    const [area,curve]=$$("path",svg);
    $$("circle",svg).forEach(c=>c.remove());
    if(!xy.length) { area?.remove(); curve?.remove(); return; }
    const d="M"+xy.map(p=>p.join(",")).join(" L");
    curve?.setAttribute("d",d);
    if(area) area.setAttribute("d",d+" L"+xy[xy.length-1][0]+",85 L"+xy[0][0]+",85 Z");
    const stroke=curve?.getAttribute("stroke")||"#F59E0B";
    xy.forEach(([x,y],i)=>svg.insertAdjacentHTML("beforeend",'<circle cx="'+x+'" cy="'+y+'" r="4" fill="#FFFFFF" stroke="'+stroke+'" stroke-width="2.5"><title>'+H(fmtPct(pts[i].accuracy_pct))+'</title></circle>'));
  }
  const AD_STATUS={pending_review:["⏳ Chờ duyệt","yellow"],active:["● Đang chạy","green"],paused:["⏸ Tạm dừng","purple"],rejected:["✕ Đã từ chối","rose"],draft:["✎ Bản nháp","blue"]};
  function bindAdsModeration(content,d) {
    const tpl=content.firstElementChild?.cloneNode(true);
    if(!d.ads) {
      content.innerHTML=ADS_ROLES.includes(d.actor_role)?stateHtml("M9-S07","error",true):'<p class="p-4 text-center text-[#64748B]">Vai trò này không kiểm duyệt quảng cáo (cần Ops Admin hoặc Super Admin).</p>';
      return;
    }
    if(!tpl||!d.ads.items.length) { content.innerHTML=stateHtml("M9-S07","empty",true); return; }
    rows(content,tpl,d.ads.items,(n,a)=>{
      img($("img",n),a.img_key);
      const head=$(".flex.items-center.gap-2",n), b=$("b",head), pill=b?.nextElementSibling;
      text(b,"Chiến dịch: "+a.title+(a.price_vnd?" ("+money(a.price_vnd)+")":""));
      if(pill) { pill.outerHTML=K.tagPill(a.ready?"✔ Đạt tiêu chí kiểm duyệt":"✕ Chưa đạt tiêu chí",a.ready?"green":"rose")+" "+K.tagPill((AD_STATUS[a.status]||[a.status])[0],(AD_STATUS[a.status]||[,"blue"])[1]); }
      const line=$(".text-\\[11px\\]",n);
      text(line,[...a.checks.map(c=>(c.ok?"✔ ":"✕ ")+c.label),"✔ Trần hiển thị ≤ "+(d.ads.serving_rules?.max_sponsored_ratio||"1/3")+" slot (áp khi phân phối)"].join(" · "));
      line.insertAdjacentHTML("afterend",'<div class="text-[10px] text-[#94A3B8] mt-0.5">'+H([a.dish_name,a.place_name,a.id].filter(Boolean).join(" · "))+'</div>');
      const btn=$("button",n), safe=J(a.id);
      // Small controls inside the original card: a reason box and the other decisions.
      const wrap=document.createElement("div"); wrap.className="flex flex-wrap items-center gap-2";
      btn.replaceWith(wrap);
      wrap.insertAdjacentHTML("beforeend",'<input data-ad-reason="'+H(a.id)+'" maxlength="200" placeholder="Lý do (bắt buộc khi từ chối/tạm dừng)" aria-label="Lý do kiểm duyệt '+H(a.title)+'" class="px-3 py-2 rounded-full border border-[#E2E8F0] text-[11px] w-56" />');
      // The original approve button stays on every card; it acts only when it can.
      btn.setAttribute("onclick","P2.moderateAd('"+safe+"','active')");
      btn.disabled=a.status==="active"||!a.ready;
      if(a.status==="active") btn.title="Chiến dịch đang chạy.";
      else if(!a.ready) btn.title="Chưa đạt tiêu chí kiểm duyệt: "+a.checks.filter(c=>!c.ok).map(c=>c.label).join("; ");
      if(btn.disabled) btn.style.opacity="0.5";
      wrap.append(btn);
      if(a.status==="pending_review"||a.status==="paused") wrap.insertAdjacentHTML("beforeend",'<button onclick="P2.moderateAd(\''+safe+'\',\'rejected\')" class="px-4 py-2.5 rounded-full bg-white border border-[#FECDD3] text-[#BE123C] font-extrabold">✕ Từ chối</button>');
      if(a.status==="active") wrap.insertAdjacentHTML("beforeend",'<button onclick="P2.moderateAd(\''+safe+'\',\'paused\')" class="px-4 py-2.5 rounded-full bg-white border border-[#E2E8F0] text-[#0F172A] font-extrabold">⏸ Tạm dừng chạy</button>');
    });
    if(d.ads.is_demo) content.insertAdjacentHTML("afterbegin",'<div>'+DEMO_PILL+'</div>');
  }
  function bindAdmin(root, id, d) {
    const workspace=root.lastElementChild, content=workspace.lastElementChild;
    const queue=(d.ocr_queue||[]).filter(a=>a.status==="pending_review");
    const reports=d.user_reports||[];
    $$("aside nav button",root).forEach(b=>{
      const code=b.getAttribute("onclick")||"";
      // Frozen modules (M10, M17) open their design preview (m5-frozen); S08/S09 follow permissions.
      const frozenTarget = (code.match(/goScreen\('((?:M\d+|W)-S\d+)'\)/) || [])[1];
      if (frozenTarget && frozenMode(frozenTarget) === "preview") {
        const label=[...$$("span",b)].reverse().find(x=>!x.children.length);
        // The entry stays as designed; invented counts in its label are dropped here.
        if(label && !label.textContent.includes(SOON)) label.textContent=label.textContent.replace(/\s*\([^)]*\d[^)]*\)/g,"")+SOON;
        b.title=FROZEN_LABEL;
        b.style.opacity="0.75";
        return;
      }
      if (!/M9-S0[1234567]/.test(code) &&
          !(/M9-S08/.test(code) && d.actor_role === "super_admin") &&
          !(/M9-S09/.test(code) && AUDIT_ROLES.includes(d.actor_role))) b.remove();
      if (/M9-S07/.test(code) && !FEATURES.adsModeration) {
        const label=[...$$("span",b)].reverse().find(x=>!x.children.length);
        if(label && !label.textContent.includes(SOON)) label.textContent+=SOON;
        soon(b,"Kiểm duyệt quảng cáo chưa mở (M7 đang đóng băng).");
      }
      const badge=b.lastElementChild;
      if (badge?.tagName==="SPAN" && badge!==b.firstElementChild) {
        if(code.includes("M9-S05")) text(badge,queue.length);
        else if(code.includes("M9-S06")) text(badge,reports.length);
        else if(code.includes("M9-S04")) text(badge,(d.places||[]).filter(p=>!p.is_verified && p.cms?.status!=="archived").length);
        else badge.remove();
      }
      for(const span of $$("span",b)) if(span.children.length===0) span.textContent=span.textContent.replace(/\(542\)/g,"("+(d.total_dishes??0)+")");
    });
    const guard=$("aside > div:last-child > div:last-child",root);
    const M=d.metrics, noMetrics=d.actor_role==="super_admin"?"chưa tải được số đo":"chỉ Super Admin xem được";
    if(guard && !FEATURES.adminMetrics) guard.innerHTML='<b class="text-[#4ADE80] block">Lá Safety Guard</b>Thống kê vi phạm dị ứng'+SOON;
    else if(guard) guard.innerHTML='<b class="text-[#4ADE80] block">Lá Safety Guard</b>'+(M
      ? H(fmtPct(M.allergy_violation_pct))+" vi phạm dị ứng cứng trên "+H(Number(M.audit_items||0).toLocaleString("vi-VN"))+" món gợi ý kiểm thử gần nhất."
      : "Thống kê vi phạm dị ứng: "+H(noMetrics)+".");
    const title=$("h3",workspace);
    if(title) title.textContent=title.textContent.replace(/542 Món/g,(d.total_dishes??0)+" Món").replace(/5 Báo cáo/g,reports.length+" Báo cáo");
    $$("span",workspace.firstElementChild).filter(n=>/LiteLLM/.test(n.textContent)).forEach(n=>{
      // Measured: suggestion_shown latency (M10 events), not an LLM gateway figure.
      if(FEATURES.adminMetrics) { n.textContent="● p95 gợi ý: "+(M?fmtSec(M.p95_ms):noMetrics); n.title="p95 độ trễ gợi ý 7 ngày (sự kiện suggestion_shown)"; return; }
      n.textContent="● Độ trễ AI p95"+SOON; soon(n,"Chưa đo độ trễ AI thật.");
    });
    if(id==="M9-S01") {
      const kpis=workspace.children[1];
      [...kpis.children].forEach((card,i)=>{
        const value=$(".text-base > span",card);
        text(value,[d.total_dishes??0,d.total_verified_places??0,queue.length,reports.length][i]);
        // Keep the delta slot; numeric sample deltas ("+42 tuần này") have no source yet.
        const delta=value?.nextElementSibling;
        if(delta && /\d/.test(delta.textContent)) text(delta,"Xu hướng"+SOON);
      });
      const chart=content.firstElementChild?.firstElementChild;
      if(chart) {
        const head=chart.firstElementChild;
        text($("span",head),"Thao tác quản trị 7 ngày qua (Audit log)");
        const pill=head.lastElementChild;
        if(pill && pill!==head.firstElementChild && !FEATURES.adminMetrics){text(pill,"Realtime p95"+SOON);soon(pill,"Chưa đo độ trễ thật.");}
        else if(pill && pill!==head.firstElementChild) {
          text(pill,M?"p95 gợi ý 7 ngày · "+fmtSec(M.p95_ms):"p95 · "+noMetrics);
          pill.title=M?(M.latency_samples+" lượt gợi ý đo được"+(M.sla_ms?" · SLA "+fmtSec(M.sla_ms):"")):"";
          if(M?.is_demo) pill.insertAdjacentHTML("beforebegin",DEMO_PILL);
        }
        const [oldBars,line]=[...chart.children].slice(1);
        if(line && !FEATURES.adminMetrics){
          const value=$(".flex.justify-between > :last-child",line)||$("span:last-child",line);
          text(value,"Chưa có số liệu"+SOON);
          soon(line,"Chưa có bộ đo độ chính xác LLM.");
        } else if(line) nluLine(line,M,noMetrics);
        if(!d.activity) {
          // Same slot, honest state: this role cannot read the audit log.
          oldBars?.insertAdjacentHTML("afterend",'<p class="p-4 text-center text-[#64748B]">Vai trò này không xem được audit log.</p>');
          oldBars?.remove();
        } else {
          const bars=activityBars(d.activity);
          oldBars?.insertAdjacentHTML("afterend",K.barChart(bars.map(b=>b.height),bars.map(b=>b.label),"#22C55E",bars.length-1));
          oldBars?.remove(); // replaced in place by the same chart with real counts
          $$(".grid-cols-7 > div",chart).forEach((col,i)=>{
            const v=col.firstElementChild;text(v,bars[i].count);
            col.title=bars[i].day+": "+bars[i].count+" thao tác";
          });
          if(!bars.some(b=>b.count)) line?.insertAdjacentHTML("beforebegin",'<p class="text-[10px] text-[#64748B]">Chưa có thao tác quản trị nào trong 7 ngày qua.</p>');
        }
      }
      const links=$$("[onclick]",content);
      links.forEach(n=>{
        const code=n.getAttribute("onclick")||"";
        if(code.includes("M9-S07")) {
          if(!FEATURES.adsModeration){text($(".text-\\[10px\\]",n),"Chưa mở (M7 đang đóng băng)");soon(n,"Kiểm duyệt quảng cáo chưa mở.");}
          else if(d.ads) text($(".text-\\[10px\\]",n),d.ads.pending_review+" chiến dịch chờ duyệt · "+d.ads.total+" chiến dịch");
          else if(!ADS_ROLES.includes(d.actor_role)) text($(".text-\\[10px\\]",n),"Chỉ Ops Admin / Super Admin kiểm duyệt quảng cáo");
        }
        else text($(".text-\\[10px\\]",n),code.includes("M9-S05")?queue.length:reports.length);
      });
    }
    if(id==="M9-S07" && FEATURES.adsModeration) bindAdsModeration(content,d);
    if(id==="M9-S02") {
      const tbody=$("tbody",content), tpl=tbody.firstElementChild.cloneNode(true);
      // "Vector DB" column stays; status shown only from a real has_embedding flag.
      rows(tbody,tpl,d.catalog||[],(n,a)=>{
        const cells=[...n.children];
        img($("img",cells[0]),a.img_key);text($("b",cells[0]),a.name);
        text(cells[1],({bac:"Miền Bắc",trung:"Miền Trung",nam:"Miền Nam"})[a.region]||a.region||"—");
        text(cells[2],(a.allergen_tags||[]).join(", ")||"—");
        text(cells[3],(a.calories??"—")+" kcal · "+money(a.ref_price));
        if(cells[4]) {
          if(a.has_embedding===true) text(cells[4],"pgvector ✔");
          else { text(cells[4],"Chưa có vector"+SOON); cells[4].style.opacity="0.6"; cells[4].title="Chưa tạo vector tìm kiếm cho món này."; }
        }
      });
      if(!(d.catalog||[]).length) content.innerHTML=stateHtml(id,"empty", true);
    }
    if(id==="M9-S03") {
      const a=(d.catalog||[]).find(a=>a.id===selected())||d.catalog?.[0];
      if(!a) content.innerHTML=stateHtml(id,"empty", true);
      else {
        const cards=[...content.firstElementChild.children];
        text($("span",cards[0]),"Khẩu phần gốc: "+(a.base_servings??"—")+" người");
        text($("span",cards[2]),({draft:"Bản nháp",published:"Đã xuất bản",archived:"Đã lưu trữ"})[a.cms?.status]||"Dữ liệu cũ · chưa qua CMS");
        text($(".font-extrabold",cards[0]),a.name);
        text($(".text-\\[\\#64748B\\]",cards[0]),(a.calories??"—")+" kcal");
        text($(".font-extrabold",cards[1]),(a.ingredients||[]).length+" Nhóm Nguyên liệu");
        text($(".text-\\[\\#64748B\\]",cards[1]),(a.ingredients||[]).map(x=>x.amount==null?x.name:x.name+" "+x.amount+(x.unit||"")).join(" · "));
        text($(".font-extrabold",cards[2]),(a.steps||[]).length+" Bước Nấu Có Timer");
        text($(".text-\\[\\#64748B\\]",cards[2]),(a.steps||[]).map(x=>x.title).join(" · "));
      }
    }
    if(id==="M9-S04") {
      const pending=(d.places||[]).filter(p=>!p.is_verified && p.cms?.status!=="archived");
      if(title) text(title,"Duyệt Xác Minh Quán Ăn Thực Tế ("+pending.length+" Hồ sơ chờ)");
      const tpl=content.firstElementChild.cloneNode(true);
      if(!pending.length) content.innerHTML=stateHtml(id,"empty", true);
      else rows(content,tpl,pending,(n,p)=>{
        img($("img",n),p.img_key);text($("b",n),p.name+" · "+p.address);
        text($("[class~='text-[11px]']",n),(p.cms?.evidence||"Chưa có bằng chứng xác minh")+" · "+(p.lat??"—")+", "+(p.lng??"—"));
        const buttons=$$("button",n);
        click(buttons[0],`P2.approvePlace('${J(p.id)}',${p.cms?.version||0})`);
        buttons[0].disabled=!p.cms?.evidence;
        buttons[1].disabled=true;buttons[1].title="Chưa có API yêu cầu bổ sung; sửa hồ sơ và ghi lý do tại biểu mẫu bên dưới.";
      });
    }
    if(id==="M9-S05") {
      const holder=content.firstElementChild,tpl=holder.firstElementChild.cloneNode(true);
      if(!queue.length) holder.innerHTML=stateHtml(id,"empty", true);
      else rows(holder,tpl,queue,(n,a)=>{
        const spans=$$(".flex.items-center.gap-2 > span",n);
        text(spans[0],a.extracted_name);text(spans[2],a.matched_dish_name||a.suggested_dish_id||"—");
        text(spans[3],a.confidence==null?"—":Math.round(a.confidence*100)+"%");
        text($(".text-\\[11px\\]",n),(a.place_name||a.place_id||"")+" · "+money(a.extracted_price));
        const button=$("button",n);
        click(button,`P2.review('${J(a.id)}','approved',${Number(a.version)},'${J(a.matched_dish_id||"")}',${Number(a.extracted_price)})`);
        button.disabled=!a.matched_dish_id||!Number.isSafeInteger(a.extracted_price)||!Number.isSafeInteger(a.version);
        button.title="Xác nhận món và giá đang hiển thị; đổi lựa chọn hoặc từ chối qua API vì màn gốc chưa có ô nhập.";
      });
    }
    if(id==="M9-S06") {
      const tpl=content.firstElementChild.cloneNode(true);
      if(!reports.length) content.innerHTML=stateHtml(id,"empty", true);
      else rows(content,tpl,reports,(n,a)=>{
        text($("b",n),a.place_name||a.place_id);
        const stateLabel=({pending_review:"Chờ xử lý",auto_paused:"Đã tạm ẩn",resolved:"Đã xử lý",rejected:"Đã bác bỏ"})[a.status]||a.status;
        const reasonLabel=({closed:"Báo đóng cửa",wrong_price:"Sai giá",wrong_location:"Sai vị trí",wrong_menu:"Sai thực đơn",other:"Khác"})[a.reason]||a.reason;
        text($("p",n),[reasonLabel,a.evidence,a.resolution_reason,a.resolved_at].filter(Boolean).join(" · "));
        text($("span",n),(a.report_count??1)+" báo cáo · "+stateLabel);
        // No new reason/filter/resolve controls: preserve the original hours button,
        // but don't mislabel it as unpause or allow a write without a reason.
        const button=$("button",n);
        if(button) {
          button.disabled=true;button.removeAttribute("onclick");
          button.title="Màn gốc chưa có ô sửa giờ/lý do xử lý. Lọc, xử lý báo cáo và mở lại qua API.";
        }
      });
    }
    return root.outerHTML;
  }
  function polish(root = document) {
    if (!root) return;
    // Only presented product text is cleaned; Studio templates retain their specs.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        // Frozen previews keep their design text as drawn (they carry the "sắp có" label).
        n.parentElement?.closest("script,style,svg,[data-frozen-preview]")
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    });
    let n;
    while ((n = walker.nextNode())) {
      // Original labels, screen codes and badges stay exactly as designed.
      // Only invented figures/claims that real data cannot back are replaced.
      const next = n.textContent
        .replace(/\bAnti-Fraud Active\b/g, "")
        .replace(/542 món|500\+ món|Hoàn tất trong 38 giây!/g, "")
        .replace(/Chào anh Long/g, "Chào bạn")
        .replace(/Hôm nay Biên Hòa 26°C trời mát lành, em/g, "Em")
        .replace(/Verified Merchant/g,"Thông tin quán")
        .replace(/⭐ 4\.8 \(150\)/g, "Chưa có đánh giá thực tế")
        .replace(/Chặn 100% dị ứng/g,"Lọc theo dị ứng đã khai báo");
      const fixed = reword(next); // <m6-wording>
      if (fixed !== n.textContent) n.textContent = fixed;
    }
    $$("img", root).forEach((i) => {
      if (!i.hasAttribute("alt")) i.alt = "Ảnh minh họa";
      if (!i.src && i.dataset.img && window.CHATGPT_IMAGES?.[i.dataset.img]) {
        // split-img: a file URL now, not inline data: load lazily (pictures below the first screen wait).
        if (!i.hasAttribute("loading")) i.loading = "lazy";
        i.decoding = "async";
        i.src = window.CHATGPT_IMAGES[i.dataset.img];
      }
    });
    $$("input,textarea,select", root).forEach((el, i) => {
      if (!el.labels?.length && !el.getAttribute("aria-label"))
        el.setAttribute(
          "aria-label",
          el.placeholder ||
            {
              tel: "Số điện thoại",
              number: "Số lượng",
              range: "Mức tùy chọn",
              checkbox: "Bật tùy chọn",
            }[el.type] ||
            el.id ||
            "Thông tin " + (i + 1),
        );
    });
    $$("[onclick]:not(button):not(a):not(input)", root).reverse().forEach((el) => {
      if (el.closest("svg") || el.querySelector("button,a,input,[onclick]")) return;
      const b = document.createElement("button");
      for (const a of el.attributes) b.setAttribute(a.name, a.value);
      b.type = "button";
      b.style.textAlign = "inherit";
      if (el.tagName === "DIV" && !el.classList.contains("absolute") && !el.classList.contains("fixed") && ![...el.classList].some(c => /^(w|max-w|min-w)-/.test(c))) b.style.width = "100%";
      b.innerHTML = el.innerHTML;
      el.replaceWith(b);
    });
    $$("button", root).forEach((b) => {
      if (!b.getAttribute("type")) b.type = "button";
      if (!(b.textContent.trim() || b.getAttribute("aria-label"))) {
        const code = b.getAttribute("onclick") || "";
        b.setAttribute(
          "aria-label",
          b.title ||
            (/M3-S01/.test(code)
              ? "Về trang chủ"
              : /M1-S09/.test(code)
                ? "Hồ sơ khẩu vị"
                : /M2-S08|P2.save/.test(code)
                  ? "Lưu món"
                  : "Mở tùy chọn"),
        );
      }
    });
    // Native submit buttons on forms need to keep their submission behavior.
    $$("form", root).forEach((f) => {
      const submit = $('button:not([onclick]):not([type]),button[onclick=""]:not([type])', f);
      if (submit) submit.type = "submit";
    });
    hydrateImages(root);
    window.M9Forms?.mount(root, appState.activeScreenId, state.cache.admin?.data);
    window.APP_NAV?.mount?.(root, appState.activeScreenId); // <app-nav> Tiện ích + role rows (app_nav.js)
    mountLiveMaps(root); // <m7-live>
  }
  const desktopLoginRequired = TOV_AUTH.renderLoginRequired;
  TOV_AUTH.renderLoginRequired = function(container, status, retry) {
    // Same desktop card the app already uses; phone OTP is replaced by the enabled sign-in.
    desktopLoginRequired.call(TOV_AUTH, container, status, retry);
    // Phone/OTP fields stay (owner rule); disabled and marked until SMS login is on.
    if (!FEATURES.phoneLogin) {
      const phone = container.querySelector('[data-auth="phone"]'), send = container.querySelector('[data-auth="send"]');
      if (phone) { phone.disabled = true; phone.placeholder = "Số điện thoại" + SOON; }
      if (send) { send.textContent = "Gửi mã OTP" + SOON; soon(send, "Đăng nhập bằng SMS chưa mở."); }
      container.querySelectorAll('[data-auth="code"],[data-auth="verify"]').forEach((n) => { n.disabled = true; });
    }
    const box = container.firstElementChild;
    const intro = box?.children[1];
    if (intro) intro.textContent = (status === 403 ? "Tài khoản hiện tại không có quyền xem mục này." : "Mục này cần đăng nhập.") + " Đăng nhập bằng tài khoản đã được cấp quyền.";
    if (box) box.insertAdjacentHTML("beforeend", `<button type="button" onclick="P2.google()" class="w-full py-2 rounded-xl bg-[#FBBF24] text-[#0F172A] font-extrabold" ${state.google?.enabled && state.google?.ready ? "" : "disabled"}>${state.google?.enabled ? "Google" : "Google · Sắp có"}</button>`);
  };
  window.P2 = {
    async google() {
      if(!state.google?.enabled || !window.google?.accounts?.id) return;
      google.accounts.id.prompt(notification=>{
        if(notification.isNotDisplayed?.() || notification.isSkippedMoment?.())
          status("Chưa mở được đăng nhập Google. Kiểm tra cài đặt trình duyệt rồi thử lại.");
      });
    },
    state,
    retryWrite() {
      retryWrite?.();
    },
    reload() {
      if (appState.activeScreenId === "M1-S08") loadAreas(true);
      load(appState.activeScreenId, true);
    },
    async gamePick(kind) {
      if (!["spin", "game", "fortune", "blind-box"].includes(kind)) return null;
      try {
        const result = await api("/suggestions/" + kind);
        state.spin = result.picked_dish || null;
        state.spinCandidates = Array.isArray(result.candidates) ? result.candidates : [];
        state.spinPlace = result.picked_dish ? result.nearest_place || null : null;
        if (!state.spin) {
          state.dish = null;
          status((result.reasons || []).map(r => r.message).filter(Boolean).join(" ") || "Chưa có món phù hợp. Không tự nới bộ lọc.");
          return null;
        }
        state.dish = state.spin.id || state.spin.dish_id;
        state.place = result.nearest_place?.place_id || null;
        return state.spin;
      } catch (e) {
        state.spin = null;
        state.dish = null;
        status("Chưa tải được món. Kiểm tra kết nối rồi bấm thử lại.");
        return null; // NEVER fall back to a local, unfiltered dish.
      }
    },
    dish(id, target = "M2-S04") {
      state.dish = id;
      if (/^M4-/.test(target)) state.placeScopeNext = "dish";
      if(target !== "M5-S01") state.place = null;
      appState.servings = 2;
      goScreen(target);
    },
    place(id) {
      state.place = id;
      goScreen("M4-S03");
    },
    // <places-scope> "Xem tất cả quán" on a dish-filtered M4-S01 list.
    allPlaces() {
      state.placeScope = "all";
      state.place = null;
      goScreen("M4-S01");
    },
    // "Xem thêm" on M2-S01 / M2-S02: append the next page to the cached list.
    async more(id) {
      const cfg = config(id), c = cfg && state.cache[cfg[0]];
      if (!c || c.status !== "success" || c.more) return;
      const d = c.data;
      if (!(d.items.length < d.total)) return;
      c.more = true;
      const keep = scrollSpot();
      paint();
      keep();
      try {
        const n = await cfg[1]((d.page || 1) + 1);
        if (!Array.isArray(n?.items)) throw new Error("Dữ liệu chưa hợp lệ.");
        const seen = new Set(d.items.map((a) => a.id));
        c.data = { ...d, ...n, items: [...d.items, ...n.items.filter((a) => !seen.has(a.id))] };
      } catch (e) {
        status("Chưa tải thêm được. Kiểm tra mạng rồi thử lại.");
      }
      c.more = false;
      if (config(appState.activeScreenId)?.[0] === cfg[0]) {
        const back = scrollSpot();
        paint();
        back();
      }
    },
    // <core-filters> M2-S02 / M4-S01 chip toggles: a new loader key → fresh server query.
    searchChip(label) {
      if (!SEARCH_CHIPS[label]) return;
      const a = state.searchChips;
      state.searchChips = a.includes(label) ? a.filter((k) => k !== label) : [...a, label];
      goScreen("M2-S02");
    },
    placeChip(label) {
      if (!PLACE_CHIPS[label]) return;
      const a = state.placeChips;
      state.placeChips = a.includes(label) ? a.filter((k) => k !== label) : [...a, label];
      goScreen("M4-S01");
    },
    search(q) {
      state.query = q;
      state.meal = "";
      goScreen("M2-S02");
      load("M2-S02", true);
    },
    region(reg) {
      state.region = reg;
      state.query = "";
      state.meal = "";
      goScreen("M2-S01");
    },
    meal(slot) {
      // Meal chip → Explore filtered by GET /dishes?meal_slot=; the active chip again clears it.
      state.meal = appState.activeScreenId === "M2-S01" && state.meal === slot ? "" : slot;
      state.query = "";
      state.region = "";
      goScreen("M2-S01");
    },
    choose(key, value, multi) {
      const p = state.cache.profile.data;
      if (multi) {
        const a = p[key] || [];
        const vals = Array.isArray(value) ? value : [value];
        p[key] = vals.every((v) => a.includes(v))
          ? a.filter((v) => !vals.includes(v))
          : [...new Set([...a, ...vals])];
      } else p[key] = value;
      paint();
    },
    budget(i) {
      const p = state.cache.profile.data;
      [p.budget_min, p.budget_max] = BUDGETS[i];
      paint();
    },
    saveProfile(next) {
      // Leaving the allergy step by saving counts as "đã khai dị ứng" (also when none) — Mức hoàn thiện.
      if (appState.activeScreenId === "M1-S05" && state.cache.profile?.data) state.cache.profile.data.allergies_reviewed = true;
      action(
        () => api("/me/profile", "PATCH", state.cache.profile.data),
        (p) => {
          P2.profileSaved(p);
          goScreen(next);
        },
      );
    },
    // <profile> A saved profile change (allergy, diet, budget, location…) drops every cached list
    // built from the old one, so Hôm nay / Khám phá / Quán gần / live modules reload with it.
    profileSaved(p) {
      for (const k of Object.keys(state.cache)) if (!["areas", "mealSchedule"].includes(k)) delete state.cache[k];
      state.cache.profile = { status: "success", data: p };
      window.PROFILE_UI?.invalidate();
    },
    area(id) {
      const a = state.cache.areas?.data?.items?.find((x) => x.id === id);
      if (!a) return status("Khu vực này không còn trong danh sách. Bấm Thử lại để tải lại.", true);
      Object.assign(state.cache.profile.data, { lat: a.lat, lng: a.lng, location_set: true, area_name: String(a.name || "").slice(0, 80) || null, location_source: "area" });
      P2.saveProfile(state.fromProfile ? "M1-S09" : "M3-S01");
    },
    consent(on) {
      action(
        () => api("/me/profile", "PATCH", { pdpd_consent: on === true }),
        (p) => {
          P2.profileSaved(p);
          paint();
          status(p.pdpd_consent ? "Đã bật đồng ý cá nhân hóa." : "Đã tắt đồng ý cá nhân hóa.");
        },
      );
    },
    locate() {
      if (!navigator.geolocation)
        return status(
          "Trình duyệt không hỗ trợ định vị. Bạn vẫn có thể dùng vị trí đã lưu.",
        );
      // Luật 91/2025: precise location is sensitive data — ask for this purpose first (never pre-ticked).
      if (state.cache.profile?.data && state.cache.profile.data.gps_consent !== true && window.PROFILE_UI?.askGps)
        return window.PROFILE_UI.askGps(() => P2.locate());
      status("Đang xin quyền định vị…");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          Object.assign(state.cache.profile.data, {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            location_set: true,
            area_name: "Vị trí GPS",
            location_source: "gps",
          });
          P2.saveProfile(state.fromProfile ? "M1-S09" : "M3-S01");
        },
        () =>
          status(
            "Chưa lấy được vị trí. Kiểm tra quyền trình duyệt hoặc dùng vị trí đang lưu.",
            true,
          ),
        { timeout: 10000 },
      );
    },
    save(id = selected()) {
      action(
        () => api("/me/collections", "POST", { dish_id: id }),
        () => {
          delete state.cache.saved;
          status("Đã lưu món vào bộ sưu tập.");
        },
      );
    },
    feedback(type, id = selected(), place_id = null) {
      action(
        () =>
          api("/suggestions/feedback", "POST", { dish_id: id, action: type, ...(place_id ? { place_id } : {}) }),
        () => {
          delete state.cache.history;
          delete state.cache.today;
          goScreen("M3-S07");
        },
      );
    },
    report() {
      if (!confirm("Xác nhận gửi báo cáo về quán này?")) return;
      const p =
        state.cache[placesKey()]?.data.items.find(
          (p) => p.id === state.place,
        ) || state.cache[placesKey()]?.data.items[0];
      const radios=$$("#stage-container input[name=r]");
      const reason=["closed","wrong_price","wrong_location"][radios.findIndex(r=>r.checked)]||"other";
      action(
        () =>
          api("/places/" + encodeURIComponent(p.id) + "/reports", "POST", {
            reason,
          }),
        () => status("Đã gửi báo cáo. Cảm ơn bạn!"),
      );
    },
    order(partner) {
      const items = state.cache[placesKey()]?.data.items || [],
        p = items.find((p) => p.id === state.place) || items[0];
      if (!p) return status("Chưa chọn được quán.");
      // Directions need no dish: send only a dish the user really chose, never the default.
      const dishId=partner==="maps"||partner==="apple_maps"?chosenDish(p):selected();
      let tab=window.open("about:blank","_blank");
      if(!tab) return status("Trình duyệt đang chặn mở dịch vụ bên ngoài. Cho phép cửa sổ mới rồi thử lại.");
      tab.opener=null;
      action(
        async()=>{
          if(tab.closed) {
            tab=window.open("about:blank","_blank");
            if(!tab) throw new Error("Trình duyệt đang chặn cửa sổ mới");
            tab.opener=null;
          }
          try {
            const d=await api("/orders/redirect", "POST", {dish_id:dishId,place_id:p.id,partner});
            const u=new URL(d.target_deeplink);
            if(u.protocol!=="https:") throw new Error("Liên kết không hợp lệ");
            return {...d,target_deeplink:u.href};
          } catch(e){tab.close();throw e;}
        },
        (d)=>{state.order=d;tab.location.replace(d.target_deeplink);goScreen("M5-S05");}
      );
    },
    call() {
      const items = state.cache[placesKey()]?.data.items || [],
        p = items.find((p) => p.id === state.place) || items[0];
      if (!p?.phone) return status("Chưa có số điện thoại hợp lệ.");
      if (calling) return; // one tap, one recorded call (no double row on a double tap)
      calling = true;
      // The call is recorded as a redirect (action "call") so M5-S05 can confirm it.
      // Only a dish the user chose goes with it; none chosen → a place-only call.
      const dishId = chosenDish(p);
      return action(
        async () => {
          try {
            const d = await api("/orders/redirect", "POST", { place_id: p.id, partner: "phone", ...(dishId ? { dish_id: dishId } : {}) });
            if (!/^tel:\d{8,15}$/.test(d?.target_deeplink || "")) throw new Error("Số điện thoại không hợp lệ");
            return d;
          } finally {
            calling = false;
          }
        },
        (d) => {
          state.order = d;
          location.href = d.target_deeplink;
          goScreen("M5-S05");
        },
      );
    },
    confirmMeal() {
      if (state.order?.id)
        action(
          () =>
            api(
              "/orders/" +
                encodeURIComponent(state.order.id) +
                "/confirm-eaten",
              "POST",
              {},
            ),
          () => {
            delete state.cache.history;
            delete state.cache.today;
            goScreen("M3-S07");
          },
        );
      // Nothing was ordered, called or routed: there is no real meal to confirm.
      else status("Chưa có món để xác nhận. Hãy chọn quán rồi đặt món, gọi điện hoặc chỉ đường trước.");
    },
    exportData() {
      action(
        () => api("/me/export"),
        (d) => {
          const u = URL.createObjectURL(
              new Blob([JSON.stringify(d, null, 2)], {
                type: "application/json",
              }),
            ),
            a = document.createElement("a");
          a.href = u;
          a.download = "du-lieu-ca-nhan.json";
          a.click();
          setTimeout(() => URL.revokeObjectURL(u), 1000);
          status("Đã tải dữ liệu cá nhân.");
        },
      );
    },
    deleteAccount(confirmed = false) {
      // M1-S10 asks first in its own panel (PROFILE_UI.askDelete: type XÓA); old callers keep confirm().
      if (confirmed === true || confirm("Xóa vĩnh viễn tài khoản và dữ liệu? Không thể hoàn tác."))
        action(
          () => api("/me", "DELETE"),
          () => {
            TOV_AUTH.logout();
            window.M9Forms?.syncRole();
            state.cache = {};
            goScreen("M1-S01");
            status("Đã xóa tài khoản.");
          },
        );
    },
    async moderateAd(id, decision) {
      const box=document.querySelector('[data-ad-reason="'+CSS.escape(id)+'"]');
      const typed=(box?.value||"").trim();
      if(decision!=="active" && !typed) { status("Hãy nhập lý do trước khi "+(decision==="rejected"?"từ chối":"tạm dừng")+" chiến dịch."); box?.focus(); return; }
      // Khu Quản trị: every moderation decision is confirmed first (admin_console.js dialog, reason → audit log).
      const ok=window.AdminConsole?await window.AdminConsole.confirm({title:(decision==="active"?"Phê duyệt chiến dịch cho chạy?":decision==="rejected"?"Từ chối chiến dịch?":"Tạm dừng chiến dịch?"),
        danger:decision!=="active",reasonValue:typed||"Đạt các tiêu chí kiểm duyệt M9-S07",confirmLabel:decision==="active"?"Phê duyệt":decision==="rejected"?"Từ chối":"Tạm dừng",
        message:decision==="active"?"Chiến dịch chỉ hiện trong slot \"Tài trợ\" (tối đa 1/3 số slot, luôn có nhãn Tài trợ).":""}):{reason:typed||"Đạt các tiêu chí kiểm duyệt M9-S07"};
      if(!ok) return;
      const reason=ok.reason;
      action(()=>api("/admin/ads/"+encodeURIComponent(id)+"/moderate","POST",{decision,reason}),
        ()=>{delete state.cache.admin;goScreen("M9-S07");status(decision==="active"?"Đã phê duyệt chiến dịch.":decision==="rejected"?"Đã từ chối chiến dịch.":"Đã tạm dừng chiến dịch.");});
    },
    async approvePlace(id, version) {
      const ok=window.AdminConsole?await window.AdminConsole.confirm({title:"Duyệt quán dựa trên bằng chứng đã lưu?",message:"Thao tác này không mở lại quán đang tạm dừng.",
        reasonValue:"Duyệt hồ sơ theo bằng chứng đã lưu",confirmLabel:"Duyệt & cấp tích xanh"}):(confirm("Duyệt dựa trên bằng chứng đã lưu? Thao tác này không mở lại quán đang tạm dừng.")?{reason:"Duyệt hồ sơ theo bằng chứng đã lưu"}:null);
      if(!ok) return;
      action(()=>api("/admin/places/"+encodeURIComponent(id)+"/approve","POST",{version,reason:ok.reason}),
        ()=>{delete state.cache.admin;goScreen("M9-S04");});
    },
    review(id, decision, version, dish_id, price) {
      action(
        () => api("/admin/ocr-review", "POST", { ocr_id: id, decision, version, dish_id, price }),
        () => {
          delete state.cache.admin;
          goScreen("M9-S05");
        },
      );
    },
    unpause(id, reason) {
      if(typeof reason!=="string"||!reason.trim()) {
        status("Màn gốc chưa có ô lý do mở lại; hãy dùng API có reason.");
        return;
      }
      if (confirm("Bạn đã xác nhận quán mở lại?"))
        action(
          () =>
            api(
              "/admin/places/" + encodeURIComponent(id) + "/unpause",
              "POST",
              {reason},
            ),
          () => {
            delete state.cache.admin;
            goScreen("M9-S06");
          },
        );
    },
  };
  // <live-modules> Context handed to ui-design/src/live/*.js and the live render path.
  function liveCtx() {
    return {
      api, H, J, $, $$, K, money, img, text, click, status, action, state, appState, polish,
      goScreen: (id) => goScreen(id),
      reload(id = appState.activeScreenId) {
        const cfg = config(id);
        if (cfg) delete state.cache[cfg[0]];
        load(id, true);
      },
      dom(html) {
        const t = document.createElement("template");
        t.innerHTML = String(html || "");
        return t.content.firstElementChild;
      },
      out: (root) => (root && root.outerHTML) || "",
      demoPill: () => '<span data-demo-pill class="inline-block px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#075985] text-[10px] font-extrabold">Dữ liệu demo</span>',
      stateHtml: (id, s, err) => stateHtml(id, s, true, err),
    };
  }
  function liveRender(id, original) {
    const L = window.TOV_LIVE?.screen(id);
    if (!L) return original();
    const cfg = config(id), entry = cfg ? state.cache[cfg[0]] : null;
    if (cfg && entry?.status !== "success") return stateHtml(id, entry?.status || "loading", false, entry?.error);
    if (!L.bind) return original();
    try {
      const out = L.bind(original(), entry?.data, liveCtx());
      return typeof out === "string" ? out : (out?.outerHTML || original());
    } catch (e) {
      console.error(e);
      return stateHtml(id, "error", false, e);
    }
  }
  // <m5-frozen> Frozen screens keep their original templates; on product routes they are
  // shown through an inert preview wrapper (label + no handlers, links or submits).
  window.P2.frozenNotice = () => status("Tính năng này chưa mở trong bản hiện tại. Màn này là bản xem trước thiết kế.");
  Object.entries(ALL_SCREENS).forEach(([id, scr]) => {
    if (/^M[1-59]-/.test(id)) return;
    const original = scr.render;
    originals[id] = original;
    scr.render = () => {
      const mode = frozenMode(id);
      if (mode === "live") return liveRender(id, original);
      return mode === "preview" ? frozenPreviewHtml(id, original(), ALL_SCREENS) : original();
    };
  });
  // Bind only core designs. The frozen modules keep their templates (preview above).
  Object.entries(ALL_SCREENS).forEach(([id, scr]) => {
    if (!/^M[1-59]-/.test(id)) return;
    const original = scr.render;
    originals[id] = original;
    scr.render = () => {
      const cfg = config(id),
        entry = cfg ? state.cache[cfg[0]] : null;
      if (cfg && entry?.status !== "success")
        return stateHtml(id, entry?.status || "loading", false, entry?.error);
      return mobile(id, original(), entry?.data);
    };
  });
  function widenPreview(id) {
    // Same as the M9 admin shell (admin_forms.js): a desktop design is not squeezed
    // into the 480px phone preview at desktop widths; phones keep the original layout.
    if (ALL_SCREENS[id]?.platform !== "desktop" || window.innerWidth <= 768) return;
    // Frozen preview wrapper, or a live (opened) frozen-module desktop screen.
    const pv = $("#stage-container [data-frozen-preview]") ||
      (!/^M[1-59]-/.test(id) && frozenMode(id) === "live" ? $("#stage-container .phone-frame > *") : null);
    const frame = pv?.closest(".phone-frame");
    if (frame) frame.style.setProperty("max-width", "100%", "important");
    const aside = pv && $("aside", pv);
    if (aside && $("nav", aside)) aside.style.setProperty("display", "flex", "important");
  }
  goScreen = function (id) {
    if(id==="M1-S02") id="M1-S01";
    if (!/^M[1-59]-/.test(id)) {
      // Design preview of a frozen screen (no data load), or the old block when switched off.
      if (!ALL_SCREENS[id] || frozenMode(id) === "off")
        return status("Tính năng này chưa mở trong bản hiện tại.");
      originalGo(id);
      if (frozenMode(id) === "live") { if (window.TOV_LIVE?.screen(id)?.fresh) revalidate(id); else load(id); }
      polish($("#stage-container"));
      widenPreview(id);
      return;
    }
    if (appState.activeScreenId === "M2-S07" && id !== "M2-S07") window.TOV_COOK?.leave();
    // <places-scope> every place vs the dish's places, decided on entry to M4/M5.
    if (/^M[45]-/.test(id)) {
      state.placeScope = nextPlaceScope(appState.activeScreenId, id, state.placeScope, state.placeScopeNext);
      state.placeScopeNext = null;
      // Ordering needs a dish this place sells: from the "every place" list, pick it on the
      // place's own menu first.
      if (id === "M5-S01" && placesAll() && appState.activeScreenId === "M4-S03") {
        const p = (state.cache[placesKey()]?.data?.items || []).find((x) => x.id === state.place);
        if (p && !(p.menu || []).some((m) => m.dish_id === selected() && m.available !== false)) {
          originalGo("M4-S04");
          load("M4-S04");
          polish($("#stage-container"));
          return status("Chọn món trong thực đơn của quán để đặt món.");
        }
      }
    }
    // <profile> Steps opened from Hồ sơ return there after a location pick, not to Home.
    if (/^M1-S0[3-8]$/.test(id)) { if (appState.activeScreenId === "M1-S09") state.fromProfile = true; }
    else state.fromProfile = false;
    originalGo(id);
    if (id === "M1-S08") loadAreas();
    if (id === "M1-S10") loadMealSchedule(true);
    load(id);
    polish($("#stage-container"));
  };
  renderStage = function () {
    originalStage();
    polish($("#stage-container"));
    widenPreview(appState.activeScreenId);
  };
  changeServings = function (delta) {
    appState.servings = Math.max(
      1,
      Math.min(10, (appState.servings || 2) + delta),
    );
    load(appState.activeScreenId, true);
  };
  LIVE_APP.loadToday = () => load("M3-S01", true);
  LIVE_APP.markDishEaten = (id) => P2.feedback("eaten", id);
  LIVE_APP.resetChat = () => { state.chat = []; state.chatIntent = null; }; // "Cuộc trò chuyện mới" (mam_chat.js)
  // <mam-chat> The thread lives in mam_chat.js; every answer also feeds M3-S05 (3 options).
  const onMamReply = (d) => {
    appState.liveChatReply = d.reply || d.assistant_message || "";
    if (Array.isArray(d.options) && d.options.length) {
      state.chat = d.options;
      state.chatIntent = d.intent || null;
      appState.liveChatOptions = state.chat;
    }
    appState.liveChatSource = d.ai_label ? { source: d.ai_source, label: d.ai_label } : null;
    appState.liveChatQuickReplies = Array.isArray(d.quick_replies) ? d.quick_replies : null;
  };
  if (window.MAM_CHAT) {
    MAM_CHAT.hooks.reply.push((d, p) => { appState.liveChatQuery = p.text || ""; onMamReply(d); });
    MAM_CHAT.hooks.reset.push(() => { LIVE_APP.resetChat(); Object.assign(appState, { liveChatQuery: "", liveChatReply: "", liveChatOptions: [], liveChatSource: null, liveChatQuickReplies: null }); });
  }
  LIVE_APP.sendMamChat = async function (prefill) {
    if (window.MAM_CHAT) return MAM_CHAT.send("mobile", prefill ? { text: String(prefill) } : {});
    const q = (prefill || $("#mam-chat-inp")?.value || "").trim();
    if (!q) return;
    try { onMamReply(await api("/chat", "POST", { query: q })); } catch (e) { status("Chưa gửi được câu hỏi. Kiểm tra mạng rồi thử lại.", true); }
  };
  // <spin-result> The result card only names the pick once the wheel has stopped (1.8s
  // wheelSpin), so the text never runs ahead of the pointer. Actions open the picked dish.
  function paintSpinResult(root = document, names, reasons) {
    const spinning = state.spinUntil > Date.now(), picked = !spinning && state.spin;
    const id = picked ? J(state.spin.id || state.spin.dish_id) : "";
    text($("#m3-spin-title", root), spinning ? "Đang quay…" : state.spin?.name || "Bấm quay để chọn một món");
    if (names) state.spinPoolText = names.length ? names.length + " món hợp điều kiện của bạn"
      : (reasons || []).map((r) => r.message).filter(Boolean).join(" ") || "Chưa có món hợp điều kiện của bạn.";
    // "Xem quán" only when a place near the user sells it (the pool also holds cook-at-home dishes).
    const near = picked && state.spinPlace;
    text($("#m3-spin-sub", root), spinning ? "Kim sẽ dừng ở món được chọn." : near
      ? "Gần nhất: " + state.spinPlace.place_name + (meters(state.spinPlace.distance_m) ? " · " + meters(state.spinPlace.distance_m) : "")
      : picked ? "Chưa có quán gần bán món này · xem công thức để tự nấu." : state.spinPoolText || "");
    const card = $("#m3-spin-title", root)?.closest(".rounded-2xl");
    const go = card && $("button", card);
    if (go) { go.classList.toggle("invisible", !near); click(go, near ? `P2.dish('${id}','M4-S01')` : ""); }
    let row = $("#m3-spin-actions", root);
    if (card && !row) {
      card.insertAdjacentHTML("afterend", '<div id="m3-spin-actions" class="flex gap-2 justify-center"></div>');
      row = $("#m3-spin-actions", root);
    }
    if (row) row.innerHTML = picked
      ? `<button type="button" onclick="P2.dish('${id}')" class="px-3 py-1.5 rounded-full border border-[#E2E8F0] bg-white font-bold">Xem món</button>`
        + `<button type="button" onclick="P2.dish('${id}','M2-S06')" class="px-3 py-1.5 rounded-full border border-[#E2E8F0] bg-white font-bold">Xem công thức</button>`
      : "";
    const spinBtn = $('button[onclick^="spinM3Wheel"] span:last-child', root);
    if (spinBtn) spinBtn.textContent = spinning ? "ĐANG QUAY…" : picked ? "QUAY LẠI MÓN KHÁC" : "BẤM ĐỂ QUAY MÓN NGẪU NHIÊN";
  }
  // </spin-result>
  spinM3Wheel = () => {
    if (state.spinUntil > Date.now()) return;
    text($("#m3-spin-title"), "Đang quay…");
    return action(
      () => api("/suggestions/spin"),
      (d) => {
        state.spin = d.picked_dish;
        state.spinPlace = d.picked_dish ? d.nearest_place || null : null;
        state.dish = d.picked_dish?.id;
        // Wheel labels come from the same pool the pick came from.
        if (Array.isArray(d.candidates)) state.cache["spin-pool"] = { status: "success", data: d };
        state.spinUntil = d.picked_dish ? Date.now() + 1800 : 0;
        paint();
        const wheel = $("#m3-wheel-svg");
        if (wheel && d.picked_dish) wheel.classList.add("wheel-spinning");
        if (d.picked_dish) setTimeout(() => { if (appState.activeScreenId === "M3-S03") paintSpinResult(); }, 1850);
      },
    );
  };
  // Desktop wheel (startLiveSpin): same /suggestions/spin pool; the pick sits on slice 0,
  // which the desktop spin stops under its pointer.
  LIVE_APP.wheelLabels = (names, picked) => wheelLabels(names, picked, 8, 0);
  // Keep the original blind-box layout, but do not promise a nonexistent voucher.
  text($("#view-subgame-blindbox > div:first-child > div:last-child"),
    "Chọn 1 trong 3 túi để nhận gợi ý món theo điều kiện bữa ăn đã chọn.");
  // Remove design-tool chrome, not the original app UI (frozen tabs: see m5-frozen below).
  document.querySelector("body > header")?.remove();
  $("#main-chatgpt")?.remove();
  $("#main-screens aside")?.remove();
  $("#main-screens section > .genui-card:first-child")?.remove();
  $("#pwa-drawer-btn")?.remove();
  const allowed = [
    "today",
    "explore",
    "recipe",
    "chat",
    "wheel",
    "places",
    "admin",
    "profile",
  ];
  // <m5-frozen> Frozen-module tabs stay (design preview); removed only when switched off.
  $$("[id^=ltab-]").forEach((n) => {
    const tab = n.id.slice(5);
    if (allowed.includes(tab)) return;
    if (tabMode(tab) === "off") n.remove();
    else n.title = FROZEN_LABEL;
  });
  $$("[id^=lpanel-]").forEach((n) => {
    if (!allowed.includes(n.id.slice(7)) && tabMode(n.id.slice(7)) === "off") n.remove();
  });
  // Their original loaders and actions call frozen APIs (vouchers, polls, VietQR...):
  // replaced so nothing is fetched or written; the preview shows the module's designs.
  const frozenNoop = () => {};
  // Legacy desktop functions → their Live App tab. A live tab keeps (or replaces, via the
  // module's fns) its functions; a preview tab gets the inert stand-ins.
  const LEGACY_FN_TAB = {
    "loadLiveMealPlan": "mealplan", "renderLivePoll": "poll", "loadLiveBooking": "booking", "loadLiveStories": "stories",
    "loadLiveTranslator": "translator", "loadLiveInsights": "insights", "loadLiveAnalytics": "analytics",
    "loadLiveNotifications": "notifications", "loadLiveFridge": "fridge", "loadLiveHealth": "health", "loadLiveCommunity": "community",
    "voteLivePoll": "poll", "openLiveVietQrModal": "merchant", "confirmLivePayment": "merchant", "submitLiveBooking": "booking",
    "stampPassport": "stories", "scanLiveFridgeItem": "fridge", "syncLiveWearable": "health", "tipLiveRecipe": "community",
    "saveLiveNotifications": "notifications",
  };
  Object.entries(LEGACY_FN_TAB).forEach(([f, tab]) => {
    if (tabMode(tab) === "live" || typeof window[f] !== "function") return;
    window[f] = f.startsWith("load") || f === "renderLivePoll" ? frozenNoop : () => window.P2.frozenNotice();
  });
  Object.values(window.TOV_LIVE?.modules || {}).forEach((m) => {
    if (frozenMode(m.id + "-S01") !== "live") return;
    Object.entries(m.fns || {}).forEach(([f, fn]) => { window[f] = (...a) => fn(liveCtx(), ...a); });
    window.P2.live = window.P2.live || {};
    window.P2.live[m.id] = Object.fromEntries(Object.entries(m.actions || {}).map(([k, fn]) => [k, (...a) => fn(liveCtx(), ...a)]));
  });
  function previewPanel(tab) {
    const panel = document.getElementById("lpanel-" + tab);
    if (!panel || panel.dataset.frozenPreview) return;
    panel.dataset.frozenPreview = tab;
    panel.innerHTML = frozenInert(panel.innerHTML, {});
    // Containers the original loaders filled from the frozen API stay in place, marked.
    $$("[id^=live-]", panel).forEach((c) => {
      if (!c.children.length && !c.textContent.trim() && !c.closest(".hidden") && c.tagName === "DIV")
        c.innerHTML = '<div class="p-4 rounded-2xl border border-dashed border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)]">Dữ liệu sẽ hiện khi tính năng mở' + SOON + "</div>";
    });
    const mods = FROZEN_TABS[tab];
    const ids = ORDERED_IDS.filter((id) => mods.includes(moduleOf(id)) && frozenMode(id) === "preview");
    const designs = ids.map((id) => {
      const scr = ALL_SCREENS[id];
      const html = scr.platform === "mobile" ? wrapMobileFrame(scr, scr.render(), true) : scr.render();
      return `<div class="space-y-1 ${scr.platform === "mobile" ? "" : "w-full"}"><div class="text-[10px] font-mono font-bold text-[var(--text-muted)]">${H(id)} · ${H(scr.title)}</div>${frozenInert(html, {})}</div>`;
    }).join("");
    panel.insertAdjacentHTML("afterbegin", frozenBanner(tab));
    panel.insertAdjacentHTML("beforeend", `<div data-frozen-designs="${H(tab)}" class="genui-card p-4 rounded-3xl space-y-3"><div class="text-xs font-extrabold">Thiết kế các màn ${H(mods.join(", "))} · ${FROZEN_LABEL}</div><div class="flex flex-wrap gap-4 justify-center">${designs}</div></div>`);
    hydrateImages(panel);
  }
  if (typeof setLiveAppTab === "function") {
    const originalTab = setLiveAppTab;
    setLiveAppTab = function (tab) {
      if (FROZEN_TABS[tab] && tabMode(tab) === "off") return status("Tính năng này chưa mở trong bản hiện tại.");
      originalTab(tab);
      if (FROZEN_TABS[tab] && tabMode(tab) === "live") {
        const T = window.TOV_LIVE?.tab(tab), panel = document.getElementById("lpanel-" + tab);
        if (T?.mount && panel) Promise.resolve(T.mount(panel, liveCtx())).catch(() => status("Chưa tải được. Kiểm tra mạng rồi thử lại."));
      } else if (FROZEN_TABS[tab]) previewPanel(tab);
    };
  }
  $$("[data-ai-badge]").forEach((n) => n.remove());
  const style = document.createElement("style");
  style.textContent = `.product-mode #p2-action-status{position:fixed;bottom:calc(84px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);z-index:100;max-width:calc(100vw - 24px);width:420px;box-shadow:0 8px 30px #0003}@media(min-width:1024px){.product-mode #p2-action-status{bottom:18px}}.product-mode :focus-visible{outline:3px solid #B45309;outline-offset:3px}.product-mode input{min-width:0}.product-mode [onclick]{touch-action:manipulation}.product-mode .phone-frame .flex-1{min-width:0}.product-mode .phone-frame{overflow:hidden}.product-mode #main-liveapp{min-width:0}.product-mode [data-p2-layout]{min-width:0}@media(max-width:768px){.product-mode #stage-container .min-w-\\[1100px\\],.product-mode #stage-container .min-w-\\[1000px\\]{min-width:0!important}.product-mode #stage-container table{display:block;max-width:100%;overflow:auto}.product-mode #stage-container aside nav{display:flex;flex-wrap:wrap;max-height:none}.product-mode #stage-container aside nav button{width:auto}.product-mode #stage-container .min-w-0{max-width:100%}}`;
  document.head.append(style);
  window.M9Forms?.syncRole();
  polish(document.body);
  // The original refreshLiveSuggestions() writes the seeded weather label into the
  // badge; re-apply the live_weather hook whenever that happens.
  desktopWeather();
  const weatherBadge = document.getElementById("live-weather-badge");
  if (weatherBadge)
    new MutationObserver(() => desktopWeather()).observe(weatherBadge, { childList: true, characterData: true, subtree: true });
  // Existing dynamic live panels retain their original functions and markup.
  const observed = $("#main-liveapp");
  if (observed) {
    let queued = false;
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        observer.disconnect();
        polish(observed);
        observer.observe(observed, { childList: true, subtree: true });
      });
    });
    observer.observe(observed, { childList: true, subtree: true });
  }
  (async()=>{
    try {
      const res=await request("/api/v1/auth/google/config");
      state.google=res.ok?await res.json():{enabled:false};
      if(state.google.enabled && state.google.client_id) {
        const script=document.createElement("script");script.src="https://accounts.google.com/gsi/client";script.async=true;
        script.onload=()=>{google.accounts.id.initialize({client_id:state.google.client_id,callback:credential=>action(
          async()=>{const r=await TOV_AUTH.google(credential.credential);if(!r.ok)throw Object.assign(new Error("Đăng nhập chưa thành công"),{status:r.status});return r.data;},
          (d)=>{state.cache={};window.M9Forms?.syncRole();if(document.body.classList.contains("pwa-mobile-mode"))goScreen("M1-S03");else setLiveAppTab((d.role||d.user?.role)==="admin"?"admin":"profile");}
        )});state.google.ready=true;$$("[onclick='P2.google()']").forEach(b=>b.disabled=false);};
        script.onerror=()=>status("Chưa tải được đăng nhập Google. Kiểm tra mạng rồi thử lại.");
        document.head.append(script);
      }
    } catch {state.google={enabled:false};}
    if(appState.activeScreenId==="M1-S01")paint();
    $$("[onclick='P2.google()']").forEach(b=>{b.disabled=!(state.google?.enabled && state.google?.ready);b.textContent=state.google?.enabled?"Google":"Google · Sắp có";});
  })();
  load("M1-S09");
  load(appState.activeScreenId);
  window.P2.polish = polish;
})();
