// UI mới (feat/ui-moi): lớp theme "AI Chef Dark" (ui-design/src/theme_moi.css) + bộ icon riêng (ui_kit.js).
// Kiểm: build chèn CSS; theme chỉ áp trên route sản phẩm; mọi lớp màu sáng của bản cũ có ánh xạ; tương phản AA;
// chip bữa ăn / tiện ích / sublink dùng icon SVG cùng họ thay emoji.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = new URL('../ui-design/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');
const css = read('src/theme_moi.css');
const srcDir = new URL('src/', root);
const allSrc = () => {
  const out = [];
  for (const f of fs.readdirSync(srcDir)) if (/\.(js|html)$/.test(f) && f !== 'theme_moi.css') out.push(read('src/' + f));
  for (const f of fs.readdirSync(new URL('live/', srcDir))) if (f.endsWith('.js')) out.push(read('src/live/' + f));
  return out.join('\n');
};

const lum = (hex) => {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('build.js chèn theme_moi.css vào index.html sau <style> của shell (một lần, có id)', () => {
  const shell = read('src/app_shell.html');
  assert.ok(shell.includes('<!--/*__THEME_CSS__*/-->'), 'placeholder trong app_shell.html');
  assert.ok(shell.indexOf('</style>') < shell.indexOf('<!--/*__THEME_CSS__*/-->'), 'đứng sau <style> gốc');
  const build = read('build.js');
  assert.match(build, /theme_moi\.css/);
  const html = read('index.html');
  assert.equal(html.split('id="tov-theme-moi"').length, 2, 'đúng một thẻ style theme trong index.html');
  assert.ok(html.includes(css.trim()), 'index.html đã build lại với theme hiện tại');
  assert.ok(!css.includes('*/-->'), 'comment CSS không chứa chuỗi đóng comment sớm');
});

test('token theme Flutter: charcoal #18181B, amber #FBBF24, emerald #22C55E; chỉ áp trên route sản phẩm', () => {
  assert.match(css, /--tov-hero:\s*#18181B/i);
  assert.match(css, /--tov-amber:\s*#FBBF24/i);
  assert.match(css, /--tov-emerald:\s*#22C55E/i);
  // Mọi rule (ngoài token .tov-tile/.tov-badge/.tov-glyph dùng chung) nằm trong body.pwa-mobile-mode / body.web-app-mode.
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{')[0].trim()).filter(Boolean);
  for (const sel of rules) {
    if (sel.startsWith('@') || sel.startsWith('.tov-')) continue;
    assert.match(sel, /^(html(\[data-tov-theme="dark"\])?\s+)?body\.(pwa-mobile-mode|web-app-mode)/, 'selector ngoài phạm vi sản phẩm: ' + sel.slice(0, 80));
  }
  // Màu tối (mục 1 token tối, 2–15 ánh xạ) chỉ khi người dùng chọn: html[data-tov-theme="dark"]. Mặc định = bản sáng gốc.
  const colour = css.slice(css.indexOf('/* (B) Token tối'), css.lastIndexOf('/* ====', css.indexOf('* 16.')));
  for (const sel of colour.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{')[0].trim()).filter(Boolean)) {
    if (sel.startsWith('@') || sel.startsWith('*') || sel.startsWith('::')) continue;
    assert.match(sel, /^html\[data-tov-theme="dark"\] body\./, 'rule màu tối chưa gắn với giao diện người dùng chọn: ' + sel.slice(0, 80));
  }
  assert.match(css, /^body\.pwa-mobile-mode \{\n  --tov-page: #FFFFFF;/m, 'token sáng dùng chung cho mọi giao diện');
});

test('mọi lớp Tailwind màu sáng của bản cũ (nền sáng, chữ tối, viền sáng) được ánh xạ sang token tối', () => {
  const src = allSrc();
  const missing = [];
  const seen = new Set();
  for (const m of src.matchAll(/\b(bg|text|border)-\[#([0-9A-Fa-f]{6})\]/g)) {
    const cls = `${m[1]}-[#${m[2].toUpperCase()}]`;
    if (seen.has(cls)) continue;
    seen.add(cls);
    const L = lum(m[2]);
    const light = (m[1] === 'bg' && L > 0.8) || (m[1] === 'border' && L > 0.7) || (m[1] === 'text' && L < 0.12);
    if (!light) continue;
    if (!css.includes(`[class~="${cls}"]`)) missing.push(cls);
  }
  assert.deepEqual(missing, [], 'thiếu ánh xạ trong theme_moi.css');
});

test('tương phản AA: chữ trên nền charcoal #18181B ≥ 4.5, chữ trên nút amber ≥ 4.5', () => {
  const tok = Object.fromEntries([...css.matchAll(/--(tov-[\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
  for (const k of ['tov-text', 'tov-text-2', 'tov-text-3', 'tov-text-4', 'tov-amber', 'tov-amber-text', 'tov-emerald-text', 'tov-rose-text', 'tov-sky-text', 'tov-blue-text', 'tov-price'])
    assert.ok(contrast(tok[k], tok['tov-hero']) >= 4.5, `${k} ${tok[k]} trên #18181B: ${contrast(tok[k], tok['tov-hero']).toFixed(2)}`);
  assert.ok(contrast(tok['tov-on-amber'], tok['tov-amber']) >= 4.5, 'chữ trên amber');
  assert.ok(contrast(tok['tov-on-emerald'], tok['tov-emerald']) >= 4.5, 'chữ trên emerald');
});

test('bộ icon riêng: chip bữa ăn, tiện ích và sublink dùng SVG cùng họ trong ô token, không emoji', () => {
  const kit = read('src/ui_kit.js');
  const names = new Set([...kit.matchAll(/^\s{6}(\w+): '<(?:path|circle|line|rect|polyline|polygon|ellipse)/gm)].map((m) => m[1]));
  for (const n of ['mealBreakfast', 'mealLunch', 'mealDinner', 'mealSnack', 'mealDessert', 'checkCircle', 'map', 'bulb', 'wheel', 'cloche', 'lantern', 'route', 'translate', 'fridge', 'nutrition', 'pot', 'monitor'])
    assert.ok(names.has(n), 'icon ' + n);
  assert.match(kit, /iconTile\(name, tone/);
  assert.match(kit, /badge\(label, tone/);
  const row = kit.slice(kit.indexOf('categoryRow()'), kit.indexOf('mascotSVG('));
  assert.match(row, /tov-tile/);
  for (const m of row.matchAll(/icon: '(\w+)'/g)) assert.ok(names.has(m[1]), 'chip bữa ăn dùng icon có thật: ' + m[1]);
  const nav = read('src/app_nav.js');
  const utils = nav.slice(nav.indexOf('const UTILITIES = ['), nav.indexOf('];'));
  for (const m of utils.matchAll(/icon: "(\w+)", tone: "(\w+)"/g)) assert.ok(names.has(m[1]), 'tiện ích dùng icon có thật: ' + m[1]);
  assert.equal([...utils.matchAll(/tone: "/g)].length, 12, '12 tiện ích có tone');
  const sub = nav.slice(nav.indexOf('const SUBLINKS = {'), nav.indexOf('};', nav.indexOf('const SUBLINKS = {')));
  for (const m of sub.matchAll(/label: "([^"]+)"/g)) assert.match(m[1], /^[\p{L}\p{N}]/u, 'nhãn sublink không bắt đầu bằng emoji: ' + m[1]);
  for (const m of sub.matchAll(/icon: "(\w+)"/g)) assert.ok(names.has(m[1]), 'sublink icon: ' + m[1]);
  const home = read('src/screens_m3_m4_m5_m8.js');
  assert.ok(!home.includes('✅ Đã ăn'), 'nút Đã ăn là badge SVG');
  assert.equal(home.split("UI_KIT.badge('Đã ăn')").length, 3, 'hai thẻ gợi ý dùng badge Đã ăn');
});

test('desktop (web_shell.js): root màn mang data-web-screen để theme xếp lưới 12 cột; sidebar có nhóm và khối người dùng', () => {
  const ws = read('src/web_shell.js');
  assert.match(ws, /root\.dataset\.webScreen = id/);
  assert.match(ws, /data-web-nav-head/);
  assert.match(ws, /data-web-nav-foot/);
  assert.match(css, /\[data-web-screen="M3-S01"\]\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*repeat\(12/);
  assert.match(css, /\[data-web-screen="M2-S01"\]\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*repeat\(12/);
  assert.match(css, /max-width:\s*1280px/);
});

test('lớp glyph: mọi emoji trong GLYPHS có icon cùng họ; consumer_mode gọi glyphSweep; ô "Chưa có ảnh" không còn emoji', () => {
  const kit = read('src/ui_kit.js');
  const icons = new Set([...kit.matchAll(/^\s{6}([A-Za-z]+): '<(?:path|circle|rect|line|polyline|polygon|ellipse)/gm)].map((m) => m[1]));
  const glyphBlock = kit.slice(kit.indexOf('GLYPHS: {'), kit.indexOf('glyph(emoji'));
  const pairs = [...glyphBlock.matchAll(/'([^']+)': \['([A-Za-z]+)', '(amber|emerald|sky|rose|slate)'\]/g)];
  assert.ok(pairs.length >= 100, 'bảng emoji→icon đủ rộng: ' + pairs.length);
  for (const [, emoji, icon] of pairs) assert.ok(icons.has(icon), `icon "${icon}" cho ${emoji} có trong UI_KIT.icon`);
  for (const e of ['📍', '🚫', '🌶️', '🌿', '🧊', '📷', '👋', '📊', '🎯', '🍳', '🍜', '🗺️', '👨‍👩‍👧', '✅', '⚠️']) assert.ok(pairs.some((p) => p[1] === e), 'có glyph cho ' + e);
  const cm = read('src/consumer_mode.js');
  assert.match(cm, /window\.UI_KIT/);
  assert.match(cm, /glyphSweep\(root\)/);
  assert.ok(cm.indexOf('glyphSweep') > cm.indexOf('function sweep('), 'gọi trong sweep, sau khi xóa mã màn');
  const rt = read('src/product_runtime.js');
  assert.ok(!/NO_PHOTO\([^)]*[\u{1F300}-\u{1FAFF}]/u.test(rt), 'NO_PHOTO nhận tên icon (bowl/leaf), không emoji');
  assert.match(rt, /NO_PHOTO\("", "leaf"\)/);
  assert.match(css, /\.tov-glyph\[data-tone="emerald"\]/);
});

test('nguồn ghép bằng String.replace không chứa mẫu $\' / $& (từng làm index.html phình 190 KB)', () => {
  for (const f of ['src/ui_kit.js', 'src/screens_m1_m2.js', 'src/screens_m3_m4_m5_m8.js', 'src/screens_web_m6_m7.js', 'src/screens_m9_m10_expansion.js']) {
    const s = read(f);
    assert.ok(!/\$['&`]/.test(s), f + ' không có $\', $& hay $`');
  }
  assert.match(read('build.js'), /__SCREENS_JS_PLACEHOLDER__\*\/-->', \(\) => scriptsBlock\)/);
  assert.ok(Buffer.byteLength(read('index.html')) < 1.6 * 1024 * 1024, 'index.html dưới ngân sách 1,6 MB');
});
