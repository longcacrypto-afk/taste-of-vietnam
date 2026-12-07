// Sweep "plan" over PostgreSQL: the place's answer (M6-S02) reaches the customer — M13 list keeps a
// rejection with its reason, and M8 writes exactly one in-app note per answer (module_records).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../../src/data/seed.js';
import { handleApiRequest } from '../../src/api/router.js';
import { initRepository } from '../../src/db/repository.js';
import { skip, resetDatabase, rawPool, TEST_DATABASE_URL } from './helpers.js';

process.env.MERCHANT_PHONES = [process.env.MERCHANT_PHONES, '0900000002'].filter(Boolean).join(',');
let store, db;
const api = (method, path, who, body = {}, query = '') => handleApiRequest(store, method, '/api/v1' + path, new URLSearchParams(query), body, who?.headers || {});
async function login(phone) {
  const r = await api('POST', '/auth/otp/request', null, { phone });
  const v = await api('POST', '/auth/otp/verify', null, { phone, code: r.data.dev_code });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  return { headers: { authorization: `Bearer ${v.data.access_token}` }, id: v.data.user.id };
}
const vnDate = (plus = 0) => new Date(Date.now() + 7 * 3600000 + plus * 86400000).toISOString().slice(0, 10);
before(async () => {
  if (skip) return;
  await resetDatabase();
  store = createInitialStore();
  await initRepository(store, { databaseUrl: TEST_DATABASE_URL, log: () => {} });
  db = rawPool();
});
after(async () => {
  if (skip) return;
  await db.end();
  await store.repo.pool.end();
});

test('PG: rejected booking stays visible with reason; M8 booking notes persisted once, outside the cap', { skip }, async () => {
  const m = await login('0900000002');
  const c = await login('0913300001');
  const date = vnDate(2);
  const b1 = await api('POST', '/bookings', c, { place_id: 'PLACE-401', date, time: '18:00', party_size: 2 });
  const b2 = await api('POST', '/bookings', c, { place_id: 'PLACE-401', date, time: '18:30', party_size: 2 });
  assert.equal(b1.status, 200, JSON.stringify(b1.data));
  assert.equal((await api('POST', `/merchant/bookings/${b1.data.id}/confirm`, m)).status, 200);
  assert.equal((await api('POST', `/merchant/bookings/${b2.data.id}/reject`, m, { reason: 'Kín bàn giờ này' })).status, 200);
  const mine = await api('GET', '/bookings', c);
  const rej = mine.data.active.find(b => b.id === b2.data.id);
  assert.equal(rej.place_status, 'rejected');
  assert.equal(rej.place_reason, 'Kín bàn giờ này');
  await Promise.all([api('GET', '/notifications', c), api('GET', '/notifications', c)]);
  const n = await api('GET', '/notifications', c);
  assert.equal(n.data.inbox.filter(x => x.slot === 'booking').length, 2);
  assert.equal(n.data.sent_today, 0);
  const rows = await db.query("SELECT id FROM module_records WHERE module = 'M8' AND kind = 'notification' AND id LIKE 'M8-BK-%'");
  assert.equal(rows.rowCount, 2);
});
