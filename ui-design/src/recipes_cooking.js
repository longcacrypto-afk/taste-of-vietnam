/* RECIPES & COOKING MODE (UI side) — docs/RECIPES_COOKING.md
 * window.TOV_COOK binds two ORIGINAL templates to the recipe API (spec ids in brackets):
 *   M2-S06 "Quy Đổi Khẩu Phần"  [spec M2-S05]  ← GET /dishes/:id + GET /dishes/:id/recipe?servings&start&eat_at
 *   M2-S07 "Step by Step Cooking" [spec M2-S06] ← same data; finish → POST /dishes/:id/cooked
 * product_runtime.js loads the data (config "cook:…") and calls TOV_COOK.bind(id, root, d, h)
 * with its helpers h = {H, K, $, $$, img, text, money, api, action, status, paint, goScreen,
 * reload, invalidate, allergyVi, appState}. Everything shown comes from the API answer; nothing
 * is invented. Cooking progress lives in localStorage "tov_cook_<dishId>" so a reload resumes.
 * "💬 Hỏi Măm" (both screens): a small box (chips + input + short answer) → POST /dishes/:id/recipe/ask.
 * Loaded before product_runtime.js (ui-design/build.js runtimeFiles).
 */
(function () {
  const KEY = (id) => "tov_cook_" + id;
  const C = (window.TOV_COOK = window.TOV_COOK || {});
  let H0 = null; // last helpers from product_runtime
  let cur = null; // {dishId, servings, steps:[{step,title,duration_min}], name}
  let tick = null, lock = null, audio = null;
  C.eat = ""; // "ăn lúc" HH:MM (M2-S06 input)

  // ── pure helpers (tests/ui-recipes-cooking.test.js) ──────────────────────
  const pad = (n) => String(n).padStart(2, "0");
  C.fmt = function (ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h ? h + ":" + pad(m) + ":" + pad(r) : pad(m) + ":" + pad(r);
  };
  C.nowClock = (d = new Date()) => pad(d.getHours()) + ":" + pad(d.getMinutes());
  C.clockText = (c) => (c && c.time ? c.time + (c.day_offset > 0 ? " (hôm sau)" : c.day_offset < 0 ? " (hôm trước)" : "") : "");
  C.minutes = (m) => (m >= 60 ? Math.floor(m / 60) + " giờ" + (m % 60 ? " " + (m % 60) + " phút" : "") : m + " phút");
  /** Remaining ms of a saved timer at time `now`. */
  C.left = function (t, now = Date.now()) {
    if (!t) return null;
    if (t.running) return Math.max(0, t.ends - now);
    return Math.max(0, t.left);
  };
  C.blank = (dishId, servings) => ({ v: 1, dish_id: dishId, servings, done: [], timers: {}, at: Date.now() });
  C.read = function (dishId) {
    try {
      const s = JSON.parse(localStorage.getItem(KEY(dishId)) || "null");
      return s && s.v === 1 && Array.isArray(s.done) && s.timers && typeof s.timers === "object" ? s : null;
    } catch (_) { return null; }
  };
  C.write = function (s) {
    s.at = Date.now();
    try { localStorage.setItem(KEY(s.dish_id), JSON.stringify(s)); } catch (_) {}
    return s;
  };
  C.clear = function (dishId) { try { localStorage.removeItem(KEY(dishId)); } catch (_) {} };
  const hasProgress = (s) => !!s && (s.done.length > 0 || Object.keys(s.timers).length > 0);
  /** Servings to load on M2-S07: an unfinished cook resumes with the servings it started with. */
  C.servingsFor = function (dishId, current) {
    const s = C.read(dishId);
    return hasProgress(s) && Number.isInteger(s.servings) && s.servings >= 1 && s.servings <= 10 ? s.servings : current;
  };
  /** Key part for the loader cache (eat-at time changes the "bắt đầu lúc" answer). */
  C.key = () => C.eat || "";
  C.query = (servings) => "?servings=" + servings + "&start=" + encodeURIComponent(C.nowClock()) + (C.eat ? "&eat_at=" + encodeURIComponent(C.eat) : "");
  /** Mark/unmark a step done; returns the new state. */
  C.toggleDone = function (s, step) {
    const i = s.done.indexOf(step);
    if (i >= 0) s.done.splice(i, 1); else { s.done.push(step); delete s.timers[step]; }
    return s;
  };
  /** Start or pause one step's countdown (several can run at once). */
  C.toggleTimer = function (s, step, minutes, now = Date.now()) {
    const t = s.timers[step];
    if (!t) s.timers[step] = { running: true, ends: now + minutes * 60000, left: minutes * 60000, fin: false };
    else if (t.running) { t.left = Math.max(0, t.ends - now); t.running = false; }
    else if (t.left > 0) { t.running = true; t.ends = now + t.left; t.fin = false; }
    else s.timers[step] = { running: true, ends: now + minutes * 60000, left: minutes * 60000, fin: false };
    return s;
  };
  /** Timers that reached zero since the last check (marks them finished). */
  C.expire = function (s, now = Date.now()) {
    const out = [];
    for (const [k, t] of Object.entries(s.timers)) if (t.running && t.ends <= now) { t.running = false; t.left = 0; t.fin = true; out.push(Number(k)); }
    return out;
  };

  // ── side effects (degrade quietly when the browser lacks them) ───────────
  async function wake(on) {
    try {
      if (on && !lock && navigator.wakeLock && document.visibilityState === "visible") {
        lock = await navigator.wakeLock.request("screen");
        lock.addEventListener?.("release", () => { lock = null; });
      } else if (!on && lock) { await lock.release(); lock = null; }
    } catch (_) { lock = null; }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && window.appState?.activeScreenId === "M2-S07" && cur) wake(true);
  });
  function sound() {
    try {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return null;
      audio = audio || new A();
      if (audio.state === "suspended") audio.resume();
      return audio;
    } catch (_) { return null; }
  }
  function alarm(step) {
    const a = sound();
    if (a) {
      try {
        [0, 0.45, 0.9].forEach((t) => {
          const o = a.createOscillator(), g = a.createGain();
          o.frequency.value = 880; o.connect(g); g.connect(a.destination);
          g.gain.setValueAtTime(0.25, a.currentTime + t);
          o.start(a.currentTime + t); o.stop(a.currentTime + t + 0.3);
        });
      } catch (_) {}
    }
    try { navigator.vibrate && navigator.vibrate([300, 150, 300, 150, 300]); } catch (_) {}
    const st = cur?.steps.find((x) => x.step === step);
    H0?.status("⏰ Hết giờ bước " + step + (st ? ": " + st.title : "") + ".");
  }
  function run() {
    if (tick) return;
    tick = setInterval(() => {
      if (!cur) return stop();
      const s = C.read(cur.dishId);
      if (!s) return stop();
      const ended = C.expire(s);
      if (ended.length) { C.write(s); ended.forEach(alarm); if (window.appState?.activeScreenId === "M2-S07") H0?.paint(); }
      document.querySelectorAll("[data-cook-timer]").forEach((el) => {
        const t = s.timers[el.getAttribute("data-cook-timer")];
        if (t) el.textContent = "⏱️ " + C.fmt(C.left(t)) + (t.running ? " · đang đếm" : t.fin ? " · hết giờ" : " · tạm dừng");
      });
      if (!Object.values(s.timers).some((t) => t.running)) stop();
    }, 500);
  }
  function stop() { clearInterval(tick); tick = null; }

  // ── actions (onclick in the bound templates) ─────────────────────────────
  const state = () => {
    if (!cur) return null;
    const s = C.read(cur.dishId);
    return s && (s.servings === cur.servings || hasProgress(s)) ? s : C.blank(cur.dishId, cur.servings);
  };
  C.eatAt = function (v) {
    C.eat = /^([01]\d|2[0-3]):[0-5]\d$/.test(v || "") ? v : "";
    H0?.reload("M2-S06");
  };
  C.timer = function (step) {
    const s = state(), st = cur?.steps.find((x) => x.step === step);
    if (!s || !st || !(st.duration_min > 0)) return;
    sound(); // unlock audio on this tap so the end beep can play
    C.write(C.toggleTimer(s, step, st.duration_min));
    wake(true);
    run();
    H0.paint();
  };
  C.reset = function (step) {
    const s = state();
    if (!s) return;
    delete s.timers[step];
    C.write(s);
    H0.paint();
  };
  C.done = function (step) {
    const s = state();
    if (!s) return;
    C.write(C.toggleDone(s, step));
    H0.paint();
  };
  C.restart = function () {
    if (!cur) return;
    C.clear(cur.dishId);
    stop();
    H0.paint();
  };
  C.finish = function () {
    if (!cur || !H0) return;
    const { dishId, servings } = cur;
    H0.action(
      () => H0.api("/dishes/" + encodeURIComponent(dishId) + "/cooked", "POST", { servings }),
      (r) => {
        C.clear(dishId);
        stop();
        wake(false);
        H0.invalidate(["history", "today"]);
        const n = r?.home_cook?.streak_days;
        H0.goScreen("M3-S07");
        H0.status("Đã lưu \"đã nấu\" " + (r?.recorded?.dish_name || "") + " cho " + servings + " người" + (n ? " · chuỗi tự nấu " + n + " ngày" : "") + ".");
      },
    );
  };

  // ── 💬 Hỏi Măm khi nấu (small control inside M2-S06 / M2-S07, no new screen) ─────────
  // POST /dishes/:id/recipe/ask {question, step, servings, quick} → {reply, ai_label, offline, warnings}.
  // The server checks every answer against the user's allergies/diet; the UI only shows it.
  C.QUICK = [
    { kind: "substitute", label: "Thay nguyên liệu này bằng gì?" },
    { kind: "heat", label: "Lửa to hay nhỏ?" },
    { kind: "time", label: "Bước này mất bao lâu?" },
    { kind: "done", label: "Làm sao biết đã chín/xong?" },
  ];
  C.ask = { open: false, q: "", loading: false, answer: null, err: "", step: null, dishId: null, asked: "" };
  let askCtx = null; // {dishId, servings, steps:[{step,title}], screen, active}
  C.askState = (dishId) => {
    if (C.ask.dishId !== dishId) C.ask = { open: false, q: "", loading: false, answer: null, err: "", step: null, dishId, asked: "" };
    return C.ask;
  };
  /** Step the question is about: chosen in the box, else the active step (M2-S07), else none. */
  C.askStepNo = () => (C.ask.step === "" ? null : C.ask.step != null ? C.ask.step : askCtx?.active ?? null);
  C.askBody = function (question, quick) {
    const b = { question: String(question || "").slice(0, 300) };
    const st = C.askStepNo();
    if (st != null) b.step = st;
    if (askCtx?.servings) b.servings = askCtx.servings;
    if (quick) b.quick = quick;
    return b;
  };
  C.askHtml = function (H) {
    const a = C.ask, ctx = askCtx || { steps: [] };
    const st = C.askStepNo();
    const stepObj = ctx.steps.find((x) => x.step === st);
    const about = stepObj ? "về bước " + stepObj.step + ": " + stepObj.title : ctx.screen === "M2-S06" ? "về nguyên liệu, khẩu phần" : "về món đang nấu";
    const btn = "px-2.5 py-1 rounded-full border border-[#E2E8F0] bg-white text-[10px] font-bold shrink-0";
    let body = "";
    if (a.open) {
      const opts = ['<option value="">Cả món</option>'].concat(ctx.steps.map((x) => `<option value="${H(x.step)}"${x.step === st ? " selected" : ""}>Bước ${H(x.step)} · ${H(x.title)}</option>`)).join("");
      const ans = a.loading
        ? '<div role="status" class="text-[#64748B]">Măm đang nghĩ…</div>'
        : a.err
          ? `<div role="alert" class="text-[#BE123C]">${H(a.err)}</div>`
          : a.answer
            ? `<div class="space-y-1">${a.asked ? `<div class="text-[10px] text-[#64748B]">Bạn hỏi: ${H(a.asked)}</div>` : ""}<div data-cook-ask-reply class="whitespace-pre-line text-[#0F172A]">${H(a.answer.answer || a.answer.reply || "")}</div>
              ${(a.answer.warnings || []).map((w) => `<div data-cook-ask-warn role="alert" class="p-1.5 rounded-lg bg-[#FEE2E2] text-[#991B1B] font-bold text-[10px]">${H(w)}</div>`).join("")}
              <div class="flex items-center gap-1.5 text-[9px] text-[#64748B]"><span data-cook-ask-source class="px-1.5 py-0.5 rounded-full ${a.answer.offline ? "bg-[#F1F5F9] text-[#475569]" : "bg-[#FEF3C7] text-[#B45309]"} font-extrabold">${H(a.answer.ai_label || "")}</span>${a.answer.offline ? "<span>Đang offline: trả lời từ dữ liệu công thức</span>" : (a.answer.applied_allergies || []).length ? "<span>Đã tránh nguyên liệu bạn dị ứng</span>" : ""}</div></div>`
            : "";
      body = `<div class="flex items-center gap-1.5"><label class="text-[10px] text-[#64748B] shrink-0" for="cook-ask-step">Hỏi về</label><select id="cook-ask-step" data-cook-ask-step onchange="TOV_COOK.askStep(this.value)" class="min-w-0 flex-1 px-2 py-1 rounded-lg border border-[#E2E8F0] bg-white text-[10px]">${opts}</select></div>
        <div data-cook-ask-chips class="flex gap-1.5 overflow-x-auto no-scrollbar">${C.QUICK.map((c) => `<button type="button" data-cook-ask-chip="${c.kind}" onclick="TOV_COOK.askQuick('${c.kind}')" ${a.loading ? "disabled" : ""} class="${btn}">${H(c.label)}</button>`).join("")}</div>
        <form onsubmit="event.preventDefault();TOV_COOK.askSend()" class="flex gap-1.5"><input data-cook-ask-input maxlength="300" value="${H(a.q)}" oninput="TOV_COOK.ask.q=this.value" placeholder="Hỏi về bước này, thay nguyên liệu, lửa…" aria-label="Câu hỏi cho Măm" class="flex-1 min-w-0 px-3 py-1.5 rounded-full border border-[#E2E8F0] bg-white text-[11px] focus:outline-none focus:border-[#FBBF24]"/><button type="submit" ${a.loading ? "disabled" : ""} class="px-3 py-1.5 rounded-full bg-[#18181B] text-white text-[10px] font-extrabold">Gửi</button></form>
        <div data-cook-ask-answer aria-live="polite" class="text-[11px]">${ans}</div>`;
    }
    return `<div data-cook-ask class="p-2.5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2 text-[11px]">
      <div class="flex items-center gap-2"><button type="button" data-cook-ask-toggle onclick="TOV_COOK.askToggle()" aria-expanded="${a.open}" class="px-3 py-1 rounded-full ${a.open ? "bg-[#18181B] text-[#FBBF24]" : "bg-[#FBBF24] text-[#0F172A]"} text-[11px] font-extrabold shrink-0">💬 Hỏi Măm</button><span class="min-w-0 truncate text-[10px] text-[#64748B]">${H(about)}</span>${a.open ? '<button type="button" onclick="TOV_COOK.askToggle()" aria-label="Thu gọn" class="ml-auto text-[#94A3B8] px-1">✕</button>' : ""}</div>
      ${body}</div>`;
  };
  function askRepaint() {
    const el = document.querySelector("[data-cook-ask]");
    if (!el || !H0) return;
    el.outerHTML = C.askHtml(H0.H);
  }
  C.askToggle = function () { C.ask.open = !C.ask.open; askRepaint(); if (C.ask.open) document.querySelector("[data-cook-ask-input]")?.focus(); };
  C.askStep = function (v) { C.ask.step = v === "" ? "" : Number(v); askRepaint(); };
  C.askAt = function (step) { C.ask.open = true; C.ask.step = step; askRepaint(); document.querySelector("[data-cook-ask]")?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); };
  C.askQuick = function (kind) { const c = C.QUICK.find((x) => x.kind === kind); if (c) C.askSend(c.label, kind); };
  C.askSend = async function (text, quick) {
    const q = String(text ?? C.ask.q ?? "").trim();
    if (!q || C.ask.loading || !askCtx || !H0) return;
    const dishId = askCtx.dishId;
    Object.assign(C.ask, { loading: true, err: "", asked: q, q: text ? C.ask.q : "" });
    askRepaint();
    let r = null;
    try { r = await H0.api("/dishes/" + encodeURIComponent(dishId) + "/recipe/ask", "POST", C.askBody(q, quick)); }
    catch (_) { r = null; }
    if (C.ask.dishId !== dishId) return;
    C.ask.loading = false;
    if (r && r.kind === "cook_answer") { C.ask.answer = r; C.ask.err = ""; }
    else { C.ask.answer = null; C.ask.err = (r && r.error) || "Chưa hỏi được Măm. Kiểm tra mạng rồi thử lại nhé."; }
    askRepaint();
  };

  // ── binding ──────────────────────────────────────────────────────────────
  const PILL = '<span data-demo-pill style="display:inline-block;margin-left:4px;padding:1px 8px;border-radius:9999px;background:#E0F2FE;color:#075985;font-size:10px;font-weight:800;line-height:1.5;white-space:nowrap;vertical-align:middle">Dữ liệu demo</span>';
  function subtitle(root, d, h) {
    // mobileHeader subtitle → the dish name (+ the "Dữ liệu demo" pill once per screen).
    const sub = h.$(".text-center > div:last-child", root.firstElementChild);
    if (!sub) return;
    sub.textContent = d.name || "";
    if (d.is_demo === true || d.recipe?.is_demo === true) sub.insertAdjacentHTML("beforeend", PILL);
  }
  const noRecipe = (msg) => `<div data-no-recipe class="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] text-center"><div class="font-extrabold">Chưa có công thức</div><p class="text-[10px] text-[#64748B] mt-1">${msg}</p></div>`;
  function disable(btn, label) {
    if (!btn) return;
    btn.removeAttribute("onclick");
    btn.setAttribute("disabled", "");
    btn.setAttribute("aria-disabled", "true");
    btn.style.opacity = "0.55";
    if (label) btn.textContent = label;
  }

  function bindS06(root, d, h) {
    const r = d.recipe || {}, H = h.H;
    const [, card, grid, btn] = root.children;
    subtitle(root, d, h);
    // Servings stepper: the original −/+ (changeServings), 1–10.
    const [minus, plus] = h.$$("button", card);
    const count = h.$("span.font-extrabold", card);
    if (count) count.textContent = (r.servings ?? h.appState.servings) + " người";
    if (r.servings <= 1) disable(minus);
    if (r.servings >= 10) disable(plus);
    const costLine = h.$(".text-\\[10px\\]", card);
    if (costLine)
      costLine.innerHTML = r.scaled_market_cost_vnd == null
        ? "Chi phí đi chợ: <b>chưa có giá</b>"
        : `Chi phí đi chợ: <b>~${H(h.money(r.scaled_market_cost_vnd))}</b>${r.market_cost_is_estimate ? " (ước tính)" : ""}`;
    if (!r.has_recipe) {
      grid.outerHTML = noRecipe("Món này chưa có định lượng nguyên liệu và các bước nấu trong dữ liệu.");
      disable(btn, "Chưa có công thức để nấu");
      return root;
    }
    // Time / eat-at / allergy / source block (small added control inside the screen).
    const t = r.timing || {};
    const conflicts = (r.allergy_conflicts || []).map((x) => h.allergyVi[x] || x);
    const src = (r.sources || [])[0];
    card.insertAdjacentHTML("afterend", `<div data-cook-info class="p-3 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] space-y-1.5 text-[11px]">
      <div class="font-extrabold">⏱ ${H(C.minutes(t.critical_path_min ?? 0))}${t.ready_at ? " · xong lúc " + H(C.clockText(t.ready_at)) : ""}</div>
      <div class="text-[10px] text-[#64748B]">Tay làm ${H(t.active_min ?? 0)} phút · chờ ${H(t.passive_min ?? 0)} phút${t.saved_by_parallel_min > 0 ? " · làm song song bớt " + H(t.saved_by_parallel_min) + " phút" : ""}${t.has_estimated_durations ? " · có bước ước tính thời gian" : ""}</div>
      <label class="flex items-center gap-1.5 flex-wrap"><span>Ăn lúc</span><input data-cook-eat type="time" value="${H(C.eat)}" onchange="TOV_COOK.eatAt(this.value)" class="px-2 py-1 rounded-lg border border-[#E2E8F0] bg-white text-[11px]">${t.start_by ? `<span>→ bắt đầu lúc <b>${H(C.clockText(t.start_by))}</b></span>` : `<span class="text-[10px] text-[#64748B]">chọn giờ để biết lúc bắt đầu</span>`}</label>
      ${conflicts.length ? `<div data-cook-allergy role="alert" class="p-2 rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] text-[#991B1B] font-bold">⚠️ Có thành phần bạn đã khai dị ứng: ${H(conflicts.join(", "))}. Đổi nguyên liệu hoặc chọn món khác.</div>` : ""}
      ${r.base_servings_is_estimate ? `<div class="text-[10px] text-[#64748B]">Khẩu phần gốc (${H(r.base_servings)} người) là ước tính.</div>` : ""}
      ${src ? `<a data-cook-source href="${H(src.url)}" target="_blank" rel="noopener noreferrer" class="block text-[10px] text-[#2563EB] underline truncate">Nguồn: ${H(src.title || src.url)}</a>` : ""}
    </div>`);
    // 💬 Hỏi Măm (whole dish / any step; no step chosen by default on this screen).
    C.askState(d.id);
    askCtx = { dishId: d.id, servings: r.servings, screen: "M2-S06", active: null, steps: (r.steps || []).map((x) => ({ step: x.step, title: x.title })) };
    h.$("[data-cook-info]", root)?.insertAdjacentHTML("afterend", C.askHtml(H));
    // Ingredient cards from the original card template, grouped as the recipe groups them.
    const tpl = grid.firstElementChild.cloneNode(true);
    grid.innerHTML = "";
    const groups = r.ingredient_groups || [];
    const showGroups = groups.length > 1 || (groups[0] && groups[0] !== "Nguyên liệu");
    groups.forEach((g) => {
      if (showGroups) grid.insertAdjacentHTML("beforeend", `<div data-cook-group class="col-span-2 font-extrabold text-[10px] text-[#64748B] uppercase tracking-wide pt-1">${H(g)}</div>`);
      (r.ingredients || []).filter((a) => (a.group || "Nguyên liệu") === g).forEach((a) => {
        const n = tpl.cloneNode(true);
        h.img(h.$("img", n), a.img_key || d.img_key);
        h.text(h.$("b", n), a.name);
        h.text(h.$(".font-extrabold", n), a.display || "vừa đủ");
        if (!a.scaled) h.$(".font-extrabold", n)?.classList.add("opacity-70");
        grid.append(n);
      });
    });
    return root;
  }

  function bindS07(root, d, h) {
    const r = d.recipe || {}, H = h.H;
    const [, tip, holder, btn] = root.children;
    subtitle(root, d, h);
    if (!r.has_recipe) {
      cur = null;
      holder.innerHTML = noRecipe("Món này chưa có các bước nấu trong dữ liệu.");
      h.text(h.$(".text-\\[\\#334155\\]", tip), "Khi món có công thức, Bếp sẽ hẹn giờ từng bước cùng anh.");
      disable(btn, "Chưa có công thức để nấu");
      return root;
    }
    const steps = r.steps || [];
    cur = { dishId: d.id, servings: r.servings, name: d.name, steps: steps.map((s) => ({ step: s.step, title: s.title, duration_min: s.duration_min })) };
    const s = state();
    const ended = C.expire(s);
    if (ended.length) C.write(s);
    const doneSet = new Set(s.done);
    const active = steps.find((x) => !doneSet.has(x.step));
    const t = r.timing || {};
    // Mascot tip: real numbers for this cook.
    const tipText = h.$(".text-\\[\\#334155\\]", tip);
    h.text(tipText, `${steps.length} bước · khoảng ${C.minutes(t.critical_path_min ?? 0)} cho ${r.servings} người${t.ready_at ? ", xong lúc " + C.clockText(t.ready_at) : ""}. Bấm ▶ ở từng bước để hẹn giờ; nhiều đồng hồ chạy cùng lúc được.`);
    // Progress line (small added control).
    const pct = steps.length ? Math.round((doneSet.size / steps.length) * 100) : 0;
    holder.insertAdjacentHTML("beforebegin", `<div data-cook-progress class="space-y-1">
      <div class="flex items-center justify-between text-[10px] font-bold"><span>Đã xong ${doneSet.size}/${steps.length} bước</span>${hasProgress(s) ? `<button onclick="TOV_COOK.restart()" class="text-[#64748B] underline">Nấu lại từ đầu</button>` : `<span class="text-[#64748B]">${navigator.wakeLock ? "Màn hình giữ sáng khi hẹn giờ" : ""}</span>`}</div>
      <div class="h-2 rounded-full bg-[#F1F5F9] overflow-hidden"><div class="h-full bg-[#22C55E]" style="width:${pct}%"></div></div>
    </div>`);
    // 💬 Hỏi Măm about the active step (or the one picked in the box / a step's 💬 button).
    C.askState(d.id);
    askCtx = { dishId: d.id, servings: r.servings, screen: "M2-S07", active: active ? active.step : null, steps: steps.map((x) => ({ step: x.step, title: x.title })) };
    holder.insertAdjacentHTML("beforebegin", C.askHtml(H));
    const first = holder.firstElementChild.cloneNode(true), other = (holder.children[1] || holder.firstElementChild).cloneNode(true);
    const ghost = (first.querySelector(".flex-1 span") || null)?.cloneNode(true);
    holder.innerHTML = "";
    steps.forEach((a) => {
      const isActive = active && a.step === active.step, done = doneSet.has(a.step);
      const n = (isActive ? first : other).cloneNode(true);
      n.setAttribute("data-cook-step", a.step);
      if (done) n.style.opacity = "0.6";
      const num = n.firstElementChild;
      h.text(num, done ? "✓" : a.step);
      if (done) { num.style.background = "#22C55E"; num.style.color = "#fff"; }
      const body = h.$(".flex-1", n);
      h.text(h.$(".font-extrabold", body), a.title);
      h.text(h.$("p", body), a.instruction || a.text);
      h.img(h.$("img", n), d.img_key);
      h.$$("span", body).forEach((x) => x.remove()); // original timer pill is rebuilt below
      const tm = s.timers[a.step];
      const left = tm ? C.left(tm) : a.duration_min > 0 ? a.duration_min * 60000 : null;
      const pill = ghost ? ghost.cloneNode(true) : document.createElement("span");
      if (!ghost) pill.className = "px-2.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 bg-[#FEF3C7] text-[#B45309]";
      if (left === null) pill.textContent = "⏱️ chưa rõ thời gian";
      else {
        pill.setAttribute("data-cook-timer", a.step);
        pill.textContent = "⏱️ " + C.fmt(left) + (tm ? (tm.running ? " · đang đếm" : tm.fin ? " · hết giờ" : " · tạm dừng") : "");
        if (tm?.fin) { pill.style.background = "#FEE2E2"; pill.style.color = "#991B1B"; }
      }
      const kind = a.type === "wait" || a.type === "passive" ? "chờ" : a.type === "prep" ? "sơ chế" : "nấu";
      const b = "px-2 py-0.5 rounded-full border border-[#E2E8F0] bg-white text-[10px] font-extrabold";
      const label = !tm ? "▶ Bắt đầu" : tm.running ? "⏸ Tạm dừng" : tm.left > 0 ? "▶ Tiếp tục" : "▶ Đếm lại";
      const ctl = document.createElement("div");
      ctl.className = "flex flex-wrap items-center gap-1.5 mt-1";
      ctl.innerHTML = `<span class="text-[9px] text-[#64748B]">${kind}${a.parallel_ok ? " · làm song song được" : ""}${a.duration_is_estimate ? " · thời gian ước tính" : ""}</span>`;
      ctl.prepend(pill);
      if (!done) {
        if (left !== null) ctl.insertAdjacentHTML("beforeend", `<button onclick="TOV_COOK.timer(${a.step})" class="${b}">${label}</button>${tm ? `<button onclick="TOV_COOK.reset(${a.step})" aria-label="Đặt lại đồng hồ" class="${b}">↺</button>` : ""}`);
        ctl.insertAdjacentHTML("beforeend", `<button onclick="TOV_COOK.done(${a.step})" class="${b} text-[#15803D]">✓ Xong bước</button><button type="button" data-cook-ask-step-btn="${a.step}" onclick="TOV_COOK.askAt(${a.step})" aria-label="Hỏi Măm về bước ${a.step}" class="${b}">💬</button>`);
      } else ctl.insertAdjacentHTML("beforeend", `<button onclick="TOV_COOK.done(${a.step})" class="${b}">↩ Chưa xong</button>`);
      body.append(ctl);
      holder.append(n);
    });
    if (btn) btn.setAttribute("onclick", "TOV_COOK.finish()");
    if (Object.values(s.timers).some((x) => x.running)) { run(); wake(true); }
    else if (doneSet.size < steps.length) wake(true);
    return root;
  }

  C.bind = function (id, root, d, h) {
    H0 = h;
    if (id === "M2-S06") return bindS06(root, d, h);
    if (id === "M2-S07") return bindS07(root, d, h);
    return root;
  };
  /** Called by the runtime when the user leaves Cooking Mode (screen lock only; timers keep running). */
  C.leave = function () { if (!tick) wake(false); };
})();
