// Phần 4 crawl (Playwright, optional — not part of npm test): open every screen in ALL_SCREENS at one width for one
// role, check page/console errors, visible screen codes, stuck loading, and reachability from the menu (sidebar ≥1024px,
// Home + bottom bar <1024px; visible clickables only). The 5 screens opened only by an action are opened by that action.
// Usage: node scripts/crawl-screens.cjs http://127.0.0.1:4400 1400|430 guest|user|merchant|admin [ID,ID]  (server with
// ADMIN_PHONES=0900000001 MERCHANT_PHONES=0900000002; "user" = CRAWL_USER_PHONE or 0900000009, a plain signed-in account (0900000003 is a cashier on a demo place)).
// CRAWL_ALL=1: open EVERY screen for the role — screens of the role (or open to everyone) get the full check, the
// others must show only the sign-in / no-permission card (gate) without errors, codes or the portal frame.
// Writes /tmp/crawl_<width>_<role>.json and screenshots in $OUT/<width>/.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const [BASE, W_, ROLE, ONLY] = process.argv.slice(2);
const W = +W_, MOB = W < 1024;
const OUT = (process.env.OUT || 'crawl-shots') + '/' + W + (process.env.TAG || '');
fs.mkdirSync(OUT, { recursive: true });
const PHONES = { guest: null, user: process.env.CRAWL_USER_PHONE || '0900000009', merchant: '0900000002', admin: '0900000001' };
const OWN = (id) => /^M(6|7)-/.test(id) ? 'merchant' : /^M(9|10|17)-/.test(id) ? 'admin' : 'guest';
// Which screens a role may use. M6-S01 (sign in / claim a place) is open to every signed-in account.
// super_admin acts as owner on every place (src/modules/m6.js), so M6/M7 open in full for it, by URL (not in its menu).
const ALLOWED = (role, id) => OWN(id) === 'guest' || OWN(id) === role || (id === 'M6-S01' && role !== 'guest') || (role === 'admin' && OWN(id) === 'merchant');
const ALL = process.env.CRAWL_ALL === '1';
const GATE = /Đăng nhập|chưa quản lý quán|chỉ dành cho|chưa được cấp quyền|chưa có quyền|Nhận quán của tôi/;
const ACTION = {
  'M3-S07': { from: 'M3-S06', dish: true, click: '[onclick*="P2.feedback("]' },
  'M5-S05': { from: 'M5-S02', dish: true, click: '[onclick*="P2.order("]' },
  'M8-S02': { from: 'M8-S01', pre: '[onclick*="P2.live.M8.test("]', click: '[onclick*="P2.live.M8.open("]' },
  'W-S04': { from: 'W-S03', wdish: true, click: '[onclick*="P2.live.W.place("]' },
  'M20-S02': { from: 'M20-S01', click: '[onclick*="P2.live.M20.openTip("]' },
};
const SLOW = +(process.env.CRAWL_SLOW_MS || 3500);
const CODE = /\b(?:M\d{1,2}|W)-S\d{2}\b/g;
(async () => {
  const remote = !BASE.includes('localhost') && !BASE.includes('127.0.0.1');
  const opts = { args: ['--no-sandbox'] };
  if (remote && process.env.HTTPS_PROXY) { const u = new URL(process.env.HTTPS_PROXY); opts.proxy = { server: u.protocol + '//' + u.host, username: decodeURIComponent(u.username), password: decodeURIComponent(u.password) }; }
  const b = await chromium.launch(opts);
  const ctxOpts = MOB ? { viewport: { width: W, height: 932 }, isMobile: true, hasTouch: true, userAgent: devices['iPhone 14 Pro Max'].userAgent, deviceScaleFactor: 1 } : { viewport: { width: W, height: 900 } };
  const ctx = await b.newContext({ ...ctxOpts, ignoreHTTPSErrors: true });
  const pg = await ctx.newPage();
  let errs = [], http = [];
  pg.on('pageerror', (e) => errs.push('pageerror: ' + String(e.message || e).slice(0, 200)));
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
  pg.on('response', (r) => { const u = r.url(); if (u.startsWith(BASE) && r.status() >= 400) http.push(r.status() + ' ' + r.request().method() + ' ' + u.replace(BASE, '').slice(0, 90)); });
  pg.on('popup', (p) => p.close().catch(() => {}));
  await pg.goto(BASE + '/app', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await pg.waitForFunction(() => window.WEB_SHELL && window.appState && window.P2, null, { timeout: 60000 });
  await pg.waitForTimeout(2500);
  let role = 'guest';
  if (PHONES[ROLE]) {
    role = await pg.evaluate(async (ph) => { const q = await TOV_AUTH.requestOtp(ph); const v = await TOV_AUTH.verifyOtp(ph, q.data.dev_code); return v.data.role; }, PHONES[ROLE]);
    await pg.goto(BASE + '/app', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await pg.waitForFunction(() => window.WEB_SHELL && window.appState && window.P2, null, { timeout: 60000 });
    await pg.waitForTimeout(3000);
  }
  await pg.evaluate(() => window.APP_NAV?.syncRole?.(true)); await pg.waitForTimeout(800);
  const all = await pg.evaluate(() => Object.keys(ALL_SCREENS));
  // ---- reachability from the menu (visible clickables only) ----
  const links = () => pg.evaluate(() => {
    const ids = new Set();
    const vis = (el) => !!(el.offsetParent || el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden';
    document.querySelectorAll('#stage-container [onclick], #web-shell-nav [onclick]').forEach((el) => {
      if (!vis(el)) return;
      const c = el.getAttribute('onclick') || '';
      for (const m of c.matchAll(/(?:goScreen|WEB_SHELL\.go|P2\.saveProfile)\(\s*['"]([^'"]+)['"]/g)) ids.add(m[1]);
      if (/P2\.dish\(/.test(c)) ids.add('M2-S04');
      if (/P2\.allPlaces\(/.test(c)) ids.add('M4-S01');
      if (/P2\.place\(/.test(c)) ids.add('M4-S03');
      if (/P2\.live\.W\.(search|meal|collection|reset|budget)\(/.test(c)) ids.add('W-S02');
      if (/P2\.live\.W\.dish\(/.test(c)) ids.add('W-S03');
      if (/P2\.live\.W\.place\(/.test(c)) ids.add('W-S04');
      if (/P2\.live\./.test(c)) for (const m of c.matchAll(/['"]((?:M\d{1,2}|W)-S\d{2})['"]/g)) ids.add(m[1]);
    });
    return [...ids];
  });
  const seen = new Set(['M3-S01']), q = ['M3-S01'], via = { 'M3-S01': 'start' };
  if (!MOB) { await pg.evaluate(() => { if (document.querySelector('[data-web-nav-group=utilities][aria-expanded=false]')) WEB_SHELL.toggleUtilities(); }); }
  while (q.length && !ONLY) {
    const id = q.shift();
    await pg.evaluate((i) => goScreen(i), id);
    await pg.waitForTimeout(id === 'M1-S09' || id === 'M3-S01' ? 1500 : 700);
    if (remote) await pg.waitForTimeout(SLOW); // prod (Render free plan): live screens fill in 3–4 s
    for (let k = 0; k < 6; k++) { if (!(await pg.evaluate(() => !!document.querySelector('#stage-container [role=status]')))) break; await pg.waitForTimeout(500); }
    await pg.waitForTimeout(250);
    if (!MOB) await pg.evaluate(() => { if (document.querySelector('[data-web-nav-group=utilities][aria-expanded=false]')) WEB_SHELL.toggleUtilities(); });
    for (let n of await links()) {
      if (n === 'M1-S02') n = 'M1-S01';
      if (all.includes(n) && !seen.has(n)) { seen.add(n); via[n] = id; q.push(n); }
    }
  }
  // ---- open + check every screen ----
  const res = [];
  const ids = ONLY ? ONLY.split(',') : ALL ? all : all.filter((i) => OWN(i) === ROLE || (ROLE === 'user' && OWN(i) === 'guest'));
  for (const id of ids) {
    errs = []; http = [];
    const expect = ALLOWED(ROLE, id) ? 'full' : 'gate';
    const r = { id, role, width: W, expect, reach: ONLY || expect === 'gate' ? null : (seen.has(id) ? 'menu' : ACTION[id] ? 'action' : 'NO'), via: via[id] || null };
    try {
      await pg.evaluate(() => goScreen('M3-S01')); await pg.waitForTimeout(300);
      const a = ACTION[id];
      if (a) {
        if (a.dish) await pg.evaluate(() => { const d = P2.state?.dish || (P2.state.cache?.today?.data?.items?.[0]?.dish_id); if (d) P2.state.dish = d; });
        if (a.wdish) { await pg.evaluate(() => goScreen('W-S01')); await pg.waitForTimeout(2500); const d = await pg.$('#stage-container [onclick*="P2.live.W.dish("]'); if (d) { await d.click(); await pg.waitForTimeout(3000); } r.pre = d ? 'W-S01 → dish' : 'no dish'; }
        else { await pg.evaluate((i) => goScreen(i), a.from); await pg.waitForTimeout(3000); }
        if (a.pre && !(await pg.$('#stage-container ' + a.click))) { const p = await pg.$('#stage-container ' + a.pre); if (p) { await p.click(); await pg.waitForTimeout(2500); } }
        const el = await pg.$('#stage-container ' + a.click.split(',').map((s) => s).join(',#stage-container '));
        r.action = el ? 'click ' + (await el.evaluate((n) => (n.getAttribute('onclick') || '').slice(0, 60))) : 'no-button';
        if (el) { await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 5000 }).catch((e) => { r.action += ' (click failed: ' + String(e.message).slice(0, 60) + ')'; }); }
        await pg.waitForTimeout(3500);
      } else {
        await pg.evaluate((i) => (i === 'M4-S01' && P2.allPlaces) ? P2.allPlaces() : goScreen(i), id);
        await pg.waitForTimeout(2200);
      }
      for (let k = 0; k < 8; k++) { const busy = await pg.evaluate(() => !!document.querySelector('#stage-container [role=status]') && /Đang tải/.test(document.querySelector('#stage-container').innerText)); if (!busy) break; await pg.waitForTimeout(800); }
      // split-img (04/12): pictures are files /assets/img/… loaded lazily. Load every picture on the screen (not only the
      // first viewport), then count the ones that did not decode (broken = complete with no pixels).
      await pg.evaluate(() => document.querySelectorAll('#stage-container img[loading=lazy]').forEach((i) => { i.loading = 'eager'; }));
      await pg.waitForFunction(() => [...document.querySelectorAll('#stage-container img')].every((i) => !i.getAttribute('src') || i.complete), null, { timeout: 8000 }).catch(() => {});
      const imgs = await pg.evaluate(() => {
        const all = [...document.querySelectorAll('#stage-container img')].filter((i) => i.getAttribute('src'));
        const file = all.filter((i) => /\/assets\/img\//.test(i.currentSrc || i.src));
        return { imgFiles: file.length, imgFilesOk: file.filter((i) => i.complete && i.naturalWidth > 0).length,
          brokenImg: all.filter((i) => i.complete && i.naturalWidth === 0 && !/^data:image\/svg/.test(i.src) && !/tile\.openstreetmap|basemaps|arcgis/.test(i.src)).map((i) => (i.currentSrc || i.src).replace(location.origin, '').slice(0, 80)) };
      });
      const info = await pg.evaluate(() => {
        const st = document.querySelector('#stage-container');
        const txt = (st?.innerText || '') + '\n' + (document.querySelector('#web-shell-nav')?.innerText || '');
        return {
          active: appState.activeScreenId, path: location.pathname,
          codes: [...new Set(txt.match(/\b(?:M\d{1,2}|W)-S\d{2}\b/g) || [])],
          // Bare module codes ("M7 · Quảng bá", "chờ M9 duyệt") are studio vocabulary too (cleanup 03/12).
          modCodes: [...new Set(txt.match(/(?<![\w-])M(?:[1-9]|1\d|20)(?![\w-])/g) || [])],
          // Private-use glyphs (Apple logo U+F8FF…) render as a box on Android/Chromium.
          caught: (window.TOV_CONSUMER?.caught || []).splice(0),
          pua: [...new Set(txt.match(/[\uE000-\uF8FF]/g) || [])].map((c) => 'U+' + c.charCodeAt(0).toString(16).toUpperCase()),
          loading: /Đang tải…/.test(st?.innerText || '') && !!st.querySelector('[role=status]'),
          // The generic error card only (product_runtime stateHtml). "Chưa tải được bản đồ" is the honest map
          // fallback when the map library/tiles cannot load (no internet in the sandbox), not a broken screen.
          errorCard: /Chưa tải được\. Kiểm tra mạng|Mục này cần đăng nhập/.test(st?.innerText || ''),
          gateText: (st?.innerText || '').slice(0, 4000),
          portalFrame: !!st?.querySelector('aside') && /Merchant Portal|Cổng Quán\n|Hàng đợi Duyệt AI|Admin Console/.test(st?.innerText || ''),
          empty: (st?.innerText || '').trim().length < 20,
          overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
          layout: document.body.dataset.webLayout || '',
          frame: Math.round(document.querySelector('#stage-container .phone-frame')?.getBoundingClientRect().width || 0),
          title: (st?.querySelector('.font-extrabold, h1, h2, h3')?.innerText || '').slice(0, 50),
        };
      });
      Object.assign(r, info, imgs);
      await pg.screenshot({ path: `${OUT}/${id}.png` });
    } catch (e) { r.crash = String(e.message || e).slice(0, 200); }
    r.errs = [...new Set(errs)]; r.http = [...new Set(http)];
    if (expect === 'gate') {
      r.gate = GATE.test(r.gateText || '');
      r.http = r.http.filter((h) => !/^40[13] /.test(h)); // the gate is the expected answer to 401/403
      r.ok = !r.crash && !r.errs.length && !r.codes?.length && !r.modCodes?.length && !r.pua?.length && !r.brokenImg?.length && r.active === id && !r.loading && r.gate && !r.portalFrame && !r.http.length;
    } else {
      const merged = id === 'M1-S02' && r.active === 'M1-S01'; // SMS OTP entry lives inside M1-S01
      if (merged) { r.reach = 'merged'; r.active = id; }
      // Signed-in roles: the sign-in screen is (correctly) not in their menu; it opens after "Đăng xuất".
      if (id === 'M1-S01' && ROLE !== 'guest' && r.reach === 'NO') r.reach = 'signed-in';
      if (ROLE === 'admin' && OWN(id) === 'merchant' && r.reach === 'NO') r.reach = 'url';
      r.ok = !r.crash && !r.errs.length && !r.codes?.length && !r.modCodes?.length && !r.pua?.length && !r.brokenImg?.length && r.active === id && !r.loading && !r.empty && !r.errorCard && r.reach !== 'NO' && !r.http.length;
    }
    delete r.gateText;
    res.push(r);
    process.stdout.write(`${id} ${r.ok ? 'OK' : 'FAIL'} ${expect} ${r.reach} ${r.active} ${[...(r.codes || []), ...(r.modCodes || []), ...(r.pua || [])].join('|')} img=${r.imgFilesOk ?? '-'}/${r.imgFiles ?? '-'}${r.brokenImg?.length ? ' BROKEN:' + r.brokenImg.join(',') : ''} ${r.errs.join(' ; ').slice(0, 120)} ${r.http.join(' ; ').slice(0, 120)}\n`);
  }
  fs.writeFileSync(`${process.env.JSON_DIR || '/tmp'}/crawl_${W}_${ROLE}${process.env.TAG || ''}.json`, JSON.stringify({ role, width: W, reached: [...seen], total: all.length, res }, null, 1));
  await b.close();
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
