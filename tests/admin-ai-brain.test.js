import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';

function req(store, method, path, body = {}, token = null) {
  const url = new URL('http://localhost' + path);
  const headers = token ? { authorization: 'Bearer ' + token } : {};
  return handleApiRequest(store, method, url.pathname, url.searchParams, body, headers);
}

async function loginPhone(store, phone) {
  const prev = process.env.OTP_SANDBOX;
  process.env.OTP_SANDBOX = 'true';
  try {
    const r = await req(store, 'POST', '/api/v1/auth/otp/request', { phone });
    assert.equal(r.status, 200);
    const v = await req(store, 'POST', '/api/v1/auth/otp/verify', { phone, code: r.data.dev_code });
    assert.equal(v.status, 200);
    return { token: v.data.access_token, user: v.data.user };
  } finally {
    if (prev === undefined) delete process.env.OTP_SANDBOX;
    else process.env.OTP_SANDBOX = prev;
  }
}

test('admin ai-brain: RBAC enforcement + MCP secret masking (never leaks plaintext secret)', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  const store = createInitialStore();
  assert.equal((await req(store, 'GET', '/api/v1/admin/brain/overview')).status, 401);
  const user = await loginPhone(store, '0907778881');
  assert.equal((await req(store, 'GET', '/api/v1/admin/brain/overview', {}, user.token)).status, 403);

  const admin = await loginPhone(store, '0900000001');
  const save = await req(store, 'PUT', '/api/v1/admin/brain/config', {
    reason: 'Cấu hình MCP gbrain thử nghiệm',
    mcp: {
      enabled: true,
      endpoint: 'https://example-mcp.test/mcp',
      auth_mode: 'oauth2_client_credentials',
      token_url: 'https://example-mcp.test/token',
      client_id: 'fake_client_123',
      client_secret: 'super_secret_value_9999',
      write_source: 'tastevn-workspace',
      federated_read: ['tastevn-workspace', 'default']
    }
  }, admin.token);
  assert.equal(save.status, 200);
  const rawJson = JSON.stringify(save.data);
  assert.ok(!rawJson.includes('super_secret_value_9999'), 'Secret must never leak in API response');
  assert.equal(save.data.config.mcp.has_client_secret, true);
  assert.ok(save.data.config.mcp.client_secret_masked.includes('••••'));

  // Updating another setting without sending client_secret preserves existing secret
  const save2 = await req(store, 'PUT', '/api/v1/admin/brain/config', {
    reason: 'Cập nhật giới hạn trí nhớ',
    user_memory_policy: { max_facts: 50 }
  }, admin.token);
  assert.equal(save2.status, 200);
  assert.equal(save2.data.config.mcp.has_client_secret, true);
  assert.equal(save2.data.config.user_memory_policy.max_facts, 50);
});

test('admin ai-brain: Knowledge Docs & Playbooks Trainer -> Live Playground Recall -> HITL Proposal Approve', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  process.env.LLM_DISABLED = 'true';
  const store = createInitialStore();
  const admin = await loginPhone(store, '0900000001');

  // Create semantic doc & procedural playbook
  const doc = await req(store, 'POST', '/api/v1/admin/brain/docs', {
    title: 'Mẹo chọn món thanh đạm cho người tập chạy bộ',
    scope: 'dinh_duong',
    kind: 'tip',
    content: 'Người chạy bộ buổi sáng cần bổ sung tinh bột hấp thu chậm và đạm nạc như Phở Bò ít béo hoặc Cơm Gà Xé.',
    tags: 'chay-bo, the-thao',
    salience: 9,
    reason: 'Nạp kiến thức dinh dưỡng thể thao'
  }, admin.token);
  assert.equal(doc.status, 201);

  const pb = await req(store, 'POST', '/api/v1/admin/brain/playbooks', {
    name: 'Tư vấn người tập chạy bộ',
    audience: 'dinh_duong',
    trigger_keywords: 'chạy bộ, marathon',
    instruction: 'Luôn ưu tiên món giàu đạm ít mỡ và nhắc uống thêm nước bù điện giải.',
    priority: 10,
    reason: 'Tạo Playbook cho nhóm chạy bộ'
  }, admin.token);
  assert.equal(pb.status, 201);

  // Run Live Playground test -> verifies both Playbook & Doc were recalled!
  const pg = await req(store, 'POST', '/api/v1/admin/brain/playground/test', {
    query: 'Anh mới chạy bộ 10km xong, nên ăn món gì thanh đạm?',
    use_llm: false
  }, admin.token);
  assert.equal(pg.status, 200);
  assert.ok(pg.data.recalled.playbooks.some(p => p.id === pb.data.playbook.id));
  assert.ok(pg.data.recalled.docs.some(d => d.id === doc.data.doc.id));

  // Admin submits a "fix" feedback -> creates HITL proposal -> Admin approves -> publishes to Brain Docs!
  const fix = await req(store, 'POST', '/api/v1/admin/brain/playground/feedback', {
    verdict: 'fix',
    query: 'Chạy bộ xong ăn gì?',
    ideal_answer: 'Nhắc ăn sau chạy 30 phút và chọn tô phở ít bánh, thêm thịt nạc hoặc trứng chần.'
  }, admin.token);
  assert.equal(fix.status, 201);
  const propId = fix.data.proposal.id;

  const app = await req(store, 'POST', `/api/v1/admin/brain/proposals/${propId}/decide`, {
    decision: 'approve',
    reason: 'Duyệt bài học chuẩn vào AI Brain'
  }, admin.token);
  assert.equal(app.status, 200);
  assert.ok(app.data.created_doc?.id);

  // Overview shows growth & chronicle
  const ov = await req(store, 'GET', '/api/v1/admin/brain/overview', {}, admin.token);
  assert.equal(ov.status, 200);
  assert.equal(ov.data.growth_14d.length, 14);
  assert.ok(ov.data.chronicle.length >= 3);
});

test('admin ai-brain: Right-to-be-forgotten wipes user Măm memory cleanly with audit', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  process.env.LLM_DISABLED = 'true';
  const store = createInitialStore();
  const admin = await loginPhone(store, '0900000001');
  const user = await loginPhone(store, '0907778882');

  // User chats to create durable memory
  await req(store, 'POST', '/api/v1/chat', { query: 'Tôi thích ăn món miền Trung và không ăn được cay' }, user.token);
  const memBefore = await req(store, 'GET', '/api/v1/chat/memory', {}, user.token);
  assert.equal(memBefore.status, 200);
  assert.ok((memBefore.data.facts || []).length >= 1);

  // Admin wipes user memory
  const wiped = await req(store, 'POST', `/api/v1/admin/brain/users/${user.user.id}/clear-memory`, {
    reason: 'Xóa dữ liệu trí nhớ theo yêu cầu quyền riêng tư của khách'
  }, admin.token);
  assert.equal(wiped.status, 200);
  assert.equal(wiped.data.cleared, true);
  assert.equal(wiped.data.had_memory, true);

  const memAfter = await req(store, 'GET', '/api/v1/chat/memory', {}, user.token);
  assert.equal((memAfter.data.facts || []).length, 0);
});
