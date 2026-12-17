// =============================================================================
// FULL-STACK PRODUCTION SERVER FOR "HÔM NAY ĂN GÌ · TASTE OF VIETNAM v0.2"
// + WebSocket Live Merchant Dashboard (ws://127.0.0.1:3000/ws/merchant)
// =============================================================================

import http from 'node:http';
import { serveUiPage } from './ui-design/servePages.js';
import { serveReactApp, reactAppReady } from './src/api/serveReactApp.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInitialStore } from './src/data/seed.js';
import { applyDemoCatalog, demoCatalogEnabled } from './src/data/demoCatalog.js';
import { handleApiRequest } from './src/api/router.js';
import { setupWebSocket, getWsTestPayload } from './src/services/websocketService.js';
import { initRepository, getRepository } from './src/db/repository.js';
import { startDeletionJob } from './src/services/accountSessions.js';
import { getJwtSecret } from './src/services/authService.js';
import { llmHealth } from './src/services/llmClient.js';
import { hydrateRuntimeLlmFromRepo } from './src/api/adminOpsConsole.js';
import { readMediaBinary } from './src/services/mediaStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Auto-load .env when present (Node 20.12+ / 22 native support)
const envFilePath = path.join(__dirname, '.env');
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(envFilePath); } catch {}
}
export const store = createInitialStore();

// Request body limits (bytes). JSON API bodies are small; only the photo routes carry base64
// images: validateImages allows ≤4 images × 1,5 MB (FRIDGE_MAX_IMAGES / MAX_IMAGE_BYTES), i.e.
// ~8 MB of base64 plus JSON — 10 MB covers it. Anything bigger is refused with 413 before parsing.
export const BODY_LIMIT_BYTES = 1024 * 1024;
export const IMAGE_BODY_LIMIT_BYTES = 10 * 1024 * 1024;
const IMAGE_BODY_ROUTES = new Set(['/api/v1/chat', '/api/v1/chat/ingredients', '/api/v1/fridge/photo', '/api/v1/admin/media/upload', '/api/v1/me/avatar', '/api/v1/community/recipes']);
const IMAGE_BODY_PATTERNS = [/^\/api\/v1\/merchant\/places\/[^/]+\/photos$/, /^\/api\/v1\/community\/recipes\/[^/]+$/];
export const bodyLimitFor = pathname => (IMAGE_BODY_ROUTES.has(pathname) || IMAGE_BODY_PATTERNS.some(re => re.test(pathname)) ? IMAGE_BODY_LIMIT_BYTES : BODY_LIMIT_BYTES);
const fmtMb = n => (n / (1024 * 1024)).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
export const tooLargeMessage = limit => `Dữ liệu gửi lên quá lớn (tối đa ${fmtMb(limit)} MB)`;

function sendTooLarge(req, res, limit) {
  res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
  res.end(JSON.stringify({ error: tooLargeMessage(limit), code: 'payload_too_large', limit_bytes: limit }));
  // Stop receiving the rest of the upload once the answer is out.
  res.on('finish', () => setImmediate(() => req.destroy()));
}

