import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../server.js';

async function withServer(fn) {
  const srv = createAppServer({ seedDemoCatalog: true, seedDemoModules: true, disableRateLimit: true });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  const base = `http://127.0.0.1:${port}`;
  const req = async (path, opts = {}) => {
    const res = await fetch(`${base}${path}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };
  try {
    await fn(req);
  } finally {
    await new Promise((r) => srv.close(r));
  }
}

test('M2 dish personal kitchen notes: anonymous GET, per-user PUT/GET/DELETE isolation, XSS strip', async () => {
  await withServer(async (req) => {
    // 1. Anonymous GET returns empty note without 401
    const anonGet = await req('/api/v1/dishes/DISH-101/note');
    assert.equal(anonGet.status, 200);
    assert.equal(anonGet.data.note, '');
    assert.equal(anonGet.data.signed_in, false);

    // 2. Anonymous PUT rejected with 401
    const anonPut = await req('/api/v1/dishes/DISH-101/note', {
      method: 'PUT',
      body: JSON.stringify({ note: 'Giảm đường' }),
    });
    assert.equal(anonPut.status, 401);

    // 3. Create two separate guest users to verify private isolation
    const g1 = await req('/api/v1/auth/guest', { method: 'POST', body: '{}' });
    const g2 = await req('/api/v1/auth/guest', { method: 'POST', body: '{}' });
    const h1 = { Authorization: `Bearer ${g1.data.access_token}` };
    const h2 = { Authorization: `Bearer ${g2.data.access_token}` };

    // 4. Save note with HTML tags -> stripped safely
    const save1 = await req('/api/v1/dishes/DISH-101/note', {
      method: 'PUT',
      headers: h1,
      body: JSON.stringify({ note: '<b>Nhà ăn nhạt</b>, giảm 1/2 muỗng nước mắm' }),
    });
    assert.equal(save1.status, 200);
    assert.equal(save1.data.saved, true);
    assert.equal(save1.data.note.includes('<'), false);
    assert.ok(save1.data.note.includes('giảm 1/2 muỗng nước mắm'));

    // 5. User 1 sees their own note; User 2 sees empty
    const read1 = await req('/api/v1/dishes/DISH-101/note', { headers: h1 });
    assert.equal(read1.status, 200);
    assert.equal(read1.data.note, save1.data.note);

    const read2 = await req('/api/v1/dishes/DISH-101/note', { headers: h2 });
    assert.equal(read2.status, 200);
    assert.equal(read2.data.note, '');

    // 6. Empty PUT deletes note cleanly
    const del1 = await req('/api/v1/dishes/DISH-101/note', {
      method: 'PUT',
      headers: h1,
      body: JSON.stringify({ note: '   ' }),
    });
    assert.equal(del1.status, 200);
    assert.equal(del1.data.deleted, true);

    const afterDel = await req('/api/v1/dishes/DISH-101/note', { headers: h1 });
    assert.equal(afterDel.data.note, '');

    // 7. Unknown dish returns 404
    const notFound = await req('/api/v1/dishes/NO-SUCH-DISH/note', {
      method: 'PUT',
      headers: h1,
      body: JSON.stringify({ note: 'Test' }),
    });
    assert.equal(notFound.status, 404);
  });
});

test('M18 /fridge/suggestions returns missing ingredient names and coverage_pct for buy-missing UX', async () => {
  await withServer(async (req) => {
    const g = await req('/api/v1/auth/guest', { method: 'POST', body: '{}' });
    const h = { Authorization: `Bearer ${g.data.access_token}` };
    await req('/api/v1/fridge/inventory', {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ name: 'Thịt bò', quantity: 300, unit: 'g', compartment: 'chill', expires_in_days: 1 }),
    });
    const sug = await req('/api/v1/fridge/suggestions?limit=10', { headers: h });
    assert.equal(sug.status, 200);
    assert.ok(Array.isArray(sug.data.items));
    assert.ok(sug.data.items.length > 0);
    const first = sug.data.items[0];
    assert.ok(Array.isArray(first.missing), 'suggestion should expose missing ingredient names array');
    assert.equal(typeof first.coverage_pct, 'number');
    assert.equal(first.missing_count >= 0, true);
  });
});
