// Hồ sơ over PostgreSQL: profile fields persisted in users.profile, stats from suggestion_history,
// avatar in module_records (exported, removed with the account), consent switch survives a new store.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip, resetDatabase, TEST_DATABASE_URL } from './helpers.js';
import { createPool } from '../../src/db/connection.js';
import { PostgresRepository } from '../../src/db/repository.js';
import { createInitialStore } from '../../src/data/seed.js';
import { handleApiRequest } from '../../src/api/router.js';

const png = n => 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(n, 3)]).toString('base64');

test('Hồ sơ over Postgres: fields, stats, avatar, consent, export and delete', { skip }, async () => {
  await resetDatabase();
  const pool = createPool(TEST_DATABASE_URL);
  try {
    const fresh = () => { const s = createInitialStore(); s.repo = new PostgresRepository(pool); return s; };
    const store = fresh();
    const call = (st, m, p, body, h) => handleApiRequest(st, m, p, new URLSearchParams(), body, h);
    const g = await call(store, 'POST', '/api/v1/auth/guest');
    const h = { authorization: `Bearer ${g.data.access_token}` };
    const id = g.data.guest_id;
    let r = await call(store, 'PATCH', '/api/v1/me/profile', { hard_allergies: ['milk', 'fish'], diet_mode: 'low_fat', party_size: 3, area_name: 'P. Tân Hiệp, Biên Hòa', name: 'Dedin' }, h);
    assert.equal(r.status, 200);
    r = await call(store, 'PATCH', '/api/v1/me/profile', { pdpd_consent: false }, h);
    assert.ok(r.data.consent_at);
    // a new store (another instance) reads the same saved profile
    const prof = (await call(fresh(), 'GET', '/api/v1/me/profile', undefined, h)).data;
    assert.deepEqual(prof.hard_allergies, ['dairy', 'fish']);
    assert.equal(prof.diet_mode, 'low_fat');
    assert.equal(prof.party_size, 3);
    assert.equal(prof.area_name, 'P. Tân Hiệp, Biên Hòa');
    assert.equal(prof.pdpd_consent, false);
    assert.ok(prof.consent_at);
    // soft diet keeps suggestions
    const t = await call(fresh(), 'GET', '/api/v1/suggestions/today', undefined, h);
    assert.equal(t.status, 200);
    assert.ok(t.data.items.length > 0);

    let s = await call(fresh(), 'GET', '/api/v1/me/stats', undefined, h);
    assert.equal(s.data.empty, true);
    await call(store, 'POST', '/api/v1/suggestions/feedback', { dish_id: 'DISH-101', action: 'eaten' }, h);
    await call(store, 'POST', '/api/v1/suggestions/feedback', { dish_id: 'DISH-101', action: 'eaten' }, h);
    s = await call(fresh(), 'GET', '/api/v1/me/stats', undefined, h);
    assert.equal(s.data.meals_total, 2);
    assert.equal(s.data.top_dishes[0].dish_id, 'DISH-101');
    assert.equal(s.data.top_dishes[0].count, 2);

    r = await call(store, 'PUT', '/api/v1/me/avatar', { image: png(800) }, h);
    assert.equal(r.status, 200);
    const rows = (await pool.query("SELECT COUNT(*)::int n FROM module_records WHERE module='M1' AND kind='avatar' AND owner_id=$1", [id])).rows[0].n;
    assert.equal(rows, 1);
    const av = await call(fresh(), 'GET', '/api/v1/me/avatar', undefined, h);
    assert.equal(av.data.kind, 'upload');
    assert.match(av.data.data_url, /^data:image\/png;base64,/);
    const ex = (await call(fresh(), 'GET', '/api/v1/me/export', undefined, h)).data;
    assert.equal(ex.modules.M1.avatar.length, 1);
    assert.equal(ex.profile.party_size, 3);

    assert.equal((await call(store, 'DELETE', '/api/v1/me', undefined, h)).status, 200);
    const left = (await pool.query("SELECT COUNT(*)::int n FROM module_records WHERE owner_id=$1", [id])).rows[0].n;
    assert.equal(left, 0);
  } finally { await pool.end(); }
});
