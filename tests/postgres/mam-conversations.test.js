// Măm multi-conversation chat on PostgreSQL (module_records, kind 'conversation'): survives a
// restart, list / messages pages / rename / delete, 6 h auto-new, 90-day + 50 prune, isolation,
// export and account deletion, no images stored. Provider disabled (local engine).
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip, resetDatabase, TEST_DATABASE_URL } from './helpers.js';
import { createPool } from '../../src/db/connection.js';
import { PostgresRepository } from '../../src/db/repository.js';
import { createInitialStore } from '../../src/data/seed.js';
import { handleApiRequest } from '../../src/api/router.js';
import { resetLlmStatus } from '../../src/services/llmClient.js';

const q = (o = {}) => new URLSearchParams(o);
const pgStore = pool => { const s = createInitialStore(); s.repo = new PostgresRepository(pool); return s; };
async function login(store, phone) {
  const r = await handleApiRequest(store, 'POST', '/api/v1/auth/otp/request', q(), { phone });
  const v = await handleApiRequest(store, 'POST', '/api/v1/auth/otp/verify', q(), { phone, code: r.data.dev_code });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  return { headers: { authorization: `Bearer ${v.data.access_token}` }, user: { id: v.data.user.id } };
}
const api = (store, s, method, path, body = {}, params = {}) => handleApiRequest(store, method, path, q(params), body, s.headers);

test('Măm conversations over Postgres', { skip }, async () => {
  const saved = process.env.LLM_DISABLED;
  process.env.LLM_DISABLED = 'true'; resetLlmStatus();
  await resetDatabase();
  const pool = createPool(TEST_DATABASE_URL);
  try {
    const store = pgStore(pool);
    const a = await login(store, '0933000001'), b = await login(store, '0933000002');
    const r1 = await api(store, a, 'POST', '/api/v1/chat', { query: 'Tối nay 2 người 200k, sđt 0901234567' });
    assert.equal(r1.status, 200);
    const A = r1.data.conversation.id;
    await api(store, a, 'POST', '/api/v1/chat', { query: 'rẻ hơn chút' });
    // restart: a fresh store reads the same rows
    const s2 = pgStore(pool);
    const list = await api(s2, a, 'GET', '/api/v1/chat/conversations');
    assert.equal(list.data.items.length, 1); assert.equal(list.data.items[0].message_count, 4);
    assert.match(list.data.items[0].title, /^Tối nay 2 người 200k/); assert.doesNotMatch(list.data.items[0].title, /0901/);
    const msgs = await api(s2, a, 'GET', `/api/v1/chat/conversations/${A}/messages`, {}, { limit: 3 });
    assert.equal(msgs.data.items.length, 3); assert.equal(msgs.data.has_more, true);
    const older = await api(s2, a, 'GET', `/api/v1/chat/conversations/${A}/messages`, {}, { before: msgs.data.next_before });
    assert.equal(older.data.items.length, 1); assert.doesNotMatch(older.data.items[0].text, /0901234567/);
    // follow-up still in the same conversation after the restart
    const f = await api(s2, a, 'POST', '/api/v1/chat', { query: 'đổi món khác' });
    assert.equal(f.data.conversation.id, A); assert.equal(f.data.follow_up, true);
    // rename + isolation
    assert.equal((await api(s2, a, 'PATCH', `/api/v1/chat/conversations/${A}`, { title: 'Bữa tối' })).data.conversation.title, 'Bữa tối');
    for (const [m, p] of [['GET', `/api/v1/chat/conversations/${A}/messages`], ['PATCH', `/api/v1/chat/conversations/${A}`], ['DELETE', `/api/v1/chat/conversations/${A}`]])
      assert.equal((await api(s2, b, m, p, { title: 'x' })).status, 404);
    assert.equal((await api(s2, b, 'POST', '/api/v1/chat', { query: 'x', conversation_id: A })).status, 404);
    // 6 h idle → new conversation
    await pool.query(`UPDATE module_records SET data = jsonb_set(data, '{last_message_at}', to_jsonb($2::text)) WHERE id=$1`, [A, new Date(Date.now() - 7 * 3600000).toISOString()]);
    const n = await api(s2, a, 'POST', '/api/v1/chat', { query: 'Trưa nay ăn gì' });
    assert.notEqual(n.data.conversation.id, A); assert.equal(n.data.conversation.created, true);
    // 90-day prune on list, 50 cap on create
    await pool.query(`UPDATE module_records SET data = jsonb_set(data, '{last_message_at}', to_jsonb($2::text)) WHERE id=$1`, [A, new Date(Date.now() - 95 * 86400000).toISOString()]);
    const l2 = await api(s2, a, 'GET', '/api/v1/chat/conversations');
    assert.deepEqual(l2.data.items.map(c => c.id), [n.data.conversation.id]);
    for (let i = 0; i < 52; i++) await api(s2, a, 'POST', '/api/v1/chat/conversations');
    const cnt = (await pool.query(`SELECT COUNT(*)::int c FROM module_records WHERE module='M3' AND kind='conversation' AND owner_id=$1`, [a.user.id])).rows[0].c;
    assert.equal(cnt, 50);
    // delete one
    const last = (await api(s2, a, 'GET', '/api/v1/chat/conversations')).data.items[0].id;
    assert.equal((await api(s2, a, 'DELETE', `/api/v1/chat/conversations/${last}`)).status, 200);
    assert.equal((await api(s2, a, 'GET', `/api/v1/chat/conversations/${last}`)).status, 404);
    // export + no image bytes + account deletion
    const exp = await api(s2, a, 'GET', '/api/v1/me/export');
    assert.equal(exp.data.modules.M3.conversation.length, 49);
    assert.doesNotMatch(JSON.stringify((await pool.query('SELECT data FROM module_records')).rows), /base64|data:image/);
    assert.equal((await api(s2, a, 'DELETE', '/api/v1/me')).status, 200);
    const left = (await pool.query(`SELECT COUNT(*)::int c FROM module_records WHERE owner_id=$1`, [a.user.id])).rows[0].c;
    assert.equal(left, 0);
  } finally {
    await pool.end();
    if (saved === undefined) delete process.env.LLM_DISABLED; else process.env.LLM_DISABLED = saved;
    resetLlmStatus();
  }
});
