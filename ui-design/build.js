// =============================================================================
// BUNDLER FOR 99-SCREEN UI/UX STUDIO & LIVE MODULE ACTION RUNNER (M1-M20)
// =============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(__dirname, 'src');
const thumbsDir = path.join(__dirname, 'assets', 'thumbs_hq');

const shellHtml = fs.readFileSync(path.join(srcDir, 'app_shell.html'), 'utf8');

// 1. The 34 ChatGPT HQ JPEGs (assets/thumbs_hq/uid_NNN.jpg) become static files named by their content hash
//    (assets/img/uid_NNN.<sha256-12>.jpg, served with "Cache-Control: immutable" by server.js) instead of base64
//    data URIs inside index.html (they were ~2.5 MB of the 3.9 MB page). window.CHATGPT_IMAGES keeps the same keys,
//    now mapped to "/assets/img/…" URLs (absolute: works on /, /app, /app/mon/<id>, /studio). A picture smaller than
//    INLINE_MAX stays inline. Same content → same name, so a rebuild changes nothing; files of pictures that are no
//    longer in thumbs_hq are removed. The folder is committed (Render runs `npm install` only, no build step).
const INLINE_MAX = 4 * 1024;
const imgOutDir = path.join(__dirname, 'assets', 'img');
fs.mkdirSync(imgOutDir, { recursive: true });
const imagesMap = {};
const keepFiles = new Set();
for (const file of fs.readdirSync(thumbsDir).sort()) {
  const m = file.match(/^uid_(\d+)\.jpg$/);
  if (!m) continue;
  const buf = fs.readFileSync(path.join(thumbsDir, file));
  if (buf.length < INLINE_MAX) { imagesMap[m[1]] = `data:image/jpeg;base64,${buf.toString('base64')}`; continue; }
  const name = `uid_${m[1]}.${createHash('sha256').update(buf).digest('hex').slice(0, 12)}.jpg`;
  const out = path.join(imgOutDir, name);
  if (!fs.existsSync(out) || !fs.readFileSync(out).equals(buf)) fs.writeFileSync(out, buf);
  keepFiles.add(name);
  imagesMap[m[1]] = `/assets/img/${name}`;
}
for (const f of fs.readdirSync(imgOutDir)) if (/^uid_\d+\.[0-9a-f]{12}\.jpg$/.test(f) && !keepFiles.has(f)) fs.unlinkSync(path.join(imgOutDir, f));

// 2. Concatenate all JS modules
const jsFiles = [
  'ui_kit.js',
  'screens_m1_m2.js',
  'screens_m3_m4_m5_m8.js',
  'screens_web_m6_m7.js',
  'screens_m9_m10_expansion.js'
];

const scriptsBlock = jsFiles
  .map(f => `<script>\n${fs.readFileSync(path.join(srcDir, f), 'utf8')}\n</script>`)
  .join('\n');

// Live modules (ui-design/src/live/*.js) load after the registry, before product_runtime.js.
const liveDir = path.join(srcDir, 'live');
const liveFiles = fs.existsSync(liveDir)
  ? fs.readdirSync(liveDir).filter(f => f.endsWith('.js')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(f => path.join('live', f))
  : [];
const runtimeFiles = ['profile_ui.js', 'mam_chat.js', 'admin_dish_forms.js', 'admin_place_forms.js', 'admin_rbac_audit.js', 'admin_forms.js', 'live_modules.js', ...liveFiles, 'recipes_cooking.js', 'product_runtime.js', 'admin_console.js', 'mam_ui.js', 'app_nav.js', 'web_shell.js', 'consumer_mode.js'];

// UI mới (feat/ui-moi): lớp theme 'AI Chef Dark' cho route sản phẩm, một file CSS chèn sau <style> gốc của shell.
const themeCss = fs.readFileSync(path.join(srcDir, 'theme_moi.css'), 'utf8');

const bundled = shellHtml
  .replace('<!--/*__THEME_CSS__*/-->', () => `<style id="tov-theme-moi">\n${themeCss}\n</style>`)
  .replace('/*__IMAGES_DATA_PLACEHOLDER__*/ {}', JSON.stringify(imagesMap))
  .replace('<!--/*__SCREENS_JS_PLACEHOLDER__*/-->', () => scriptsBlock)
  .replace('<!--/*__PRODUCT_RUNTIME__*/-->', () => `<script>\n${runtimeFiles.map(f => fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n')}\n</script>`);

const outIndex = path.join(__dirname, 'index.html');
fs.writeFileSync(outIndex, bundled, 'utf8');
console.log(`✔ Bundled 99-Screen UI/UX Studio (${(bundled.length / 1024 / 1024).toFixed(2)} MB) to ${path.relative(process.cwd(), outIndex) || outIndex}.`);

// Optional extra copy (e.g. a local preview folder): UI_BUILD_ARTIFACT=/path/to/file.html npm run build:ui
const outArtifact = process.env.UI_BUILD_ARTIFACT;
if (outArtifact) {
  fs.mkdirSync(path.dirname(outArtifact), { recursive: true });
  fs.writeFileSync(outArtifact, bundled, 'utf8');
  console.log(`✔ Also wrote ${outArtifact}`);
}
