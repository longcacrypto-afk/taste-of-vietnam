import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createAppServer } from '../server.js';

function startTestServer() {
  const srv = createAppServer();
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      resolve({ srv, base: `http://127.0.0.1:${port}` });
    });
  });
}

function rawGet(url, method = 'GET', headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const rawBuf = Buffer.concat(chunks);
        resolve({
          status: res.statusCode,
          headers: res.headers,
          rawLen: rawBuf.length,
          body: rawBuf.toString('utf8'),
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

test('web/dist production bundle exists and references /v2/assets/*', () => {
  const distHtml = path.resolve('web/dist/index.html');
  assert.ok(fs.existsSync(distHtml), 'web/dist/index.html must exist');
  const html = fs.readFileSync(distHtml, 'utf8');
  assert.match(html, /\/v2\/assets\/index-[\w-]+\.js/, 'index.html references built JS bundle');
  assert.match(html, /\/v2\/assets\/index-[\w-]+\.css/, 'index.html references built CSS bundle');
  assert.match(html, /rel="manifest" href="\/v2\/manifest\.json"/, 'index.html links v2 PWA manifest');
  assert.ok(fs.existsSync(path.resolve('ui-design/assets/icon-192.png')), 'icon-192.png must exist');
  assert.ok(fs.existsSync(path.resolve('ui-design/assets/icon-512.png')), 'icon-512.png must exist');
});

test('server.js serves React /v2 SPA routes, immutable assets, and blocks path traversal', async () => {
  const { srv, base } = await startTestServer();
  try {
    const routes = [
      '/v2',
      '/v2/',
      '/v2/explore',
      '/v2/mam',
      '/v2/places',
      '/v2/meal-plan',
      '/v2/fridge',
      '/v2/spin',
      '/v2/saved',
      '/v2/profile',
      '/v2/community',
      '/v2/culture',
      '/v2/booking',
      '/v2/nutrition',
      '/v2/alerts',
      '/v2/onboarding',
      '/v2/partner',
      '/v2/dishes/DISH-101',
    ];
    for (const r of routes) {
      const res = await rawGet(base + r);
      assert.equal(res.status, 200, `${r} should return 200`);
      assert.match(res.headers['content-type'] || '', /text\/html/, `${r} should be text/html`);
      assert.match(res.body, /id="root"/, `${r} should contain React mount root`);
    }

    // Extract actual built JS asset and verify immutable serving
    const rootRes = await rawGet(base + '/v2');
    const jsMatch = rootRes.body.match(/\/v2\/assets\/index-[\w-]+\.js/);
    assert.ok(jsMatch, 'built JS path found in HTML');
    const jsRes = await rawGet(base + jsMatch[0]);
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers['content-type'] || '', /javascript/);
    assert.match(jsRes.headers['cache-control'] || '', /immutable/);

    // Verify gzip compression on /v2/assets/*.js (~3.8x smaller transfer) and /favicon.ico 200
    const gzRes = await rawGet(base + jsMatch[0], 'GET', { 'Accept-Encoding': 'gzip' });
    assert.equal(gzRes.status, 200);
    assert.equal(gzRes.headers['content-encoding'], 'gzip');
    assert.ok(gzRes.rawLen < jsRes.rawLen * 0.45, 'gzipped JS must be under 45% of raw size');

    const favRes = await rawGet(base + '/favicon.ico');
    assert.equal(favRes.status, 200);
    assert.match(favRes.headers['content-type'] || '', /image\/png/);

    // Verify 405 on POST /v2 and 404 on asset traversal
    const postRes = await rawGet(base + '/v2', 'POST');
    assert.equal(postRes.status, 405);

    const travRes = await rawGet(base + '/v2/assets/../../server.js');
    assert.equal(travRes.status, 404);

    // Verify /v2/manifest.json, PWA icons and /health report web_v2_ready
    const manRes = await rawGet(base + '/v2/manifest.json');
    assert.equal(manRes.status, 200);
    assert.match(manRes.headers['content-type'] || '', /manifest\+json/);
    const manifest = JSON.parse(manRes.body);
    assert.equal(manifest.start_url, '/v2');

    const iconRes = await rawGet(base + '/assets/icon-192.png');
    assert.equal(iconRes.status, 200);
    assert.match(iconRes.headers['content-type'] || '', /image\/png/);

    const healthRes = await rawGet(base + '/health');
    assert.equal(healthRes.status, 200);
    const health = JSON.parse(healthRes.body);
    assert.equal(health.web_v2_ready, true);

    // Verify legacy routes and /studio gate are completely untouched
    const legacyApp = await rawGet(base + '/app');
    assert.equal(legacyApp.status, 200);
    const studioRes = await rawGet(base + '/studio');
    assert.ok([401, 404].includes(studioRes.status), '/studio remains password gated');
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('UI_MODE=v2 serves React bundle on / and /app while keeping /studio gated', async () => {
  const prev = process.env.UI_MODE;
  process.env.UI_MODE = 'v2';
  const { srv, base } = await startTestServer();
  try {
    for (const r of ['/', '/app/mam', '/explore', '/dishes/DISH-101', '/partner', '/nutrition']) {
      const res = await rawGet(base + r);
      assert.equal(res.status, 200, `UI_MODE=v2 ${r} should return 200`);
      assert.match(res.body, /\/v2\/assets\/index-/, `UI_MODE=v2 ${r} should serve React v2`);
    }

    // /health stays JSON even when UI_MODE=v2
    const health = await rawGet(base + '/health');
    assert.equal(health.status, 200);
    assert.equal(JSON.parse(health.body).ui_mode, 'v2');

    const studio = await rawGet(base + '/studio');
    assert.ok([401, 404].includes(studio.status));
  } finally {
    if (prev === undefined) delete process.env.UI_MODE;
    else process.env.UI_MODE = prev;
    await new Promise((r) => srv.close(r));
  }
});

test('OTP_SANDBOX=true allows admin OTP login in production mode and real Admin dish creation + publish', async () => {
  const prevEnv = {
    NODE_ENV: process.env.NODE_ENV,
    OTP_SANDBOX: process.env.OTP_SANDBOX,
    ADMIN_PHONES: process.env.ADMIN_PHONES,
  };
  process.env.NODE_ENV = 'production';
  process.env.OTP_SANDBOX = 'true';
  process.env.ADMIN_PHONES = '0900000001';
  const { srv, base } = await startTestServer();
  try {
    const reqOtp = await fetch(`${base}/api/v1/auth/otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '0900000001' }),
    });
    assert.equal(reqOtp.status, 200);
    const otpBody = await reqOtp.json();
    assert.equal(otpBody.channel, 'sandbox');
    assert.match(otpBody.dev_code, /^\d{6}$/);

    const verOtp = await fetch(`${base}/api/v1/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '0900000001', code: otpBody.dev_code }),
    });
    assert.equal(verOtp.status, 200);
    const verBody = await verOtp.json();
    assert.equal(verBody.role, 'super_admin');
    assert.ok(verBody.access_token);

    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${verBody.access_token}`,
    };
    const createRes = await fetch(`${base}/api/v1/admin/dishes`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Bún Chả Test Admin',
        region: 'Miền Bắc',
        ref_price: 55000,
        calories: 520,
        meal_slots: ['lunch'],
        ingredients: [{ name: 'Thịt nướng', amount: 150, unit: 'g' }],
        steps: [{ title: 'Nướng thịt', text: 'Nướng than hoa thơm', duration_min: 15 }],
        source: { author: 'Admin Test', url: '', license: 'Internal' },
        reason: 'Test Admin CMS create',
      }),
    });
    assert.equal(createRes.status, 201);
    const dish = await createRes.json();
    assert.ok(dish.id);

    const verRes = await fetch(`${base}/api/v1/admin/dishes/${encodeURIComponent(dish.id)}/verify`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        version: dish.cms.version,
        allergen_verified: true,
        diet_verified: true,
        evidence: 'Kiểm tra nguyên liệu OK',
        reason: 'Verify test',
      }),
    });
    assert.equal(verRes.status, 200);
    const verified = await verRes.json();

    const pubRes = await fetch(`${base}/api/v1/admin/dishes/${encodeURIComponent(dish.id)}/publish`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ version: verified.cms.version, reason: 'Publish test' }),
    });
    assert.equal(pubRes.status, 200);
    const published = await pubRes.json();
    assert.equal(published.cms.status, 'published');

    // Verify inline Admin dish update (PATCH /admin/dishes/:id)
    const patchRes = await fetch(`${base}/api/v1/admin/dishes/${encodeURIComponent(dish.id)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Bún Chả Test Admin Đã Sửa',
        ref_price: 60000,
        calories: 540,
        reason: 'Inline edit test',
      }),
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.ref_price, 60000);
    assert.equal(patched.name, 'Bún Chả Test Admin Đã Sửa');
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await new Promise((r) => srv.close(r));
  }
});
