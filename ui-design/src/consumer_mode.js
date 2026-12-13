/* Consumer mode (owner complaint on M1-S09, 29/11): the product routes "/" and "/app"
 * must not show design-studio screen codes ("M3-S02 · …", "(M1-S10)", "✨ M6-S02",
 * "(M2)" in desktop tab labels). The screen templates keep them for the Studio, so this
 * file — loaded LAST by build.js — strips them from visible text, title/aria-label/
 * placeholder attributes and document.title on product routes, after the runtime's own
 * copy fixes (polish) have run. Badges left with no words are hidden.
 *
 * Studio (codes visible): /studio (STUDIO_PASSWORD, servePages.js), or "/?studio=1"
 * only when the server is not in production (servePages.js then adds the tov-studio-dev meta tag).
 * Navigation is untouched: goScreen('M9-S01') etc. live in onclick attributes, so admin
 * and merchant screens stay reachable by role exactly as before.
 */
(function () {
  var path = location.pathname;
  if (path !== "/" && path !== "/app" && path.indexOf("/app/") !== 0) return; // /app/* = real app URLs (web_shell.js)
  var params = new URLSearchParams(location.search);
  var devStudio = !!document.querySelector('meta[name="tov-studio-dev"]');
  if (devStudio && (params.get("studio") === "1" || params.get("mode") === "studio")) return;
  document.documentElement.setAttribute("data-consumer-mode", "1");

  var ID = "(?:M\\d{1,2}|W)-S\\d{2}[a-z]?";
  var RULES = [
    // "(M1-S10)", "[M3-S04 · M3-S05]", "(M6-S02 → M6-S03)"
    new RegExp("\\s*[(\\[]\\s*" + ID + "(?:\\s*(?:[,/·→&+–—-]|và)\\s*" + ID + ")*\\s*[)\\]]", "g"),
    // "(M2)", "(M10)" in tab labels
    /\s*\((?:M\d{1,2}|W)\)/g,
    // "M3-S02 · Gợi ý", "M6-S02 →", "✨ M6-S02"
    new RegExp("(^|[\\s>✨·•|(])" + ID + "(?:\\s*(?:[,/&+]|\\.\\.|và)\\s*" + ID + ")*\\s*(?:[·:|–—→-]\\s*)?", "g"),
  ];
  // Bare module codes (cleanup 03/12): "M7 · Quảng bá", "(M6–M7)", "chờ M9 duyệt". Only M1–M20, not
  // inside a word or an id ("P2.live.M11", "DISH-M2" never reach visible text anyway).
  var MOD = "M(?:[1-9]|1\\d|20)(?![\\w-])";
  var MOD_RULES = [
    // "(M6–M7)", "(M9 - M10)"
    new RegExp("\\s*\\(\\s*" + MOD + "(?:\\s*[–—-]\\s*" + MOD + ")?\\s*\\)", "g"),
    // "M7 · Quảng bá", "M18: Tủ lạnh", "M6–M7 ·" — label prefix: drop code and separator
    new RegExp("(^|[\\s>(✨])" + MOD + "(?:\\s*[–—-]\\s*" + MOD + ")?\\s*[·:|–—]\\s*", "g"),
    // standalone "M9" in a sentence → the module's own name
    new RegExp("(^|[^\\w.-])(" + MOD + ")", "g"),
  ];
  var HAS_CODE = new RegExp(ID + "|\\((?:M\\d{1,2}|W)\\)|(?:^|[^\\w.-])" + MOD);
  function moduleName(code) {
    var names = window.TOV_MODULE_NAMES || {};
    return names[code] || "";
  }
  // Copy that still carried a bare module code (the safety net caught it): kept for the crawl
  // (scripts/crawl-screens.cjs reads TOV_CONSUMER.caught) so the source text gets fixed too.
  var caught = [];
  var MOD_ANY = new RegExp("(?:^|[^\\w.-])" + MOD);
  function clean(s) {
    var out = s;
    if (MOD_ANY.test(s) && caught.length < 200 && caught.indexOf(s) < 0) caught.push(String(s).slice(0, 160));
    out = out.replace(RULES[0], "").replace(RULES[1], "").replace(RULES[2], function (_, pre) {
      return /\s/.test(pre) || pre === "" || pre === "(" ? pre : pre === "✨" ? "" : " ";
    });
    out = out.replace(MOD_RULES[0], "").replace(MOD_RULES[1], function (_, pre) { return pre === "✨" ? "" : pre; })
      .replace(MOD_RULES[2], function (_, pre, code) { return pre + moduleName(code); });
    return out.replace(/\s{2,}/g, " ").replace(/^\s*[·:|–—-]\s*/, "");
  }
  window.TOV_CONSUMER = { clean: clean, caught: caught, hasCode: function (s) { return HAS_CODE.test(String(s || "")); } };

  // Words left? Emoji/punctuation-only remains of a badge ("✨", "·") are hidden.
  var WORDY = /[\p{L}\p{N}]/u;
  var ATTRS = ["title", "aria-label", "placeholder", "alt", "data-tooltip"];
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1, TEMPLATE: 1 };

  function sweep(root) {
    if (!root) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var touched = [];
    var n;
    while ((n = walker.nextNode())) {
      var p = n.parentElement;
      if (!p || SKIP[p.tagName] || p.isContentEditable) continue;
      var v = n.nodeValue;
      if (!v || !HAS_CODE.test(v)) continue;
      var c = clean(v);
      if (c !== v) { n.nodeValue = /^\s/.test(v) && !/^\s/.test(c) ? " " + c : c; touched.push(p); }
    }
    var els = root.querySelectorAll ? root.querySelectorAll("[title],[aria-label],[placeholder],[alt],[data-tooltip]") : [];
    for (var i = 0; i < els.length; i++) {
      for (var j = 0; j < ATTRS.length; j++) {
        var a = els[i].getAttribute(ATTRS[j]);
        if (a && HAS_CODE.test(a)) els[i].setAttribute(ATTRS[j], clean(a).trim());
      }
    }
    for (var k = 0; k < touched.length; k++) {
      var el = touched[k];
      // Hide only small badge-like elements that lost all their words.
      if (!WORDY.test(el.textContent || "") && !el.querySelector("img,svg,input,button,select,canvas,video") &&
          (el.textContent || "").trim().length <= 3) el.style.display = "none";
    }
    if (HAS_CODE.test(document.title)) document.title = clean(document.title).trim() || "Hôm nay ăn gì · Taste of Vietnam";
    // Lớp giao diện mới: emoji làm icon trong nút/nhãn/tiêu đề → SVG cùng họ (ui_kit.js glyphSweep); chuỗi nguồn giữ nguyên.
    var kit = typeof window !== "undefined" && window.UI_KIT;
    if (kit && typeof kit.glyphSweep === "function") { try { kit.glyphSweep(root); } catch (_) { /* không chặn consumer mode */ } }
  }

  var queued = false;
  var observer = new MutationObserver(function () {
    if (queued) return;
    queued = true;
    // After the runtime's own synchronous / microtask copy fixes on the same render.
    setTimeout(function () {
      queued = false;
      observer.disconnect();
      try { sweep(document.body); } finally { observe(); }
    }, 0);
  });
  function observe() {
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  sweep(document.body);
  observe();
  var titleEl = document.querySelector("title");
  if (titleEl) new MutationObserver(function () { if (HAS_CODE.test(document.title)) document.title = clean(document.title).trim(); }).observe(titleEl, { childList: true });
})();