/** Reads the body up to `limit` bytes. Returns the Buffer, or null when it is too large. */
async function readBody(req, limit) {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
// Memory mode: the removable demo catalogue (docs/DEMO_CATALOG.md); SEED_DEMO_CATALOG=false skips it.
if (demoCatalogEnabled()) applyDemoCatalog(store);

export function createAppServer() {
  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost:3000'}`);
    const pathname = urlObj.pathname;

    // CORS & Production Security headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    // 0. Cloud Load Balancer & Container Health Check (/health & /healthz)
    if ((pathname === '/health' || pathname === '/healthz') && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({
        status: 'healthy',
        service: 'taste_of_vietnam_backend',
        version: '0.2.0',
        uptime_seconds: Math.floor(process.uptime()),
        modules_loaded: 20,
        ui_mode: process.env.UI_MODE === 'v2' ? 'v2' : 'classic',
        web_v2_ready: reactAppReady(),
        postgres_connected: store.repo?.kind === 'postgres',
        storage: store.repo?.kind || 'memory',
        otp_sandbox: String(process.env.OTP_SANDBOX || '').trim().toLowerCase() === 'true',
        auth_modes: ['password', ...(process.env.SMS_API_KEY && process.env.SMS_SECRET_KEY ? ['sms_otp'] : []), ...(process.env.GOOGLE_CLIENT_ID ? ['google'] : [])],
        gemini_active: Boolean(process.env.GEMINI_API_KEY),
        // Măm AI chat provider (src/services/llmClient.js): status only, never the key.
        llm: llmHealth(),
        environment: process.env.NODE_ENV || 'development',
        timestamp: new Date().toISOString()
      }, null, 2));
    }

    // 1. WebSocket test payload (REST endpoint)
    if (pathname === '/api/v1/ws/test-payload' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(getWsTestPayload(store), null, 2));
    }

    // 1b. Persistent Media Binary Serving (GET /api/v1/media/MED-XXXXXXXXXX)
    const mediaMatch = pathname.match(/^\/api\/v1\/media\/(MED-[A-F0-9]{10})$/);
    if (mediaMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const media = await readMediaBinary(getRepository(store), mediaMatch[1]);
      if (!media) {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ error: 'Không tìm thấy ảnh' }));
      }
      res.writeHead(200, {
        'Content-Type': media.mime_type,
        'Content-Length': media.buffer.length,
        'Cache-Control': 'public, max-age=31536000, immutable'
      });
      return req.method === 'HEAD' ? res.end() : res.end(media.buffer);
    }

    // 2. REST API Gateway (/api/v1/*)
    if (pathname.startsWith('/api/v1/')) {
      let body = {};
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        const limit = bodyLimitFor(pathname);
        const buf = await readBody(req, limit);
        if (buf === null) return sendTooLarge(req, res, limit);
        const raw = buf.toString('utf8');
        if (raw) {
          try { body = JSON.parse(raw); } catch { body = {}; }
        }
      }
      try {
        const result = await handleApiRequest(store, req.method, pathname, urlObj.searchParams, body, req.headers);
        res.writeHead(result.status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        return res.end(JSON.stringify(result.data, null, 2));
      } catch (err) {
        console.error(`[API 500] ${req.method} ${pathname}:`, err?.stack || err?.message || err);
        if (!res.headersSent) {
          res.writeHead(500, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          return res.end(JSON.stringify({
            error: 'Lỗi máy chủ nội bộ — vui lòng thử lại.',
            ...(process.env.NODE_ENV !== 'production' ? { detail: err?.message } : {})
          }));
        }
        return;
      }
    }

    // 3. Serve PWA Web Manifest & Service Worker
    if (pathname === '/manifest.json') {
      const manifestFile = path.join(__dirname, 'ui-design', 'manifest.json');
      if (fs.existsSync(manifestFile)) {
        res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' });
        return fs.createReadStream(manifestFile).pipe(res);
      }
    }
    if (pathname === '/sw.js') {
      const swFile = path.join(__dirname, 'ui-design', 'sw.js');
      if (fs.existsSync(swFile)) {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
        return fs.createReadStream(swFile).pipe(res);
      }
    }

    // 3b. Serve Static Assets (/assets/*)
    if (pathname.startsWith('/assets/')) {
      const assetRelative = pathname.replace(/^\/assets\//, '');
      const assetPath = path.normalize(path.join(__dirname, 'ui-design', 'assets', assetRelative));
      const assetsRoot = path.normalize(path.join(__dirname, 'ui-design', 'assets'));
      if (assetPath.startsWith(assetsRoot) && fs.existsSync(assetPath) && fs.statSync(assetPath).isFile()) {
        const ext = path.extname(assetPath).toLowerCase();
        const mimeMap = {
          '.js': 'application/javascript; charset=utf-8',
          '.css': 'text/css; charset=utf-8',
          '.json': 'application/json; charset=utf-8',
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.svg': 'image/svg+xml',
          '.ico': 'image/x-icon',
          '.webp': 'image/webp'
        };
        const contentType = mimeMap[ext] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': contentType,
          // split-img: /assets/img/<name>.<content hash>.<ext> (ui-design/build.js) never changes under its name.
          'Cache-Control': /^img\/[\w-]+\.[0-9a-f]{12}\.(jpg|png|webp)$/.test(assetRelative) ? 'public, max-age=31536000, immutable' : 'public, max-age=86400',
          'Content-Length': fs.statSync(assetPath).size
        });
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(assetPath).pipe(res);
      }
    }

    // React + Vite + Tailwind v4 editorial app (/v2, /v2/*, or primary when UI_MODE=v2)
    if (serveReactApp(req, res, pathname)) return;

    // Product entry points are separate from the password-protected Studio.
    if (serveUiPage(req, res, pathname)) return;

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Not Found', path: pathname }));
  });

  // Wire up WebSocket on the same HTTP server
  setupWebSocket(server, store);

  // Storage: call initRepository(store) before listening (done below when run directly).
  // Without it the API uses the in-memory store.
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const PORT = process.env.PORT || 3000;
  // Bind 0.0.0.0 for Render.com / production; 127.0.0.1 locally
  const HOST = process.env.HOST || '0.0.0.0';
  let server;
  try {
    // PostgreSQL when DATABASE_URL is set (refuses to start if migrations are pending), else memory
    await initRepository(store);
    // Hydrate active Admin-configured LLM provider (if any) from DB into live runtime
    await hydrateRuntimeLlmFromRepo(getRepository(store));
  } catch (err) {
    console.error(`❌ Storage init failed: ${err.message}`);
    process.exit(1);
  }
  server = createAppServer();
  // Hồ sơ đợt 3: accounts whose deletion grace period is over are deleted now and hourly.
  startDeletionJob(getRepository(store));
  const shutdown = (signal) => {
    console.log(`${signal} received, closing…`);
    if (store.repo?.flushNow) store.repo.flushNow();
    server.close(() => {
      Promise.resolve(store.repo?.pool && store.repo.pool.end()).finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  server.listen(PORT, HOST, () => {
    const primaryLabel = process.env.UI_MODE === 'v2' ? 'Editorial Web-App v2 (PRIMARY)' : 'UI/UX Classic App';
    console.log(`🚀 Hôm nay ăn gì · Taste of Vietnam Server running at http://${HOST}:${PORT}`);
    console.log(`   - ${primaryLabel}:${' '.repeat(Math.max(1, 31 - primaryLabel.length))}http://127.0.0.1:${PORT}/`);
    console.log(`   - Editorial Web-App v2 (React):  http://127.0.0.1:${PORT}/v2`);
    console.log(`   - Web v2 Bundle Ready:           ${reactAppReady() ? 'YES (web/dist)' : 'NO — run npm run build:web'}`);
    console.log(`   - Health Check:                  http://127.0.0.1:${PORT}/health`);
    console.log(`   - REST API Gateway:              http://127.0.0.1:${PORT}/api/v1/suggestions/today`);
    console.log(`   - Gemini AI Chat (M3-S04):       http://127.0.0.1:${PORT}/api/v1/chat`);
    console.log(`   - Dish Cultural Story (M14):     http://127.0.0.1:${PORT}/api/v1/dishes/DISH-101/story`);
    console.log(`   - WebSocket Live Dashboard:      ws://127.0.0.1:${PORT}/ws/merchant`);
    console.log(`   - WS Test Payload (REST):        http://127.0.0.1:${PORT}/api/v1/ws/test-payload`);
    if (process.env.GEMINI_API_KEY) {
      console.log(`   ✨ Gemini 2.0 Flash API: ACTIVE`);
    } else {
      console.log(`   ⚠️  Gemini API: Fallback mode (set GEMINI_API_KEY env to enable)`);
    }
    getJwtSecret(); // warns once if JWT_SECRET is missing
    if (!process.env.PAYOS_CHECKSUM_KEY) {
      console.log(`   ⚠️  PayOS webhook: DISABLED (set PAYOS_CHECKSUM_KEY to accept signed payment webhooks)`);
    }
    if (!process.env.SMS_API_KEY || !process.env.SMS_SECRET_KEY) {
      console.log(process.env.NODE_ENV === 'production'
        ? `   ⚠️  OTP SMS not configured: phone login disabled (guest mode still works)`
        : `   🔐 OTP dev mode: codes are logged here and returned in the API response`);
    }
  });
}
