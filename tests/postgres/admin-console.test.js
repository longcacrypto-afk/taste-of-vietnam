// Khu Quản trị console on PostgreSQL (migration 021). Same contract as tests/admin-console.test.js.
import { consoleContracts } from '../contracts/adminConsoleContract.js';
import { createInitialStore } from '../../src/data/seed.js';
import { initRepository } from '../../src/db/repository.js';
import { skip, resetDatabase, TEST_DATABASE_URL } from './helpers.js';
consoleContracts(async t => {
  process.env.SEED_DEMO_CATALOG = 'true'; // demo rows to clean up
  await resetDatabase();
  process.env.SEED_DEMO_CATALOG = 'false';
  const store = createInitialStore();
  const repo = await initRepository(store, { databaseUrl: TEST_DATABASE_URL, log: () => {} });
  t.after(() => repo.pool.end());
  return { store, repo };
}, { skip });

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rawPool } from './helpers.js';
test('migration 021 is idempotent (re-run changes nothing)', { skip }, async () => {
  await resetDatabase();
  const pool = rawPool();
  try {
    const sql = fs.readFileSync(new URL('../../src/db/migrations/021_admin_console.sql', import.meta.url), 'utf8');
    await pool.query(sql); await pool.query(sql);
    const cols = (await pool.query(`SELECT table_name, column_name FROM information_schema.columns
      WHERE (table_name, column_name) IN (('dishes','admin_hidden'),('places','admin_hidden'),('users','locked_at'),('users','locked_reason'),('users','locked_by'))`)).rows;
    assert.equal(cols.length, 5);
    assert.equal(Number((await pool.query('SELECT COUNT(*) AS n FROM dishes WHERE admin_hidden')).rows[0].n), 0);
  } finally { await pool.end(); }
});
