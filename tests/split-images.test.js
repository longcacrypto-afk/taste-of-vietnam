// split-img (04/12): the 34 dish pictures are files /assets/img/uid_NNN.<sha256-12>.jpg (ui-design/build.js), not
// base64 inside /app. Checks: no large inline picture left in the page, every picture URL the page uses answers 200
// with a 1-year immutable cache header (also on HEAD), the names come from the content (two builds → same files and
// the same page as the committed one), the service worker serves them Cache First from a cache that survives a shell
// version bump, and pictures are lazy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../server.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const UI = path.join(ROOT, 'ui-design');
const html = fs.readFileSync(path.join(UI, 'index.html'), 'utf8');
const INLINE_MAX = 4 * 1024; // a picture under 4 KB may stay inline (build.js)
const imagesMap = () => JSON.parse(html.match(/window\.CHATGPT_IMAGES = (\{.*?\});/s)[1]);

test('/app page: no inline base64 picture over 4 KB, page under 1,6 MB, 34 picture keys → /assets/img URLs', () => {
  const big = [...html.matchAll(/data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+/g)].filter((m) => m[0].length > INLINE_MAX * 4 / 3 + 40);
  assert.equal(big.length, 0, 'large base64 pictures left: ' + big.length);
  assert.ok(Buffer.byteLength(html) < 1.6 * 1024 * 1024, 'index.html is ' + Buffer.byteLength(html) + ' bytes');
  const map = imagesMap();
  const keys = fs.readdirSync(path.join(UI, 'assets', 'thumbs_hq')).filter((f) => /^uid_\d+\.jpg$/.test(f)).map((f) => f.slice(4, -4));
  assert.deepEqual(Object.keys(map).sort(), keys.sort());
  for (const [k, u] of Object.entries(map)) {
    if (u.startsWith('data:')) { assert.ok(u.length < INLINE_MAX * 4 / 3 + 40, k); continue; }
    assert.match(u, new RegExp(`^/assets/img/uid_${k}\\.[0-9a-f]{12}\\.jpg$`));
    const file = path.join(UI, u.replace(/^\/assets\//, 'assets/'));
    const want = crypto.createHash('sha256').update(fs.readFileSync(path.join(UI, 'assets', 'thumbs_hq', `uid_${k}.jpg`))).digest('hex').slice(0, 12);
    assert.ok(u.includes('.' + want + '.'), 'name = content hash: ' + u);
    assert.ok(fs.readFileSync(file).equals(fs.readFileSync(path.join(UI, 'assets', 'thumbs_hq', `uid_${k}.jpg`))), u);
  }
  // no stray hashed file in the committed folder (only what the page uses)
  const used = new Set(Object.values(map).filter((u) => u.startsWith('/assets/img/')).map((u) => path.basename(u)));
  assert.deepEqual(fs.readdirSync(path.join(UI, 'assets', 'img')).filter((f) => /\.[0-9a-f]{12}\.jpg$/.test(f)).sort(), [...used].sort());
});

test('every picture URL in the page → 200 image/jpeg, Cache-Control public, max-age=31536000, immutable (GET + HEAD); other assets keep 1 day', async () => {
  const server = createAppServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const urls = Object.values(imagesMap()).filter((u) => u.startsWith('/assets/img/'));
    assert.ok(urls.length >= 30);
    for (const u of urls) {
      const r = await fetch(base + u);
      assert.equal(r.status, 200, u);
      assert.equal(r.headers.get('content-type'), 'image/jpeg');
      assert.equal(r.headers.get('cache-control'), 'public, max-age=31536000, immutable');
      const body = Buffer.from(await r.arrayBuffer());
      assert.equal(+r.headers.get('content-length'), body.length);
      assert.ok(body.length > 0 && body[0] === 0xff && body[1] === 0xd8, 'JPEG bytes ' + u);
    }
    const head = await fetch(base + urls[0], { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    const plain = await fetch(base + '/assets/hero_pho.jpg');
    assert.equal(plain.headers.get('cache-control'), 'public, max-age=86400', 'un-hashed assets are not immutable');
    assert.equal((await fetch(base + '/assets/img/uid_999.000000000000.jpg')).status, 404);
    // the page itself stays uncached and works on every entry point that serves it
    for (const route of ['/', '/app', '/app/mon/DISH-D001']) {
      const r = await fetch(base + route);
      assert.equal(r.status, 200, route);
      assert.equal(r.headers.get('cache-control'), 'no-store');
      assert.ok((await r.text()).includes('"/assets/img/'), route);
    }
  } finally { server.close(); server.closeAllConnections?.(); }
});

test('build twice in a copy → same picture names and bytes, same page as the committed index.html (stable for git)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tov-splitimg-'));
  try {
    const ui = path.join(tmp, 'ui-design');
    fs.mkdirSync(path.join(ui, 'assets'), { recursive: true });
    fs.copyFileSync(path.join(UI, 'build.js'), path.join(ui, 'build.js'));
    fs.cpSync(path.join(UI, 'src'), path.join(ui, 'src'), { recursive: true });
    fs.cpSync(path.join(UI, 'assets', 'thumbs_hq'), path.join(ui, 'assets', 'thumbs_hq'), { recursive: true });
    fs.mkdirSync(path.join(ui, 'assets', 'img'));
    fs.writeFileSync(path.join(ui, 'assets', 'img', 'uid_001.0123456789ab.jpg'), 'stale'); // an old hash is removed
    const snap = () => Object.fromEntries(fs.readdirSync(path.join(ui, 'assets', 'img')).sort().map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(path.join(ui, 'assets', 'img', f))).digest('hex')]));
    execFileSync(process.execPath, [path.join(ui, 'build.js')], { cwd: tmp, stdio: 'pipe' });
    const a = snap(); const pageA = fs.readFileSync(path.join(ui, 'index.html'), 'utf8');
    execFileSync(process.execPath, [path.join(ui, 'build.js')], { cwd: tmp, stdio: 'pipe' });
    assert.deepEqual(snap(), a);
    assert.equal(fs.readFileSync(path.join(ui, 'index.html'), 'utf8'), pageA);
    assert.ok(!('uid_001.0123456789ab.jpg' in a), 'stale hashed file removed');
    assert.deepEqual(Object.keys(a), fs.readdirSync(path.join(UI, 'assets', 'img')).filter((f) => /\.[0-9a-f]{12}\.jpg$/.test(f)).sort(), 'committed folder = build output');
    assert.equal(pageA, html, 'committed index.html is the current build (run node ui-design/build.js)');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('service worker: shell version bumped, pictures Cache First in their own cache kept on activate, offline tile, warm-up message', () => {
  const sw = fs.readFileSync(path.join(UI, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_NAME = 'hnag-v14-split-img'/);
  assert.match(sw, /const IMG_CACHE = 'hnag-img-v1'/);
  assert.match(sw, /key !== CACHE_NAME && key !== IMG_CACHE/);
  assert.match(sw, /isHashedImg\(url\.pathname\)\) \{\s*event\.respondWith\(cachedImage/);
  assert.ok(sw.indexOf("url.pathname.startsWith('/api/')") < sw.indexOf('isHashedImg(url.pathname)'), 'API/Studio bypass still first');
  assert.match(sw, /'\/app',/, 'app shell still precached');
  assert.match(sw, /tov-warm-images/);
  assert.match(html, /type: 'tov-warm-images'/);
  assert.match(html, /c\.saveData/);
  // the hashed-name rule is the same in sw.js, server.js and build.js
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(srv, /\[0-9a-f\]\{12\}/);
});

test('pictures load lazily: hydration and the Măm chat thumbnails set loading="lazy" before src', () => {
  assert.match(html, /if \(!img\.hasAttribute\('loading'\)\) img\.loading = 'lazy';[\s\S]{0,80}img\.decoding = 'async';[\s\S]{0,120}img\.src = window\.CHATGPT_IMAGES\[k\]/);
  assert.match(html, /if \(!i\.hasAttribute\("loading"\)\) i\.loading = "lazy";[\s\S]{0,60}i\.decoding = "async";\s*i\.src = window\.CHATGPT_IMAGES/);
  assert.match(html, /<img data-img="\$\{esc\(key\)\}" loading="lazy" decoding="async"/);
});
