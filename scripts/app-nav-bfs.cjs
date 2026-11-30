// Real-DOM BFS (Playwright, optional — not part of npm test) over onclick goScreen()/P2.dish/P2.live.* from
// Home (/app at 430px), per role: guest, merchant (MERCHANT_PHONES=0900000002), super_admin (ADMIN_PHONES=0900000001).
// Usage (playwright installed next to it): ROLE=guest|merchant|admin node app-nav-bfs.cjs http://127.0.0.1:3099 [shots]
// Screens opened only by an action result (P2.feedback → M3-S07, order → M5-S05, …) are not counted here;
// tests/app-nav-reachability.test.js models those from the templates.
const { chromium, devices } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:3099';
const SHOTS = process.argv[3] === 'shots';
const OUT = process.env.OUT || 'app-nav-shots';
const ROLES = { guest: null, merchant: '0900000002', admin: '0900000001' };
(async () => {
  const remote = !BASE.includes('127.0.0.1');
  const opts = { args: ['--no-sandbox'] };
  if (remote && process.env.HTTPS_PROXY) { const u = new URL(process.env.HTTPS_PROXY); opts.proxy = { server: u.protocol + '//' + u.host, username: decodeURIComponent(u.username), password: decodeURIComponent(u.password) }; }
  const b = await chromium.launch(opts);
  const result = {};
  for (const [role, phone] of Object.entries(ROLES).filter(([r]) => !process.env.ROLE || process.env.ROLE === r)) {
    if (remote && phone) continue;
    const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, userAgent: devices['iPhone 14 Pro Max'].userAgent, deviceScaleFactor: 2, ignoreHTTPSErrors: true });
    const pg = await ctx.newPage();
    const errs = []; pg.on('pageerror', e => errs.push(e.message.slice(0, 160)));
    await pg.goto(BASE + '/app', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await pg.waitForFunction(() => window.APP_NAV && window.appState, null, { timeout: 60000 });
    if (phone) {
      const r = await pg.evaluate(async (ph) => { const q = await TOV_AUTH.requestOtp(ph); const v = await TOV_AUTH.verifyOtp(ph, q.data.dev_code); return v.data.role; }, phone);
      await pg.goto(BASE + '/app', { waitUntil: 'domcontentloaded', timeout: 90000 });
      await pg.waitForFunction(() => window.APP_NAV && window.appState, null, { timeout: 60000 });
      result[role + '_loginRole'] = r;
    }
    await pg.waitForTimeout(3000);
    await pg.evaluate(() => goScreen('M3-S01')); await pg.waitForTimeout(2500);
    const hasRow = await pg.evaluate(() => !!document.querySelector('#stage-container [data-app-nav=home]'));
    if (SHOTS && role === 'guest') {
      await pg.screenshot({ path: OUT + '/home_430_top.png' });
      await pg.evaluate(() => document.querySelector('#stage-container [data-app-nav=home]')?.scrollIntoView({ block: 'center' }));
      await pg.waitForTimeout(500); await pg.screenshot({ path: OUT + '/home_430_tienich.png' });
    }
    const seen = new Set(['M3-S01']), q = ['M3-S01'], edges = {};
    while (q.length) {
      const id = q.shift();
      await pg.evaluate((i) => goScreen(i), id);
      await pg.waitForTimeout(id === 'M1-S09' ? 1500 : 350);
      const out = await pg.evaluate(() => {
        const ids = new Set();
        document.querySelectorAll('#stage-container [onclick]').forEach(el => {
          const c = el.getAttribute('onclick') || '';
          for (const m of c.matchAll(/goScreen\(\s*['"]([^'"]+)['"]/g)) ids.add(m[1]);
          if (/P2\.dish\(/.test(c)) ids.add('M2-S04');
          // Live actions that navigate take the target as a quoted screen id (P2.live.M7.open(id,'M7-S07')).
          if (/P2\.live\./.test(c)) for (const m of c.matchAll(/['"]((?:M\d{1,2}|W)-S\d{2})['"]/g)) ids.add(m[1]);
        });
        return [...ids].filter(i => typeof ALL_SCREENS !== 'undefined' ? true : true);
      });
      edges[id] = out;
      for (const n of out) {
        const ok = await pg.evaluate((i) => !!(typeof ALL_SCREENS !== 'undefined' && ALL_SCREENS[i]), n).catch(() => false);
        const nn = n === 'M1-S02' ? 'M1-S01' : n;
        if (ok && !seen.has(nn)) { seen.add(nn); q.push(nn); }
      }
    }
    const all = await pg.evaluate(() => Object.keys(ALL_SCREENS));
    result[role] = { hasRow, reached: seen.size, unreached: all.filter(i => !seen.has(i)), errs: [...new Set(errs)].slice(0, 8) };
    if (SHOTS) {
      await pg.evaluate(() => goScreen('M1-S09')); await pg.waitForTimeout(2500);
      await pg.evaluate(() => document.querySelector('#stage-container [data-app-nav=profile]')?.scrollIntoView({ block: 'center' }));
      await pg.waitForTimeout(400);
      await pg.screenshot({ path: `${OUT}/profile_${role}_430.png` });
      if (role === 'guest') {
        for (const id of ['M11-S01', 'M3-S03', 'W-S01']) { await pg.evaluate((i) => goScreen(i), id); await pg.waitForTimeout(2500); await pg.screenshot({ path: `${OUT}/open_${id}_430.png` }); }
      }
    }
    await ctx.close();
  }
  console.log(JSON.stringify(result, null, 1)); require('fs').writeFileSync('/tmp/bfs_'+(process.env.ROLE||'all')+'.json', JSON.stringify(result));
  await b.close();
})();
