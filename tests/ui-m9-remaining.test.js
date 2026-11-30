// fix/m9-remaining, brought onto main f508a17. M9-S02 "Vector DB" reads has_embedding from the
// dashboard response, which the server fills from storage (false until a vector exists).
// The PR's M9-S07 design-preview part was dropped: main switched ads moderation on
// (TOV_FEATURES.adsModeration: true, live GET /admin/ads + moderate).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { loginAdmin, login } from './helpers/auth.js';
import { getRepository } from '../src/db/repository.js';

const runtime = fs.readFileSync('ui-design/src/product_runtime.js', 'utf8');
const between = (a, b) => {
  const i = runtime.indexOf(a), j = runtime.indexOf(b, i + a.length);
  assert.ok(i >= 0 && j > i, `markers ${a} / ${b}`);
  return runtime.slice(i, j);
};
const plain = (v) => JSON.parse(JSON.stringify(v));

test('M9-S02: dashboard catalog carries has_embedding from storage (false: no vectors yet)', async () => {
  const store = createInitialStore();
  const admin = await loginAdmin(store);
  const dash = () => handleApiRequest(store, 'GET', '/api/v1/admin/dashboard', new URLSearchParams(), {}, admin.headers);
  const r = await dash();
  assert.equal(r.status, 200);
  assert.ok(r.data.catalog.length > 0);
  for (const d of r.data.catalog) assert.equal(d.has_embedding, false, d.id);
  // The flag is the storage answer, not a constant.
  getRepository(store).listEmbeddedDishIds = async () => ['DISH-101'];
  const r2 = await dash();
  assert.deepEqual(r2.data.catalog.filter((d) => d.has_embedding).map((d) => d.id), ['DISH-101']);
  assert.ok(r2.data.catalog.filter((d) => d.id !== 'DISH-101').every((d) => d.has_embedding === false));
  // Public dish API is unchanged.
  const pub = await handleApiRequest(store, 'GET', '/api/v1/dishes/DISH-101', new URLSearchParams(), {}, admin.headers);
  assert.equal(pub.status, 200);
  assert.equal('has_embedding' in pub.data, false);
  // A role without the catalogue still gets none.
  const ops = await login(store, '0900000088');
  await getRepository(store).assignRole(ops.user.id, 'ops_admin');
  const r3 = await handleApiRequest(store, 'GET', '/api/v1/admin/dashboard', new URLSearchParams(), {}, ops.headers);
  assert.deepEqual(plain(r3.data.catalog), []);
});

test('M9-S02 "Vector DB" cell shows pgvector only from the real has_embedding flag (main UI)', () => {
  const cell = between('    if(id==="M9-S02") {', '    if(id==="M9-S03") {');
  assert.match(cell, /if\(a\.has_embedding===true\) text\(cells\[4\],"pgvector ✔"\);/);
  assert.match(cell, /text\(cells\[4\],"Chưa có vector"\+SOON\)/);
  assert.match(runtime, /adsModeration: true,/, 'M9-S07 stays live as on main');
});
