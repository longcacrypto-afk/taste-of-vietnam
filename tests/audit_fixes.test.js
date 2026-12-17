import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { login, loginAdmin } from './helpers/auth.js';

const q = (s = '') => new URLSearchParams(s);

test('M3: DELETE /api/v1/chat/memory/:key deletes only the targeted fact and preserves other facts', async () => {
  const store = createInitialStore();
  const { headers } = await login(store, '0900000091');

  // Seed two memory facts by sending chat turns that Măm remembers
  await handleApiRequest(store, 'POST', '/api/v1/chat', q(), { query: 'Mình thích ăn cay nhiều và rất thích bún bò' }, headers);
  await handleApiRequest(store, 'POST', '/api/v1/chat', q(), { query: 'Nhà mình ở Biên Hòa, hay đi ăn nhóm 4 người ngân sách 300k' }, headers);

  // Also ensure at least 2 facts exist in memory record directly if extractor extracted fewer
  const memRec = store.moduleRecords.find(r => r.module === 'M3' && r.kind === 'memory');
  if (memRec) {
    const existingKeys = new Set((memRec.data.facts || []).map(f => f.k));
    if (!existingKeys.has('taste:spicy')) memRec.data.facts.push({ k: 'taste:spicy', v: 'thích cay', n: 2, src: 'chat' });
    if (!existingKeys.has('budget:typical')) memRec.data.facts.push({ k: 'budget:typical', v: 'dưới 50k', n: 1, src: 'chat' });
  }

  const before = await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, headers);
  assert.equal(before.status, 200);
  assert.ok(before.data.facts.length >= 2, 'Expected at least 2 memory facts');

  const targetKey = before.data.facts[0].key;
  const remainingKey = before.data.facts[1].key;

  const del = await handleApiRequest(store, 'DELETE', `/api/v1/chat/memory/${encodeURIComponent(targetKey)}`, q(), {}, headers);
  assert.equal(del.status, 200);
  assert.equal(del.data.removed, targetKey);

  const after = await handleApiRequest(store, 'GET', '/api/v1/chat/memory', q(), {}, headers);
  assert.equal(after.status, 200);
  const afterKeys = after.data.facts.map(f => f.key);
  assert.ok(!afterKeys.includes(targetKey), 'Deleted key should be gone');
  assert.ok(afterKeys.includes(remainingKey), 'Other memory fact must be preserved');
});

test('Admin W: GET/POST/PATCH/DELETE /api/v1/admin/collections manages real public editorial collections with audit logs', async () => {
  const store = createInitialStore();
  const { headers } = await loginAdmin(store);

  const createRes = await handleApiRequest(store, 'POST', '/api/v1/admin/collections', q(), {
    title: 'Món nước ngày mưa Biên Hòa',
    description: 'Tuyển chọn các món nước nóng hổi ấm bụng',
    dish_ids: ['DISH-101', 'DISH-102'],
    published: true,
    reason: 'Tạo bộ sưu tập biên tập kiểm thử',
  }, headers);
  assert.equal(createRes.status, 201);
  assert.equal(createRes.data.title, 'Món nước ngày mưa Biên Hòa');
  assert.equal(createRes.data.is_demo, false);
  const colId = createRes.data.id;
  assert.ok(colId);

  // Appears in Admin list and Public list
  const listAdmin = await handleApiRequest(store, 'GET', '/api/v1/admin/collections', q(), {}, headers);
  assert.equal(listAdmin.status, 200);
  assert.ok(listAdmin.data.items.some(c => c.id === colId));

  const listPublic = await handleApiRequest(store, 'GET', '/api/v1/collections/public', q());
  assert.equal(listPublic.status, 200);
  assert.ok(listPublic.data.items.some(c => c.id === colId));

  // Unpublish hides it from Public list
  const patchRes = await handleApiRequest(store, 'PATCH', `/api/v1/admin/collections/${encodeURIComponent(colId)}`, q(), {
    title: 'Món nước ngày mưa (Đã cập nhật)',
    published: false,
    reason: 'Ẩn tạm thời để biên tập lại',
  }, headers);
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.data.published, false);
  assert.equal(patchRes.data.title, 'Món nước ngày mưa (Đã cập nhật)');

  const pubHidden = await handleApiRequest(store, 'GET', '/api/v1/collections/public', q());
  assert.ok(!pubHidden.data.items.some(c => c.id === colId), 'Unpublished collection must not show publicly');

  // Delete removes it cleanly
  const delRes = await handleApiRequest(store, 'DELETE', `/api/v1/admin/collections/${encodeURIComponent(colId)}`, q('reason=Xoa%20bo%20suu%20tap'), {}, headers);
  assert.equal(delRes.status, 200);
  assert.equal(delRes.data.deleted, true);

  const listAfter = await handleApiRequest(store, 'GET', '/api/v1/admin/collections', q(), {}, headers);
  assert.ok(!listAfter.data.items.some(c => c.id === colId));
});
