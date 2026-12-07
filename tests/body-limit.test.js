// server.js body limits: 1 MB JSON for every API route, 10 MB only for the photo routes
// (≤4 images × 1,5 MB as base64). Too large → 413 with a Vietnamese message, before JSON.parse.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createAppServer, bodyLimitFor, BODY_LIMIT_BYTES, IMAGE_BODY_LIMIT_BYTES, tooLargeMessage } from '../server.js';
import { MAX_IMAGE_BYTES, FRIDGE_MAX_IMAGES } from '../src/services/mamVision.js';

async function withServer(fn) {
  const server = createAppServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try { await fn(server.address().port); } finally { server.close(); server.closeAllConnections?.(); }
}

// Raw http so a declared/streamed oversize body is observable even when the server cuts the upload.
function post(port, path, body, { chunked = false } = {}) {
  return new Promise((resolve, reject) => {
    const headers = { 'Content-Type': 'application/json' };
    if (!chunked) headers['Content-Length'] = Buffer.byteLength(body);
    const req = http.request({ host: '127.0.0.1', port, path, method: 'POST', headers }, res => {
      const parts = [];
      res.on('data', c => parts.push(c));
      res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(parts).toString('utf8') || '{}') }));
    });
    req.on('error', reject);
    if (chunked) {
      const step = 256 * 1024;
      let i = 0;
      const pump = () => {
        while (i < body.length) {
          const ok = req.write(body.slice(i, i + step)); i += step;
          if (!ok) return req.once('drain', pump);
        }
        req.end();
      };
      pump();
    } else req.end(body);
  });
}

test('limits: 1 MB default, 10 MB on photo routes, enough for 4 images of 1,5 MB as base64', () => {
  assert.equal(BODY_LIMIT_BYTES, 1024 * 1024);
  assert.equal(bodyLimitFor('/api/v1/auth/guest'), BODY_LIMIT_BYTES);
  assert.equal(bodyLimitFor('/api/v1/fridge/inventory'), BODY_LIMIT_BYTES);
  for (const p of ['/api/v1/chat', '/api/v1/chat/ingredients', '/api/v1/fridge/photo']) assert.equal(bodyLimitFor(p), IMAGE_BODY_LIMIT_BYTES);
  const fourImages = FRIDGE_MAX_IMAGES * Math.ceil(MAX_IMAGE_BYTES * 4 / 3 + 64);
  assert.ok(fourImages + 4096 < IMAGE_BODY_LIMIT_BYTES);
  assert.match(tooLargeMessage(BODY_LIMIT_BYTES), /quá lớn \(tối đa 1 MB\)/);
});

test('ordinary API route: >1 MB body → 413 tiếng Việt (Content-Length and chunked)', async () => {
  await withServer(async port => {
    const big = JSON.stringify({ name: 'x'.repeat(BODY_LIMIT_BYTES + 10) });
    for (const chunked of [false, true]) {
      const r = await post(port, '/api/v1/auth/guest', big, { chunked });
      assert.equal(r.status, 413, `chunked=${chunked}`);
      assert.equal(r.json.code, 'payload_too_large');
      assert.match(r.json.error, /Dữ liệu gửi lên quá lớn/);
    }
  });
});

test('small body still reaches the API; photo route accepts a 5 MB body (validated by the route itself)', async () => {
  await withServer(async port => {
    const ok = await post(port, '/api/v1/auth/guest', JSON.stringify({}));
    assert.notEqual(ok.status, 413);
    const fiveMb = JSON.stringify({ images: ['data:image/jpeg;base64,' + 'A'.repeat(5 * 1024 * 1024)] });
    const photo = await post(port, '/api/v1/fridge/photo', fiveMb);
    assert.notEqual(photo.json.code, 'payload_too_large');
    const huge = JSON.stringify({ images: ['data:image/jpeg;base64,' + 'A'.repeat(IMAGE_BODY_LIMIT_BYTES)] });
    const r = await post(port, '/api/v1/chat', huge, { chunked: true });
    assert.equal(r.status, 413);
    assert.match(r.json.error, /tối đa 10 MB/);
  });
});
