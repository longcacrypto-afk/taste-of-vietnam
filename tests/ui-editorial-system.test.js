// Editorial Culinary Minimal UI system tests: custom Vietnamese Duotone icons,
// 4 sculpted Bát Tràng ceramic mascot static assets, Light/Dark tokens, and unified desktop portal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createAppServer } from '../server.js';

const shell = fs.readFileSync('ui-design/src/app_shell.html', 'utf8');
const kitSrc = fs.readFileSync('ui-design/src/ui_kit.js', 'utf8');
const webShellSrc = fs.readFileSync('ui-design/src/web_shell.js', 'utf8');
const m3Src = fs.readFileSync('ui-design/src/screens_m3_m4_m5_m8.js', 'utf8');

test('Editorial tokens, Newsreader + Be Vietnam Pro typography, Light & Dark modes, and unified portal CSS', () => {
  assert.match(shell, /family=Be\+Vietnam\+Pro[^']*family=Newsreader/);
  assert.match(shell, /--tov-primary:\s*#C85225/);
  assert.match(shell, /--bg-page:\s*#FCFBF8/);
  assert.match(shell, /html\.dark\s*\{[\s\S]*--bg-page:\s*#13110F/);
  assert.match(shell, /\.tov-bottom-nav\s*\{[\s\S]*backdrop-filter:\s*blur/);
  assert.match(shell, /body\.web-app-mode \.tov-portal-shell > aside nav \{ display: flex !important;/);
  assert.match(shell, /localStorage\.setItem\('tov_theme'/);
  assert.match(shell, /localStorage\.getItem\('tov_theme'/);
  assert.match(webShellSrc, /toggleTheme\(\)"[^>]*aria-label="Đổi giao diện sáng tối"/);
  assert.match(fs.readFileSync('ui-design/src/screens_m1_m2.js', 'utf8'), /toggleTheme\(\)"[^>]*aria-label="Đổi giao diện sáng tối"/);
});

test('Bespoke Vietnamese Duotone SVG icon kit & 4 sculpted ceramic mascot assets', () => {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(kitSrc, ctx);
  const K = ctx.window.UI_KIT;
  for (const name of ['home', 'compass', 'chefHat', 'bookmark', 'user', 'pin', 'calendar', 'utensils', 'leaf', 'store', 'users', 'scan', 'sparkles', 'flame']) {
    const svg = K.icon(name, 'w-5 h-5');
    assert.match(svg, /class="w-5 h-5 tov-vn-icon"/, name);
    assert.match(svg, /var\(--tov-primary/, name + ' uses duotone token');
  }
  const seen = new Set();
  for (const m of ['mam', 'miu', 'la', 'bep']) {
    const html = K.mascotSVG(m, 'w-16 h-16');
    assert.match(html, new RegExp(`/assets/mascot_${m}\\.jpg`), m);
    assert.match(html, /loading="lazy"/, m);
    assert.ok(fs.existsSync(`ui-design/assets/mascot_${m}.jpg`), `asset mascot_${m}.jpg exists`);
    seen.add(html);
  }
  assert.equal(seen.size, 4, 'all 4 ceramic mascots are distinct');
});

test('Preserved live runtime DOM selectors (M3-S01 name, mascotTip text, merchantShell status)', () => {
  assert.match(m3Src, /<div class="text-lg font-extrabold[^>]*>\s*<span[^>]*>Anh Long<\/span>/);
  assert.match(kitSrc, /<div class="text-\[#334155\]">\$\{message\}<\/div>/);
  assert.match(kitSrc, /text-\[#4ADE80\] font-semibold mt-1 truncate">● Phở Phát Tài/);
});

test('Server serves all 4 ceramic mascot JPEGs with 200 image/jpeg', async () => {
  const server = createAppServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const m of ['mam', 'miu', 'la', 'bep']) {
      const r = await fetch(`${base}/assets/mascot_${m}.jpg`);
      assert.equal(r.status, 200, m);
      assert.equal(r.headers.get('content-type'), 'image/jpeg', m);
      const bytes = Buffer.from(await r.arrayBuffer());
      assert.ok(bytes.length > 2000 && bytes[0] === 0xff && bytes[1] === 0xd8, m);
    }
  } finally { server.close(); server.closeAllConnections?.(); }
});
