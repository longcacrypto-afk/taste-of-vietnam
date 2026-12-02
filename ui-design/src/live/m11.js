/* M11 live wiring — M11-S01 thực đơn 7 ngày, M11-S02 giỏ đi chợ gộp, M11-S03 tủ lạnh có gì.
 * API: GET/POST/PUT/PATCH /meal-plans/weekly, POST /meal-plans/weekly/days/:date/regenerate,
 * GET /meal-plans/weekly/options (picker "Đổi món": safe catalogue, search, vùng miền, bữa),
 * GET /groceries/consolidated, PATCH/POST/DELETE /groceries/items, GET /meal-plans/fridge-suggestions.
 * Desktop tab 'mealplan': loadLiveMealPlan is replaced (fns). */
(function () {
  const st = { ingredients: [], picker: null, plan: null }; // ingredients typed on M11-S03 (not stored; fridge items come from M18)
  const fail = (ctx, map) => (e) => ctx.status((map && map[e.status]) || "Chưa thực hiện được. Kiểm tra mạng hoặc phiên đăng nhập rồi thử lại.", true);
  const write = async (ctx, job, done, map) => {
    try { ctx.status("Đang xử lý…"); const d = await job(); document.getElementById("p2-action-status")?.remove(); await done?.(d); }
    catch (e) { fail(ctx, map)(e); }
  };
  const allergyText = (d) => (d.applied_allergies || []).length
    ? "Đã loại món có " + d.applied_allergies.map((a) => a.label).join(", ") + " theo nhãn thành phần"
    : "Chưa khai báo dị ứng";
  const subOf = (root, ctx) => ctx.$(".text-center .text-\\[10px\\]", root);

  function dayCard(ctx, tplToday, tplOther, tplVeg, d, i) {
    const tpl = d.is_today ? tplToday : d.all_vegetarian ? tplVeg : tplOther;
    const n = tpl.cloneNode(true);
    const mains = slotsOf(d).map((s) => s.positions.find((p) => p.meal && !p.off)?.meal.name).filter(Boolean);
    ctx.text(ctx.$("b", n), `${d.day} ${d.date_label} · ${mains.join(" · ") || "Chưa có món phù hợp"}`);
    const sub = ctx.$("b + div", n);
    const meals = Object.values(d.meals || {}).filter(Boolean);
    ctx.text(sub, `${d.calories.toLocaleString("vi-VN")} kcal · Chi phí chợ ${ctx.money(d.est_market_cost_vnd)}` + (d.unpriced_count ? ` + ${d.unpriced_count} món chưa có giá` : "") + (meals.length ? " · " + meals.map((m) => m.slot_label).join("/") : ""));
    const pill = n.lastElementChild;
    const label = d.is_today ? "Hôm nay" : d.is_past ? "Đã qua" : d.all_vegetarian ? "Ngày Chay" : "Sắp tới";
    const variant = d.is_today ? "yellow" : d.all_vegetarian ? "mint" : d.is_past ? "dark" : "blue";
    const right = document.createElement("div");
    right.className = "flex flex-col items-end gap-1 shrink-0";
    right.innerHTML = ctx.K.tagPill(ctx.H(label), variant) + (d.is_past ? "" :
      `<button type="button" onclick="P2.live.M11.regen('${ctx.J(d.date)}')" title="Gợi ý lại cả ngày (giữ món đã ghim)" class="px-2 py-0.5 rounded-full bg-white border border-[#E2E8F0] text-[10px] font-bold">🔄 Cả ngày</button>`);
    pill.replaceWith(right);
    n.firstElementChild.classList.add("min-w-0");
    return n;
  }

  // <m11-choose> Per-meal controls: Đổi món (picker), 🎲 Gợi ý khác (that slot only), 📌 ghim
  // (kept when the week is regenerated; a chosen dish is pinned), ✕ bỏ trống, + Thêm món.
  const SLOT_VI = { breakfast: "Sáng", lunch: "Trưa", dinner: "Tối" };
  const REGIONS = [["", "Tất cả miền"], ["bac", "Bắc"], ["trung", "Trung"], ["nam", "Nam"], ["toan_quoc", "Toàn quốc"]];
  const REGION_VI = { bac: "Miền Bắc", trung: "Miền Trung", nam: "Miền Nam", toan_quoc: "Toàn quốc" };
  const mini = "px-1.5 py-0.5 rounded-full bg-white border border-[#E2E8F0] text-[10px] font-bold text-[#334155] hover:border-[#FBBF24] shrink-0";
  function slotControls(ctx, day, slot, desk) {
    const m = day.meals[slot], a = `'${ctx.J(day.date)}','${slot}'${desk ? ",1" : ""}`, cls = desk ? mini.replace("bg-white", "bg-[var(--bg-elevated)]").replace("text-[#334155]", "") : mini;
    if (day.is_past) return "";
    if (!m) return `<button type="button" onclick="P2.live.M11.pickOpen(${a})" class="${cls}">+ Thêm món</button><button type="button" onclick="P2.live.M11.suggest(${a})" aria-label="Gợi ý món cho bữa này" title="Gợi ý món" class="${cls}">🎲</button>`;
    return `<button type="button" onclick="P2.live.M11.pickOpen(${a})" class="${cls}">Đổi món</button>`
      + `<button type="button" onclick="P2.live.M11.suggest(${a})" aria-label="Gợi ý khác" title="Gợi ý khác" class="${cls}">🎲</button>`
      + `<button type="button" onclick="P2.live.M11.lock(${a},${!m.locked})" aria-label="${m.locked ? "Bỏ ghim" : "Ghim món"}" aria-pressed="${!!m.locked}" title="${m.locked ? "Đã ghim: giữ khi lên lại tuần · bấm để bỏ ghim" : "Ghim: giữ món này khi lên lại cả tuần"}" class="${cls}${m.locked ? " !border-[#F59E0B] !bg-[#FEF3C7]" : " opacity-60"}">📌</button>`
      + `<button type="button" onclick="P2.live.M11.removeMeal(${a})" aria-label="Bỏ trống bữa này" title="Bỏ trống bữa này" class="${cls}">✕</button>`;
  }
  // <m11-mam> Mâm cơm: each meal lists its positions (Món mặn / Món canh / Món rau / Tráng miệng,
  // or one Món đơn); every position has Đổi (picker by role), 🎲 Gợi ý khác, 📌 ghim, ✕ tắt (bỏ trống)
  // / Bật, − bớt vị trí; "+ Thêm" adds a position. Unpriced dishes read "chưa có giá đi chợ".
  const ROLE_SHORT = { don: "Món đơn", man: "Mặn", canh: "Canh", rau: "Rau", trang_mieng: "Tráng miệng" };
  const ADD_ROLES = [["man", "Món mặn"], ["canh", "Món canh"], ["rau", "Món rau"], ["trang_mieng", "Tráng miệng"], ["don", "Món đơn"]];
  const slotsOf = (day) => day.slots || Object.entries(day.meals || {}).map(([slot, m]) => ({ slot, positions: [{ pos: "", role: "don", meal: m, off: !m }], cost_vnd: m?.cost_vnd || 0, unpriced_count: 0 }));
  const costText = (ctx, s) => (s.cost_vnd ? ctx.money(s.cost_vnd) : "") + (s.unpriced_count ? (s.cost_vnd ? " + " : "") + s.unpriced_count + " món chưa có giá đi chợ" : "");
  function posControls(ctx, day, slot, p, desk) {
    if (day.is_past || !p.pos) return "";
    const a = `'${ctx.J(day.date)}','${slot}','${ctx.J(p.pos)}',${desk ? 1 : 0}`, cls = desk ? mini.replace("bg-white", "bg-[var(--bg-elevated)]").replace("text-[#334155]", "") : mini;
    const m = p.meal;
    if (p.off) return `<button type="button" onclick="P2.live.M11.posAct(${a},'on')" class="${cls}">Bật</button><button type="button" onclick="P2.live.M11.posAct(${a},'remove')" aria-label="Bớt vị trí này" title="Bớt vị trí này" class="${cls}">−</button>`;
    return `<button type="button" onclick="P2.live.M11.pickOpen('${ctx.J(day.date)}','${slot}',${desk ? 1 : 0},'${ctx.J(p.pos)}')" class="${cls}">${m ? "Đổi" : "+ Chọn"}</button>`
      + `<button type="button" onclick="P2.live.M11.posAct(${a},'suggest')" aria-label="Gợi ý khác" title="Gợi ý khác" class="${cls}">🎲</button>`
      + (m ? `<button type="button" onclick="P2.live.M11.posAct(${a},'${m.locked ? "unlock" : "lock"}')" aria-label="${m.locked ? "Bỏ ghim" : "Ghim món"}" aria-pressed="${!!m.locked}" title="${m.locked ? "Đã ghim: giữ khi lên lại · bấm để bỏ ghim" : "Ghim: giữ món này khi lên lại"}" class="${cls}${m.locked ? " !border-[#F59E0B] !bg-[#FEF3C7]" : " opacity-60"}">📌</button>` : "")
      + `<button type="button" onclick="P2.live.M11.posAct(${a},'off')" aria-label="Bỏ trống vị trí này" title="Bỏ trống (tắt) vị trí này" class="${cls}">✕</button>`;
  }
  function posLine(ctx, day, s, p, desk) {
    const m = p.meal, muted = desk ? "text-[var(--text-muted)]" : "text-[#94A3B8]";
    const name = p.off ? `<span class="italic ${muted}">Đã tắt</span>`
      : m ? `<span class="font-semibold">${m.locked ? "📌 " : ""}${ctx.H(m.name)}</span><span class="${muted}"> · ${m.cost_vnd == null ? "chưa có giá đi chợ" : ctx.H(ctx.money(m.cost_vnd))}</span>`
      : `<span class="italic text-[#B45309]">${ctx.H(p.note || "Chưa có món phù hợp")}</span>`;
    return `<div class="flex items-center gap-1 text-[10px]" data-m11-pos="${ctx.H(p.pos)}"><span class="w-[52px] shrink-0 font-bold ${desk ? "text-[var(--text-muted)]" : "text-[#64748B]"}">${ctx.H(ROLE_SHORT[p.role] || p.role)}</span>`
      + `<span class="flex-1 min-w-0 truncate" title="${ctx.H(m?.name || p.note || "")}">${name}</span><span class="flex gap-0.5 shrink-0">${posControls(ctx, day, s.slot, p, desk)}</span></div>`;
  }
  function addMenu(ctx, day, s, desk) {
    if (day.is_past || !day.slots) return "";
    const has = new Set(s.positions.filter((p) => !p.off).map((p) => p.role));
    const opts = ADD_ROLES.filter(([r]) => !((r === "canh" || r === "don") && has.has(r)));
    return `<select aria-label="Thêm món vào bữa ${ctx.H(SLOT_VI[s.slot] || "")}" onchange="if(this.value)P2.live.M11.posAdd('${ctx.J(day.date)}','${s.slot}',this.value,${desk ? 1 : 0})" class="${desk ? "bg-[var(--bg-elevated)] border-[var(--border-subtle)]" : "bg-white border-[#E2E8F0] text-[#334155]"} border rounded-full text-[10px] font-bold px-1.5 py-0.5 shrink-0"><option value="">+ Thêm món</option>${opts.map(([r, l]) => `<option value="${r}">${l}</option>`).join("")}</select>`;
  }
  function mealBlock(ctx, day, s, desk) {
    const cost = costText(ctx, s);
    return `<div class="space-y-0.5" data-m11-meal="${s.slot}"><div class="flex items-center gap-1 text-[10px]"><span class="font-extrabold">${SLOT_VI[s.slot] || ctx.H(s.slot)}</span>`
      + `<span class="flex-1 min-w-0 truncate ${desk ? "text-[var(--text-muted)]" : "text-[#64748B]"}">${s.positions.length > 1 ? "· mâm " + s.positions.filter((p) => p.meal && !p.off).length + " món" : ""}${cost ? " · " + ctx.H(cost) : ""}</span>${addMenu(ctx, day, s, desk)}</div>`
      + s.positions.map((p) => posLine(ctx, day, s, p, desk)).join("") + "</div>";
  }
  function slotRows(ctx, d) {
    const box = document.createElement("div");
    box.className = "ml-3 pl-2 border-l-2 border-[#FDE68A] space-y-1.5 text-[#0F172A]";
    box.setAttribute("data-m11-slots", d.date);
    box.innerHTML = slotsOf(d).map((s) => mealBlock(ctx, d, s, false)).join("");
    return box;
  }
  // </m11-mam>
  const pickerQs = (p) => new URLSearchParams({ meal: p.meal, limit: "20", offset: String(p.offset), ...(p.role ? { role: p.role } : {}), ...(p.region ? { region: p.region } : {}), ...(p.q ? { q: p.q } : {}) }).toString();
  function pickerList(ctx) {
    const p = st.picker;
    if (!p) return "";
    if (p.loading && !p.items.length) return '<div role="status" class="py-6 text-center text-[#64748B]">Đang tải món…</div>';
    if (p.error) return `<div role="alert" class="py-6 text-center text-[#BE123C]">${ctx.H(p.error)}</div>`;
    if (!p.items.length) return '<div class="py-6 text-center text-[#64748B]">Không có món hợp hồ sơ của bạn với bộ lọc này. Thử bỏ bớt bộ lọc.</div>';
    return p.items.map((it) => {
      const cur = it.dish_id === p.current;
      return `<div class="flex items-center gap-2 py-2 border-b border-[#F1F5F9]">
        <div class="flex-1 min-w-0"><div class="font-bold truncate">${ctx.H(it.name)}${it.is_demo ? ' <span class="px-1.5 rounded-full bg-[#E0F2FE] text-[#075985] text-[9px] font-extrabold">Dữ liệu demo</span>' : ""}</div>
        <div class="text-[10px] text-[#64748B] truncate">${[REGION_VI[it.region], it.meal_slots.map((x) => SLOT_VI[x]).filter(Boolean).join("/"), it.calories ? it.calories + " kcal" : "", it.role_label || "", it.cost_vnd ? "~" + ctx.money(it.cost_vnd) : it.cost_known === false ? "chưa có giá đi chợ" : "", it.vegetarian ? "Chay" : ""].filter(Boolean).map(ctx.H).join(" · ")}</div></div>
        ${cur ? '<span class="px-2 py-1 rounded-full bg-[#F1F5F9] text-[10px] font-bold text-[#64748B]">Đang chọn</span>' : `<button type="button" onclick="P2.live.M11.choose('${ctx.J(it.dish_id)}')" class="px-3 py-1 rounded-full bg-[#FBBF24] text-[#0F172A] text-[11px] font-extrabold">Chọn</button>`}
      </div>`;
    }).join("") + (p.items.length < p.total ? `<button type="button" onclick="P2.live.M11.pickMore()" class="w-full py-2 text-[11px] font-bold text-[#B45309]">${p.loading ? "Đang tải…" : `Xem thêm món (${p.items.length}/${p.total})`}</button>` : "");
  }
  function pickerHtml(ctx) {
    const p = st.picker;
    const chip = (on, act, label) => `<button type="button" onclick="${act}" aria-pressed="${on}" class="px-2.5 py-1 rounded-full border text-[10px] font-bold shrink-0 ${on ? "bg-[#18181B] text-[#FBBF24] border-[#18181B]" : "bg-white text-[#334155] border-[#E2E8F0]"}">${label}</button>`;
    const meals = [[p.slot, "Bữa " + (SLOT_VI[p.slot] || "").toLowerCase()], ...["breakfast", "lunch", "dinner"].filter((x) => x !== p.slot).map((x) => [x, SLOT_VI[x]]), ["all", "Mọi bữa"]];
    return `<div id="m11-picker" class="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-[#0F172A]/45" onclick="if(event.target===this)P2.live.M11.pickClose()">
      <div role="dialog" aria-modal="true" aria-label="Chọn món cho bữa ${ctx.H(SLOT_VI[p.slot] || "")}" class="w-full max-w-[430px] sm:max-w-lg max-h-[86vh] flex flex-col bg-white text-[#0F172A] rounded-t-3xl sm:rounded-3xl shadow-2xl text-xs">
        <div class="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
          <div class="min-w-0"><div class="font-extrabold text-sm truncate">Chọn món · ${ctx.H(p.dayLabel)} · ${ctx.H(SLOT_VI[p.slot] || "")}${p.role ? " · " + ctx.H(ROLE_SHORT[p.role] || "") : ""}</div>
          <div class="text-[10px] text-[#64748B] truncate">${p.currentName ? "Đang có: " + ctx.H(p.currentName) : "Bữa này đang trống"} · món bạn chọn sẽ được ghim 📌</div></div>
          <button type="button" onclick="P2.live.M11.pickClose()" aria-label="Đóng" class="w-8 h-8 shrink-0 rounded-full bg-[#F8FAFC] border border-[#E2E8F0]">✕</button>
        </div>
        <div class="px-4 space-y-2">
          <input id="m11-pick-q" type="search" maxlength="60" value="${ctx.H(p.q)}" oninput="P2.live.M11.pickQ(this.value)" placeholder="Tìm món (vd: phở, canh chua)…" aria-label="Tìm món" class="w-full px-3 py-2 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] text-xs focus:outline-none focus:border-[#FBBF24]"/>
          <div class="flex gap-1.5 overflow-x-auto no-scrollbar" aria-label="Vùng miền">${REGIONS.map(([v, l]) => chip(p.region === v, `P2.live.M11.pickFilter('region','${v}')`, l)).join("")}</div>
          <div class="flex gap-1.5 overflow-x-auto no-scrollbar" aria-label="Bữa">${meals.map(([v, l]) => chip(p.meal === v, `P2.live.M11.pickFilter('meal','${v}')`, l)).join("")}</div>
        </div>
        <div id="m11-pick-list" class="flex-1 overflow-y-auto px-4 mt-1" aria-live="polite">${pickerList(ctx)}</div>
        <div class="px-4 py-3 border-t border-[#F1F5F9] space-y-1.5">
          <div class="flex gap-2">
            <button type="button" onclick="${p.pos ? `P2.live.M11.posAct('${ctx.J(p.date)}','${p.slot}','${ctx.J(p.pos)}',${p.desk ? 1 : 0},'suggest',1)` : `P2.live.M11.suggest('${ctx.J(p.date)}','${p.slot}',${p.desk ? 1 : 0},1)`}" class="flex-1 py-2 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] font-extrabold">🎲 Gợi ý khác</button>
            ${p.current ? `<button type="button" onclick="${p.pos ? `P2.live.M11.posAct('${ctx.J(p.date)}','${p.slot}','${ctx.J(p.pos)}',${p.desk ? 1 : 0},'off',1)` : `P2.live.M11.removeMeal('${ctx.J(p.date)}','${p.slot}',${p.desk ? 1 : 0},1)`}" class="px-3 py-2 rounded-full bg-white border border-[#E2E8F0] font-bold text-[#64748B]">Bỏ trống</button>` : ""}
          </div>
          <div class="text-[10px] text-[#64748B]">${ctx.H(p.note || "Chỉ hiện món có công thức, hợp dị ứng & chế độ ăn của bạn; không có đồ uống.")}</div>
        </div>
      </div></div>`;
  }
  async function pickerFetch(ctx, append) {
    const p = st.picker;
    if (!p) return;
    const ticket = (p.ticket = (p.ticket || 0) + 1);
    p.loading = true; p.error = null;
    if (!append) { p.offset = 0; }
    const list = document.getElementById("m11-pick-list");
    if (list && !append) list.innerHTML = pickerList(ctx);
    try {
      const d = await ctx.api("/meal-plans/weekly/options?" + pickerQs(p));
      if (st.picker !== p || p.ticket !== ticket) return;
      p.items = append ? p.items.concat(d.items) : d.items; p.total = d.total;
      if ((d.applied_allergies || []).length) p.note = "Đã loại món có " + d.applied_allergies.map((a) => a.label).join(", ") + " · chỉ món có công thức, không có đồ uống.";
    } catch (e) {
      if (st.picker !== p) return;
      p.error = e?.status === 401 ? "Đăng nhập để chọn món cho thực đơn của bạn." : "Chưa tải được danh sách món. Kiểm tra mạng rồi thử lại.";
    }
    p.loading = false;
    const l2 = document.getElementById("m11-pick-list");
    if (l2) l2.innerHTML = pickerList(ctx);
  }
  const afterWrite = (ctx, desk) => () => { if (desk) window.loadLiveMealPlan?.(); else ctx.reload("M11-S01"); };
  const patchSlot = (ctx, date, slot, val) => ctx.api("/meal-plans/weekly", "PATCH", { days: [{ date, meals: { [slot]: val } }] });
  const posApi = (ctx, date, slot, body) => ctx.api("/meal-plans/weekly/days/" + encodeURIComponent(date) + "/meals/" + slot, "POST", body);
  const CHOOSE_ERR = { 400: "Bữa này đã có món loại này (một bữa chỉ một món canh) hoặc đã đủ món.", 409: "Món này đã có trong bữa.", 401: "Đăng nhập để lưu thực đơn của bạn.", 422: "Món này không hợp hồ sơ của bạn (dị ứng, chế độ ăn, ngân sách hoặc chưa có công thức).", 404: "Không tìm thấy món này nữa." };
  // </m11-choose>

  window.TOV_LIVE.register("M11", {
    screens: {
      "M11-S01": {
        load: (ctx) => ctx.api("/meal-plans/weekly"),
        bind(html, d, ctx) {
          if (!d?.days?.length) return ctx.stateHtml("M11-S01", "empty");
          const root = ctx.dom(html);
          ctx.text(subOf(root, ctx), `M11-S01 · ${d.servings} người · ${d.weekly_budget_vnd ? "Ngân sách " + ctx.money(d.weekly_budget_vnd) : "Ước tính " + ctx.money(d.total_cost_vnd)} / tuần`);
          const tipBox = ctx.$(".flex-1.border", root);
          if (tipBox) {
            ctx.text(tipBox.firstElementChild, `Bếp lên lịch 7 ngày (${d.meals_per_day === 3 ? "Sáng/Trưa/Tối" : "Trưa + Tối"}) cho ${d.servings} người!`);
            ctx.text(tipBox.lastElementChild, `${d.distinct_dishes} món khác nhau từ thực đơn có công thức · ${allergyText(d)}.` + (d.over_budget ? " Vượt ngân sách tuần — bấm Lên lại." : "") + (d.cost_note ? " " + d.cost_note + "." : ""));
          }
          const list = ctx.$(":scope > .space-y-2", root);
          const cards = [...list.children];
          const [t0, t1, t2] = cards;
          cards.forEach((c) => c.remove());
          st.plan = d;
          // One wrapper per day (day card + its mâm rows): same look on phones (space-y-2 inside);
          // on wide screens (web-app ≥1024px, body[data-web-layout="week"]) the list is a 2-column grid.
          list.setAttribute("data-m11-week", "");
          d.days.forEach((day, i) => {
            const w = document.createElement("div");
            w.className = "space-y-2";
            w.setAttribute("data-m11-daycard", day.date);
            if (day.is_today) w.setAttribute("data-m11-today", "");
            w.append(dayCard(ctx, t0, t1, t2, day, i), slotRows(ctx, day));
            list.append(w);
          });
          list.insertAdjacentHTML("beforebegin", `<div class="flex items-center justify-between gap-2 text-[11px]">
            <div class="flex items-center gap-1.5 font-bold">👥 <button type="button" onclick="P2.live.M11.servings(${d.servings - 1})" ${d.servings <= 1 ? "disabled" : ""} class="w-6 h-6 rounded-full border border-[#E2E8F0]">−</button><span>${ctx.H(d.servings)} người</span><button type="button" onclick="P2.live.M11.servings(${d.servings + 1})" ${d.servings >= 12 ? "disabled" : ""} class="w-6 h-6 rounded-full border border-[#E2E8F0]">+</button></div>
            <button type="button" onclick="P2.live.M11.regenAll()" title="Món đã ghim 📌 được giữ" class="px-3 py-1 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] font-bold">🔄 Lên lại cả tuần</button></div>
            <div class="text-[10px] text-[#64748B]">Trưa/Tối là <b>mâm cơm</b> (mặn + canh + rau) · bấm <b>Đổi</b> để tự chọn từng món, <b>+ Thêm món</b> để thêm vị trí · 📌 món đã ghim${d.locked_meals ? " (" + ctx.H(d.locked_meals) + ")" : ""} được giữ khi lên lại cả tuần.</div>`);
          if (d.replaced_for_safety) list.insertAdjacentHTML("beforebegin", `<div class="text-[10px] text-[#B45309]">Đã thay ${ctx.H(d.replaced_for_safety)} bữa không còn hợp hồ sơ của bạn.</div>`);
          return root;
        },
      },
      "M11-S02": {
        load: (ctx) => ctx.api("/groceries/consolidated"),
        bind(html, d, ctx) {
          const root = ctx.dom(html);
          ctx.text(subOf(root, ctx), `M11-S02 · Đã gộp ${d.days_count} ngày (${d.to_buy_count} mục cần mua)`);
          const box = ctx.$(":scope > .rounded-3xl", root);
          if (!d.aisles?.length) { box.innerHTML = ctx.stateHtml("M11-S02", "empty"); return root; }
          const head = box.children[0], rowMid = box.children[1], rowLast = box.children[box.children.length - 1];
          const boxes = d.aisles.map((a) => {
            const b = box.cloneNode(false);
            const h = head.cloneNode(true);
            ctx.text(ctx.$("b", h), a.label);
            h.lastElementChild.outerHTML = ctx.K.tagPill(ctx.H(a.est_cost_vnd ? ctx.money(a.est_cost_vnd) : a.items.length + " mục"), a.id === "extra" ? "blue" : "yellow");
            b.append(h);
            a.items.forEach((it, i) => {
              const r = (i === a.items.length - 1 ? rowLast : rowMid).cloneNode(true);
              const done = it.checked || it.in_fridge;
              r.classList.add("cursor-pointer", "gap-2", "w-full", "text-left");
              r.setAttribute("onclick", it.in_fridge ? "" : `P2.live.M11.check('${ctx.J(it.id)}', ${!it.checked})`);
              const why = it.extra ? "tự thêm" : it.in_fridge ? "có trong tủ lạnh" : (it.dishes || []).join(", ");
              r.firstElementChild.innerHTML = `${done ? "✓" : "☐"} <span class="${done ? "line-through text-[#94A3B8]" : ""}">${ctx.H(it.name)}</span> <span class="text-[10px] text-[#64748B]">(${ctx.H(why)})</span>`;
              const amt = it.in_fridge ? "🧊" : it.amount == null ? "" : `${it.partly_in_fridge ? it.to_buy_amount + " " + it.to_buy_unit : it.amount + " " + it.unit}`;
              ctx.text(r.lastElementChild, amt);
              r.lastElementChild.classList.add("shrink-0");
              if (it.extra) r.lastElementChild.insertAdjacentHTML("afterend", `<button type="button" onclick="event.stopPropagation();P2.live.M11.removeItem('${ctx.J(it.id)}')" aria-label="Xoá" class="text-[#94A3B8] px-1">✕</button>`);
              b.append(r);
            });
            return b;
          });
          box.replaceWith(...boxes);
          const btn = ctx.$(":scope > button", root);
          btn.insertAdjacentHTML("beforebegin", `<div class="flex gap-2"><input id="m11-add-name" maxlength="60" placeholder="Thêm món cần mua (vd: Hành lá)" class="flex-1 min-w-0 px-3 py-2 rounded-full border border-[#E2E8F0] text-xs"/><button type="button" onclick="P2.live.M11.addItem()" class="px-4 py-2 rounded-full bg-[#18181B] text-white font-bold">Thêm</button></div>
            <div class="text-[10px] text-[#64748B]">${ctx.H(d.checked_count)}/${ctx.H(d.to_buy_count)} đã mua · Ước tính ${ctx.H(ctx.money(d.est_cost_vnd))} · ${ctx.H(d.cost_note)} · Đã trừ ${ctx.H(d.in_fridge_count)} mục có trong tủ lạnh (${ctx.H(d.fridge_count)} món trong tủ)</div>`);
          return root;
        },
      },
      "M11-S03": {
        key: () => st.ingredients.join(","),
        load: (ctx) => ctx.api("/meal-plans/fridge-suggestions?ingredients=" + encodeURIComponent(st.ingredients.join(","))),
        bind(html, d, ctx) {
          const root = ctx.dom(html);
          const grid = ctx.$(".grid-cols-4", root);
          const tiles = [...grid.children], hot = tiles[0], cold = tiles[tiles.length - 1];
          tiles.forEach((t) => t.remove());
          d.fridge.forEach((f) => {
            const n = (f.expiring_soon ? hot : cold).cloneNode(true);
            const im = ctx.$("img", n);
            if (f.img_key) im.setAttribute("data-img", f.img_key);
            else im.outerHTML = '<div class="w-10 h-10 rounded-full mx-auto mb-1 bg-white flex items-center justify-center text-lg">🥬</div>';
            const qty = f.quantity != null && f.quantity !== "" ? ` (${f.quantity}${f.unit ? " " + f.unit : ""})` : "";
            ctx.text(ctx.$("b", n), f.name + qty);
            if (f.source === "query") n.insertAdjacentHTML("beforeend", `<button type="button" onclick="P2.live.M11.dropIng('${ctx.J(f.name)}')" class="block mx-auto text-[10px] text-[#64748B]">✕ bỏ</button>`);
            else if (f.expiring_soon) n.insertAdjacentHTML("beforeend", '<div class="text-[9px] text-[#B45309] font-bold">Sắp hết hạn</div>');
            grid.append(n);
          });
          if (!d.fridge.length) grid.outerHTML = `<div class="p-3 rounded-2xl bg-[#F8FAFC] border border-dashed border-[#E2E8F0] text-center text-[11px] text-[#64748B]">Tủ lạnh chưa có món nào. Thêm đồ trong mục Tủ lạnh, hoặc nhập nhanh nguyên liệu đang có bên dưới.</div>`;
          const card = ctx.$("[onclick*=\"M2-S04\"]", root);
          card.insertAdjacentHTML("beforebegin", `<div class="flex gap-2"><input id="m11-ing" maxlength="60" placeholder="Nhập nguyên liệu đang có (vd: Trứng, Cà chua)" class="flex-1 min-w-0 px-3 py-2 rounded-full border border-[#E2E8F0] text-xs"/><button type="button" onclick="P2.live.M11.addIng()" class="px-4 py-2 rounded-full bg-[#18181B] text-white font-bold">Thêm</button></div>`);
          if (!d.suggestions.length) {
            card.outerHTML = `<div class="p-3.5 rounded-2xl bg-[#EFF6FF] border border-[#DBEAFE] text-[11px] text-[#1D4ED8]">${d.fridge.length ? "Chưa có món an toàn nào dùng được các nguyên liệu này." : "Thêm nguyên liệu để Măm gợi ý món nấu ngay."} ${ctx.H(allergyText(d))}.</div>`;
            return root;
          }
          d.suggestions.forEach((s, i) => {
            const n = i === 0 ? card : card.cloneNode(true);
            n.setAttribute("onclick", `P2.live.M11.cook('${ctx.J(s.dish_id)}')`);
            ctx.text(ctx.$("b", n), (i === 0 ? "Gợi ý nấu ngay: " : "") + s.name);
            ctx.text(ctx.$("b + div", n), `Khớp ${s.match_pct}% nguyên liệu sẵn có` + (s.prep_minutes ? ` · Nấu ${s.prep_minutes} phút` : "")
              + (s.uses_expiring.length ? ` · Dùng ${s.uses_expiring.join(", ")} sắp hết hạn` : "")
              + (s.missing.length ? ` · Cần thêm: ${s.missing.join(", ")}` : ""));
            if (i > 0) root.append(n);
          });
          root.insertAdjacentHTML("beforeend", `<div class="text-[10px] text-[#64748B]">${ctx.H(allergyText(d))}.</div>`);
          return root;
        },
      },
    },
    actions: {
      regen(ctx, date) { write(ctx, () => ctx.api("/meal-plans/weekly/days/" + encodeURIComponent(date) + "/regenerate", "POST", {}), () => ctx.reload()); },
      pickOpen(ctx, date, slot, desk, pos) {
        const day = (st.plan?.days || []).find((x) => x.date === date);
        const ps = pos ? slotsOf(day || {}).find((x) => x.slot === slot)?.positions.find((x) => x.pos === pos) : null;
        const m = ps ? ps.meal : day?.meals?.[slot] || null;
        st.picker = { date, slot, pos: pos || null, role: ps?.role || null, desk: !!desk, q: "", region: "", meal: ps?.role === "trang_mieng" ? "all" : slot, offset: 0, items: [], total: 0, current: m?.dish_id || null, currentName: m?.name || null,
          dayLabel: day ? `${day.day} ${day.date_label}` : date };
        document.getElementById("m11-picker")?.remove();
        document.body.insertAdjacentHTML("beforeend", pickerHtml(ctx));
        pickerFetch(ctx, false);
        if (!window.matchMedia?.("(pointer: coarse)").matches) document.getElementById("m11-pick-q")?.focus();
      },
      pickClose() { st.picker = null; document.getElementById("m11-picker")?.remove(); },
      pickQ(ctx, v) {
        const p = st.picker; if (!p) return;
        p.q = String(v || "").trim().slice(0, 60);
        clearTimeout(p.timer); p.timer = setTimeout(() => pickerFetch(ctx, false), 300);
      },
      pickFilter(ctx, key, v) {
        const p = st.picker; if (!p) return;
        p[key] = v;
        const q = document.getElementById("m11-pick-q")?.value || p.q;
        document.getElementById("m11-picker")?.remove();
        p.q = q; document.body.insertAdjacentHTML("beforeend", pickerHtml(ctx));
        pickerFetch(ctx, false);
      },
      pickMore(ctx) { const p = st.picker; if (!p || p.loading) return; p.offset = p.items.length; pickerFetch(ctx, true); },
      choose(ctx, dishId) {
        const p = st.picker; if (!p) return;
        const job = p.pos ? () => posApi(ctx, p.date, p.slot, { action: "set", pos: p.pos, dish_id: dishId }) : () => patchSlot(ctx, p.date, p.slot, dishId);
        write(ctx, job, (d) => { M11.actions.pickClose(); if (d?.note) ctx.status(d.note); afterWrite(ctx, p.desk)(); }, CHOOSE_ERR);
      },
      suggest(ctx, date, slot, desk, fromPicker) {
        write(ctx, () => ctx.api("/meal-plans/weekly/days/" + encodeURIComponent(date) + "/regenerate", "POST", { slot }), (d) => {
          if (fromPicker) M11.actions.pickClose();
          if (d?.note) ctx.status(d.note);
          afterWrite(ctx, desk)();
        }, CHOOSE_ERR);
      },
      posAct(ctx, date, slot, pos, desk, action, fromPicker) {
        write(ctx, () => posApi(ctx, date, slot, { action, pos }), (d) => { if (fromPicker) M11.actions.pickClose(); if (d?.note) ctx.status(d.note); afterWrite(ctx, desk)(); }, CHOOSE_ERR);
      },
      posAdd(ctx, date, slot, role, desk) {
        write(ctx, () => posApi(ctx, date, slot, { action: "add", role }), (d) => { if (d?.note) ctx.status(d.note); afterWrite(ctx, desk)(); }, CHOOSE_ERR);
      },
      lock(ctx, date, slot, desk, on) {
        if (typeof desk === "boolean") { on = desk; desk = 0; }
        write(ctx, () => patchSlot(ctx, date, slot, { locked: !!on }), afterWrite(ctx, desk), CHOOSE_ERR);
      },
      removeMeal(ctx, date, slot, desk, fromPicker) {
        write(ctx, () => patchSlot(ctx, date, slot, null), () => { if (fromPicker) M11.actions.pickClose(); afterWrite(ctx, desk)(); }, CHOOSE_ERR);
      },
      regenAll(ctx) { write(ctx, () => ctx.api("/meal-plans/weekly", "POST", {}), () => ctx.reload()); },
      servings(ctx, n) {
        if (n < 1 || n > 12) return;
        write(ctx, () => ctx.api("/meal-plans/weekly", "POST", { servings: n }), () => ctx.reload());
      },
      check(ctx, id, v) {
        write(ctx, () => ctx.api("/groceries/items/" + encodeURIComponent(id), "PATCH", { checked: v }), () => ctx.reload(), { 404: "Mục này không còn trong giỏ. Đang tải lại." });
      },
      addItem(ctx) {
        const el = document.getElementById("m11-add-name"), name = (el?.value || "").trim();
        if (!name) return ctx.status("Nhập tên món cần mua trước khi bấm Thêm.");
        write(ctx, () => ctx.api("/groceries/items", "POST", { name }), () => ctx.reload());
      },
      removeItem(ctx, id) { write(ctx, () => ctx.api("/groceries/items/" + encodeURIComponent(id), "DELETE"), () => ctx.reload()); },
      addIng(ctx) {
        const el = document.getElementById("m11-ing");
        const names = (el?.value || "").split(",").map((s) => s.trim()).filter(Boolean);
        if (!names.length) return ctx.status("Nhập ít nhất một nguyên liệu.");
        st.ingredients = [...new Set([...st.ingredients, ...names])].slice(0, 30);
        ctx.reload("M11-S03");
      },
      dropIng(ctx, name) { st.ingredients = st.ingredients.filter((n) => n !== name); ctx.reload("M11-S03"); },
      cook(ctx, dishId) { ctx.state.dish = dishId; ctx.goScreen("M2-S04"); },
      setIngredients(ctx, list) { st.ingredients = (list || []).slice(0, 30); },
    },
    fns: {
      // Desktop Live App tab 'mealplan' (#lpanel-mealplan): same API as M11-S01/S02.
      async loadLiveMealPlan(ctx) {
        const c = document.getElementById("live-mealplan-container");
        if (!c) return;
        const panel = document.getElementById("lpanel-mealplan");
        c.innerHTML = '<div class="text-center py-10 text-xs text-[var(--text-muted)]">Đang tải thực đơn tuần 7 ngày & giỏ đi chợ...</div>';
        let d;
        try { d = await ctx.api("/meal-plans/weekly"); st.plan = d; }
        catch (e) { c.innerHTML = '<div class="text-center py-10 text-xs text-[var(--text-muted)]">Chưa tải được thực đơn. <button type="button" onclick="loadLiveMealPlan()" class="underline font-bold">Thử lại</button></div>'; return; }
        const H = ctx.H, J = ctx.J, money = ctx.money, g = d.groceries;
        const badge = panel?.querySelector(":scope > .flex > span");
        if (badge) badge.textContent = (d.weekly_budget_vnd ? "Ngân sách tuần: " + money(d.weekly_budget_vnd) + " · " : "") + "Ước tính chợ: ~" + money(d.total_cost_vnd) + (d.over_budget ? " · Vượt ngân sách" : "") + (d.cost_note ? " · " + d.cost_note : "");
        const sub = panel?.querySelector(":scope > .flex p");
        if (sub) sub.textContent = `${d.servings} người · Trung bình ${Math.round(d.total_calories / 7).toLocaleString("vi-VN")} kcal/ngày/người · ${allergyText(d)} · Đã trừ nguyên liệu có trong tủ lạnh`;
        c.innerHTML = `
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="font-bold">👥 Số người:</span>
            ${[1, 2, 3, 4, 6].map((n) => `<button type="button" onclick="P2.live.M11.deskServings(${n})" class="px-3 py-1 rounded-full border ${n === d.servings ? "bg-[#FBBF24] text-[#0F172A] border-[#F59E0B]" : "border-[var(--border-subtle)]"} font-bold">${n}</button>`).join("")}
            <button type="button" onclick="P2.live.M11.deskRegenAll()" class="ml-auto px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-bold">🔄 Lên lại cả tuần</button>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            ${d.days.map((day) => `
              <div class="genui-card p-3 rounded-2xl space-y-2 border ${day.is_today ? "border-[#F59E0B]" : "border-[var(--border-subtle)]"}" data-m11-day="${H(day.date)}">
                <div class="flex items-center justify-between gap-2"><span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#FBBF24]/20 text-[#B45309]">${H(day.day)} ${H(day.date_label)}${day.is_today ? " · Hôm nay" : ""}</span>
                ${day.is_past ? "" : `<button type="button" onclick="P2.live.M11.deskRegen('${J(day.date)}')" title="Gợi ý lại cả ngày (giữ món đã ghim)" class="text-[10px] font-bold underline">🔄 Cả ngày</button>`}</div>
                ${slotsOf(day).map((s) => mealBlock(ctx, day, s, true)).join('<div class="border-t border-[var(--border-subtle)]"></div>')}
                <div class="flex justify-between text-[10px]"><span class="text-[var(--text-muted)]">🔥 ${H(day.calories.toLocaleString("vi-VN"))} kcal/người</span>
                <span class="font-bold text-[#22C55E]">${H(money(day.est_market_cost_vnd))}${day.unpriced_count ? ` <span class="font-normal text-[var(--text-muted)]">+ ${H(day.unpriced_count)} món chưa có giá</span>` : ""}</span></div>
              </div>`).join("")}
          </div>
          <div class="genui-card p-4 rounded-2xl space-y-3 mt-4">
            <div class="font-extrabold text-xs text-[#FBBF24]">🛒 Giỏ đi chợ gộp (Đã khấu trừ nguyên liệu có sẵn trong tủ lạnh): ${H(g.checked_count)}/${H(g.to_buy_count)} đã mua · ~${H(money(g.est_cost_vnd))}</div>
            ${g.aisles.map((a) => `<div class="space-y-1.5"><div class="text-[11px] font-bold text-[var(--text-muted)]">${H(a.label)}${a.est_cost_vnd ? " · " + H(money(a.est_cost_vnd)) : ""}</div><div class="flex flex-wrap gap-2 text-xs">
              ${a.items.map((it) => `<button type="button" ${it.in_fridge ? "disabled" : `onclick="P2.live.M11.deskCheck('${J(it.id)}', ${!it.checked})"`} class="px-2.5 py-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-medium ${it.checked || it.in_fridge ? "line-through opacity-60" : ""}">
                ${it.checked ? "✓ " : it.in_fridge ? "🧊 " : ""}${H(it.name)}${it.amount == null ? "" : ": " + H(it.partly_in_fridge ? it.to_buy_amount + " " + it.to_buy_unit : it.amount + " " + it.unit)}</button>`).join("")}
            </div></div>`).join("")}
            <div class="text-[10px] text-[var(--text-muted)]">${H(g.cost_note)} · ${H(g.fridge_count)} món trong tủ lạnh</div>
          </div>`;
      },
    },
  });
  // Desktop actions reuse the same endpoints, then redraw the tab.
  const M11 = window.TOV_LIVE.modules.M11;
  const desk = (job) => (ctx, ...a) => write(ctx, () => job(ctx, ...a), () => window.loadLiveMealPlan());
  Object.assign(M11.actions, {
    deskServings: desk((ctx, n) => ctx.api("/meal-plans/weekly", "POST", { servings: n })),
    deskRegenAll: desk((ctx) => ctx.api("/meal-plans/weekly", "POST", {})),
    deskRegen: desk((ctx, date) => ctx.api("/meal-plans/weekly/days/" + encodeURIComponent(date) + "/regenerate", "POST", {})),
    deskCheck: desk((ctx, id, v) => ctx.api("/groceries/items/" + encodeURIComponent(id), "PATCH", { checked: v })),
  });
})();
