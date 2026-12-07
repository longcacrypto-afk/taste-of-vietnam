// =============================================================================
// SERVICE WORKER: Hôm nay ăn gì · Taste of Vietnam v0.1
// Strategy: app shell precached + Network First with graceful offline fallback (never crashes);
// split-img: dish pictures are files /assets/img/<name>.<content hash>.jpg (ui-design/build.js) → Cache First in
// their own cache IMG_CACHE, which survives shell version bumps (a name never changes content).
// =============================================================================

const CACHE_NAME = 'hnag-v14-split-img';
const IMG_CACHE = 'hnag-img-v1';
const IMG_MAX = 120; // entries kept in IMG_CACHE (34 pictures today; old hashes are trimmed oldest first)
const isHashedImg = (p) => /^\/assets\/img\/[\w-]+\.[0-9a-f]{12}\.(jpg|png|webp)$/.test(p);
// Offline and never seen: a neutral tile instead of a broken-image icon (same look as "Chưa có ảnh").
const OFFLINE_IMG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90"><rect width="120" height="90" fill="#F1F5F9"/><text x="60" y="52" font-size="30" text-anchor="middle">🍲</text></svg>';
const PRECACHE_ASSETS = [
  '/',
  '/app',
  '/manifest.json',
  '/assets/tailwindcss.min.js',
  '/assets/avatar_mam_ai.jpg',
  '/assets/hero_pho.jpg',
  '/assets/dish_banhmi.jpg',
  '/assets/mascot_bep.jpg',
  '/assets/mascot_la.jpg',
  '/assets/mascot_mam.jpg',
  '/assets/mascot_miu.jpg',
  '/assets/place_restaurant.jpg'
];

// ---------------------------------------------------------------------------
// INSTALL: Precache critical static shell & skip waiting immediately
// ---------------------------------------------------------------------------
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('[SW] Pre-caching partial error (offline safe):', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// ---------------------------------------------------------------------------
// ACTIVATE: Purge all old caches and take control
// ---------------------------------------------------------------------------
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME && key !== IMG_CACHE) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// ---------------------------------------------------------------------------
// FETCH: Network First (Always fresh, safe offline fallback)
// ---------------------------------------------------------------------------
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Skip chrome-extension or non-http
  if (!url.protocol.startsWith('http')) return;

  // Let browser natively handle cross-origin assets (e.g. Google Fonts)
  if (url.origin !== self.location.origin) return;

  // Never persist protected pages or per-user data, including offline fallbacks.
  if (url.pathname === '/studio' || url.pathname.startsWith('/api/') || url.pathname === '/health') return;

  if (isHashedImg(url.pathname)) {
    event.respondWith(cachedImage(event.request));
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, clone).catch(() => {});
          });
        }
        return response;
      })
      .catch(() => {
        return caches.match(event.request).then((cached) => {
          if (cached) return cached;
          // Offline on a real app URL (/app/mam, /app/mon/<id>…): the app page is the same.
          if (event.request.mode === 'navigate' && url.pathname.startsWith('/app/')) {
            return caches.match('/app').then((app) => app || new Response('Offline — Không có kết nối mạng', {
              status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
            }));
          }
          return new Response('Offline — Không có kết nối mạng', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        });
      })
  );
});

// Cache First for content-hashed pictures; network fills the cache; offline + unseen → neutral tile.
function cachedImage(request) {
  return caches.open(IMG_CACHE).then((cache) => cache.match(request).then((hit) => hit || fetch(request).then((response) => {
    if (response && response.status === 200) cache.put(request, response.clone()).then(() => trimImages(cache)).catch(() => {});
    return response;
  }).catch(() => new Response(OFFLINE_IMG, { status: 200, headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' } }))));
}
function trimImages(cache) {
  return cache.keys().then((keys) => Promise.all(keys.slice(0, Math.max(0, keys.length - IMG_MAX)).map((k) => cache.delete(k))));
}

// The page sends the picture URLs (window.CHATGPT_IMAGES) once it is idle, on a fast connection without
// Save-Data, so the app keeps every picture offline as it did when they were inlined (ui-design/src/app_shell.html).
self.addEventListener('message', (event) => {
  const d = event.data || {};
  if (d.type !== 'tov-warm-images' || !Array.isArray(d.urls)) return;
  const urls = d.urls.filter((u) => typeof u === 'string' && isHashedImg(u)).slice(0, IMG_MAX);
  event.waitUntil(caches.open(IMG_CACHE).then((cache) => Promise.all(urls.map((u) =>
    cache.match(u).then((hit) => hit || fetch(u).then((r) => r.status === 200 ? cache.put(u, r) : null).catch(() => null))))));
});

// ---------------------------------------------------------------------------
// PUSH NOTIFICATIONS
// ---------------------------------------------------------------------------
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'Hôm nay ăn gì? 🍜';
  const options = {
    body: data.body || 'Khám phá món ngon hôm nay dành riêng cho bạn!',
    icon: '/assets/icon-192.png',
    badge: '/assets/icon-192.png',
    data: { url: data.url || 'https://taste-of-vietnam.onrender.com/' }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// ---------------------------------------------------------------------------
// NOTIFICATION CLICK: Focus or open window
// ---------------------------------------------------------------------------
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url)
    ? event.notification.data.url
    : 'https://taste-of-vietnam.onrender.com/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url === targetUrl && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
