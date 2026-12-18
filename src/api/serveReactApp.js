import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_ROOT = path.normalize(path.resolve(__dirname, '..', '..', 'web', 'dist'));
const ASSETS_ROOT = path.normalize(path.join(DIST_ROOT, 'assets'));
const FAVICON_PATH = path.normalize(path.resolve(__dirname, '..', '..', 'ui-design', 'assets', 'icon-192.png'));
const assetGzCache = new Map();

const MIME_MAP = {
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const V2_SW_BODY = Buffer.from(`
const SHELL_CACHE = 'tov-kitchen-v2';
const IMG_CACHE = 'tov-img-v1';
const API_CACHE = 'tov-api-v1';
const KEEP = new Set([SHELL_CACHE, IMG_CACHE, API_CACHE]);
const MAX_IMGS = 120;

async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length > max) {
    await Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k)));
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(['/v2', '/v2/manifest.json']).catch(() => {})));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => !KEEP.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'tov-clear-api-cache') {
    e.waitUntil(caches.delete(API_CACHE));
  }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation fallback for offline SPA reloads
  if (req.mode === 'navigate' && (url.pathname === '/' || url.pathname.startsWith('/v2'))) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const cp = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put('/v2', cp));
          }
          return res;
        })
        .catch(() => caches.match('/v2'))
    );
    return;
  }

  // Immutable hashed bundles
  if (url.pathname.startsWith('/v2/assets/')) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const cp = res.clone(); caches.open(SHELL_CACHE).then((c) => c.put(req, cp)); }
        return res;
      }))
    );
    return;
  }

  // Food photos, mascots & PWA icons (bounded cache)
  const isFoodMedia =
    url.pathname.startsWith('/assets/dishes/') ||
    url.pathname.startsWith('/assets/img/') ||
    /^\\/assets\\/(mascot_|avatar_|icon-)/.test(url.pathname);
  if (isFoodMedia) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const cp = res.clone();
          caches.open(IMG_CACHE).then((c) => c.put(req, cp).then(() => trimCache(IMG_CACHE, MAX_IMGS)));
        }
        return res;
      }))
    );
    return;
  }

  // Recipes API (Network-First, cleared on auth/profile changes for allergy safety)
  if (url.pathname.startsWith('/api/v1/dishes/')) {
    e.respondWith(
      fetch(req).then((res) => {
        if (res.ok) { const cp = res.clone(); caches.open(API_CACHE).then((c) => c.put(req, cp)); }
        return res;
      }).catch(() => caches.match(req))
    );
  }
});
`.trim());

const V2_MANIFEST_BODY = Buffer.from(
  JSON.stringify(
    {
      id: 'tov-editorial-v2',
      name: 'Hôm nay ăn gì · Taste of Vietnam',
      short_name: 'Taste of VN',
      description: 'Trợ lý ẩm thực Việt Măm AI — lọc cứng dị ứng Lá Guard 100%, quán xác minh đang mở và công thức chuẩn vị.',
      start_url: '/v2',
      scope: '/',
      display: 'standalone',
      background_color: '#FFFFFF',
      theme_color: '#E8452C',
      orientation: 'portrait-primary',
      lang: 'vi',
      categories: ['food', 'lifestyle', 'utilities'],
      icons: [
        { src: '/assets/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/assets/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
        { src: '/assets/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/assets/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
      shortcuts: [
        { name: 'Gợi ý hôm nay', short_name: 'Hôm nay', url: '/v2', icons: [{ src: '/assets/icon-192.png', sizes: '192x192' }] },
        { name: 'Khám phá món ngon', short_name: 'Khám phá', url: '/v2/explore', icons: [{ src: '/assets/icon-192.png', sizes: '192x192' }] },
        { name: 'Hỏi Măm AI', short_name: 'Măm AI', url: '/v2/mam', icons: [{ src: '/assets/icon-192.png', sizes: '192x192' }] },
        { name: 'Quán gần đây', short_name: 'Quán gần', url: '/v2/places', icons: [{ src: '/assets/icon-192.png', sizes: '192x192' }] },
      ],
    },
    null,
    2,
  ),
);

const ROOT_SPA_EXACT = new Set([
  '/',
  '/app',
  '/explore',
  '/mam',
  '/places',
  '/meal-plan',
  '/fridge',
  '/spin',
  '/saved',
  '/profile',
  '/onboarding',
  '/alerts',
  '/community',
  '/culture',
  '/booking',
  '/nutrition',
  '/partner',
  '/intro',
  '/landing',
  '/gioi-thieu',
  '/kham-pha',
  '/quan',
  '/thuc-don-tuan',
  '/tu-lanh',
  '/quay-mon',
  '/da-luu',
  '/ho-so',
  '/khoi-tao',
  '/thong-bao',
  '/cong-dong',
  '/di-san',
  '/dat-ban',
  '/suc-khoe',
  '/doi-tac',
]);

let cachedHtml = null;

function readIndexHtml() {
  const indexPath = path.join(DIST_ROOT, 'index.html');
  if (!fs.existsSync(indexPath)) return null;
  const mtimeMs = fs.statSync(indexPath).mtimeMs;
  if (cachedHtml && cachedHtml.mtimeMs === mtimeMs) return cachedHtml;
  const raw = fs.readFileSync(indexPath);
  cachedHtml = { mtimeMs, raw, gz: zlib.gzipSync(raw, { level: 6 }) };
  return cachedHtml;
}

/** Returns true when the built React v2 bundle exists on disk. */
export function reactAppReady() {
  return fs.existsSync(path.join(DIST_ROOT, 'index.html'));
}

/**
 * Serves the React + Vite + Tailwind v4 editorial web-app bundle (web/dist) at /v2 and /v2/*.
 * When UI_MODE=v2 is set, also serves / , /app/* and canonical SPA paths while leaving /studio,
 * /health, /api/* and /assets/* untouched.
 */
export function serveReactApp(req, res, pathname) {
  if (pathname === '/favicon.ico') {
    if (!['GET', 'HEAD'].includes(req.method) || !fs.existsSync(FAVICON_PATH)) return false;
    const stat = fs.statSync(FAVICON_PATH);
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=604800',
      'Content-Length': stat.size,
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    fs.createReadStream(FAVICON_PATH).pipe(res);
    return true;
  }

  if (pathname === '/v2/sw.js' || pathname === '/sw.js') {
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Service-Worker-Allowed': '/',
      'Content-Length': V2_SW_BODY.length,
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    res.end(V2_SW_BODY);
    return true;
  }

  if (pathname === '/v2/manifest.json' || pathname === '/manifest.json') {
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }
    res.writeHead(200, {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Content-Length': V2_MANIFEST_BODY.length,
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    res.end(V2_MANIFEST_BODY);
    return true;
  }

  const isV2Asset = pathname.startsWith('/v2/assets/');
  if (isV2Asset) {
    const rel = pathname.slice('/v2/assets/'.length);
    const full = path.normalize(path.join(ASSETS_ROOT, rel));
    if (!full.startsWith(ASSETS_ROOT) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Asset not found', path: pathname }));
      return true;
    }
    const ext = path.extname(full).toLowerCase();
    const stat = fs.statSync(full);
    const compressible = ext === '.js' || ext === '.css' || ext === '.json' || ext === '.svg';
    const wantsGz = compressible && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (wantsGz) {
      let cached = assetGzCache.get(full);
      if (!cached || cached.mtimeMs !== stat.mtimeMs) {
        const raw = fs.readFileSync(full);
        cached = { mtimeMs: stat.mtimeMs, gz: zlib.gzipSync(raw, { level: 6 }) };
        if (assetGzCache.size > 64) assetGzCache.clear();
        assetGzCache.set(full, cached);
      }
      res.writeHead(200, {
        'Content-Type': MIME_MAP[ext] || 'application/octet-stream',
        'Content-Encoding': 'gzip',
        Vary: 'Accept-Encoding',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Content-Length': cached.gz.length,
      });
      if (req.method === 'HEAD') {
        res.end();
        return true;
      }
      res.end(cached.gz);
      return true;
    }
    res.writeHead(200, {
      'Content-Type': MIME_MAP[ext] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Length': stat.size,
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    fs.createReadStream(full).pipe(res);
    return true;
  }

  const isV2Route =
    pathname === '/v2' ||
    pathname === '/v2/' ||
    (/^\/v2\/[A-Za-z0-9_\-\/%]{1,200}$/.test(pathname) && !/\.\w{1,5}$/.test(pathname));

  const useV2Primary = process.env.UI_MODE === 'v2';
  const cleanPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const isPrimaryProductRoute =
    useV2Primary &&
    (ROOT_SPA_EXACT.has(cleanPath) ||
      (/^\/app\/[A-Za-z0-9_\-\/%]{1,200}$/.test(pathname) && !/\.\w{1,5}$/.test(pathname)) ||
      /^\/(dishes|mon)\/[A-Za-z0-9_\-%]{1,120}$/.test(cleanPath));

  if (!isV2Route && !isPrimaryProductRoute) return false;

  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' });
    res.end();
    return true;
  }

  const entry = readIndexHtml();
  if (!entry) return false;

  // Dynamic OpenGraph tags for viral social link previews on Zalo, Messenger & Threads
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const sp = reqUrl.searchParams;
  const escAttr = (s) => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let ogTitle = null;
  let ogDesc = null;
  let ogImg = '/assets/dishes/com_tam.jpg';
  if (sp.get('code') && cleanPath.includes('community')) {
    const code = sp.get('code').toUpperCase().slice(0, 12);
    ogTitle = `🗳️ Kèo ăn nhóm mã ${code} · Vote chốt món trong 30 giây!`;
    ogDesc = 'Bấm vào bình chọn món ngay — tự động lọc dị ứng chung cả nhóm và tìm quán gần đang mở.';
    ogImg = '/assets/dishes/bun_bo_hue.jpg';
  } else if (sp.get('match')) {
    const code = sp.get('match').toUpperCase().slice(0, 16);
    ogTitle = `💘 Thách đấu Độ Hợp Khẩu Vị (${code}) · Taste of Vietnam`;
    ogDesc = 'Chọn nhanh 5 câu để xem tụi mình hợp gu ăn uống bao nhiêu % và nhận 3 món ăn chung hoàn hảo!';
    ogImg = '/assets/dishes/pho.jpg';
  } else if (sp.get('ref')) {
    const ref = sp.get('ref').toUpperCase().slice(0, 16);
    ogTitle = `🍜 Lời mời ăn ngon từ Taste of Vietnam (Mã ${ref})`;
    ogDesc = 'Hỏi Măm AI chọn món & tìm quán ngon Biên Hòa — nhận ngay điểm thưởng chào mừng cho cả 2 khi tham gia!';
    ogImg = '/assets/dishes/com_tam.jpg';
  } else if (cleanPath === '/gioi-thieu' || cleanPath === '/landing' || cleanPath === '/intro') {
    ogTitle = 'Taste of Vietnam · Hết cảnh phân vân hôm nay ăn gì?';
    ogDesc = 'Trợ lý ẩm thực Việt Măm AI — lọc dị ứng khai báo, quán xác minh đang mở, công thức nấu nhanh 15 phút.';
  } else if (cleanPath === '/spin') {
    ogTitle = '🎲 Vòng quay, Hộp mù & Quẻ bói Ẩm Thực Việt · Taste of Vietnam';
    ogDesc = 'Phân vân không biết ăn gì? Quay vòng quay, mở hộp mù, rút quẻ bói hoặc đo % hợp khẩu vị cùng bạn bè!';
  }

  let bodyBuf = entry.raw;
  let usePreGz = true;
  if (ogTitle) {
    const ogBlock = [
      `<meta property="og:type" content="website" />`,
      `<meta property="og:title" content="${escAttr(ogTitle)}" />`,
      `<meta property="og:description" content="${escAttr(ogDesc)}" />`,
      `<meta property="og:image" content="${escAttr(ogImg)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${escAttr(ogTitle)}" />`,
      `<meta name="twitter:description" content="${escAttr(ogDesc)}" />`
    ].join('');
    const htmlStr = entry.raw.toString('utf8').replace('</head>', `${ogBlock}</head>`);
    bodyBuf = Buffer.from(htmlStr, 'utf8');
    usePreGz = false;
  }

  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const outBuf = gz ? (usePreGz ? entry.gz : zlib.gzipSync(bodyBuf, { level: 5 })) : bodyBuf;
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Accept-Encoding',
    ...(gz ? { 'Content-Encoding': 'gzip' } : {}),
  });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  res.end(outBuf);
  return true;
}
