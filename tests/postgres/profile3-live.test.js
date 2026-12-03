// Hồ sơ đợt 3 over PostgreSQL: device sessions and the deletion request live in module_records,
// so they hold across instances; kcal_goal persists; the purge job deletes after the grace period.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip, resetDatabase, TEST_DATABASE_URL } from './helpers.js';
import { createPool } from '../../src/db/connection.js';
import { PostgresRepository } from '../../src/db/repository.js';
import { createInitialStore } from '../../src/data/seed.js';
import { handleApiRequest } from '../../src/api/router.js';
import { purgeDueDeletions, DELETION_GRACE_DAYS } from '../../src/services/accountSessions.js';

test('Hồ sơ đợt 3 over Postgres: phiên theo thiết bị, kcal, xóa có hạn chờ + job', { skip }, async () => {
  await resetDatabase();
  const pool = createPool(TEST_DATABASE_URL);
  try {
    const fresh = () => { const s = createInitialStore(); s.repo = new PostgresRepository(pool); return s; };
    const call = (st, m, p, body, h) => handleApiRequest(st, m, p, new URLSearchParams(), body, h);
    const signIn = async (ua) => {
      const st = fresh();
      const req = await call(st, 'POST', '/api/v1/auth/otp/request', { phone: '0900000089' });
      const ver = await call(st, 'POST', '/api/v1/auth/otp/verify', { phone: '0900000089', code: req.data.dev_code }, { 'user-agent': ua });
      return { authorization: `Bearer ${ver.data.access_token}`, sid: ver.data.session_id, pending: ver.data.deletion_pending };
    };
    const a = await signIn('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile Safari/604.1');
    const b = await signIn('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36');
    let list = await call(fresh(), 'GET', '/api/v1/me/sessions', undefined, b);
    assert.deepEqual(list.data.items.map(i => [i.label, i.current]), [['Chrome · Windows', true], ['Safari · iPhone', false]]);
    assert.equal((await call(fresh(), 'DELETE', `/api/v1/me/sessions/${a.sid}`, undefined, b)).status, 200);
    assert.equal((await call(fresh(), 'GET', '/api/v1/me/profile', undefined, a)).status, 401, 'another instance refuses the signed-out device');
    assert.equal((await call(fresh(), 'PATCH', '/api/v1/me/profile', { kcal_goal: 2000 }, b)).data.kcal_goal, 2000);
    assert.equal((await call(fresh(), 'GET', '/api/v1/me/stats', undefined, b)).data.kcal_today.goal, 2000);
    // deletion request → signed out everywhere; sign in again shows it; cancel; schedule; purge.
    const del = await call(fresh(), 'POST', '/api/v1/me/deletion', { confirm: 'XÓA' }, b);
    assert.equal(del.data.scheduled, true);
    assert.equal((await call(fresh(), 'GET', '/api/v1/me/profile', undefined, b)).status, 401);
    const c = await signIn('Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36');
    assert.equal(c.pending.days_left, DELETION_GRACE_DAYS);
    assert.equal((await call(fresh(), 'DELETE', '/api/v1/me/deletion', undefined, c)).status, 200);
    const repo = new PostgresRepository(pool);
    await call(fresh(), 'POST', '/api/v1/me/deletion', { confirm: 'XÓA' }, c);
    const uid = (await pool.query("SELECT id FROM users WHERE phone LIKE '%900000089'")).rows[0].id;
    assert.deepEqual(await purgeDueDeletions(repo), []);
    assert.deepEqual(await purgeDueDeletions(repo, Date.now() + (DELETION_GRACE_DAYS + 1) * 86400000), [uid]);
    assert.equal((await pool.query('SELECT 1 FROM users WHERE id=$1', [uid])).rowCount, 0);
    assert.equal((await pool.query('SELECT 1 FROM module_records WHERE owner_id=$1', [uid])).rowCount, 0);
  } finally { await pool.end(); }
});
