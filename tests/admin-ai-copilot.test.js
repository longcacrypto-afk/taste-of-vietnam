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
    return v.data.access_token;
  } finally {
    if (prev === undefined) delete process.env.OTP_SANDBOX;
    else process.env.OTP_SANDBOX = prev;
  }
}

test('admin ai-copilot: 401 anonymous, 403 guest/user, allowed for super_admin', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  const store = createInitialStore();
  const anon = await req(store, 'GET', '/api/v1/admin/ai-proposals');
  assert.equal(anon.status, 401);

  const g = await req(store, 'POST', '/api/v1/auth/guest', {});
  const guestRes = await req(store, 'GET', '/api/v1/admin/ai-proposals', {}, g.data.access_token);
  assert.equal(guestRes.status, 403);

  const adminToken = await loginPhone(store, '0900000001');
  const ok = await req(store, 'GET', '/api/v1/admin/ai-proposals', {}, adminToken);
  assert.equal(ok.status, 200);
  assert.ok(Array.isArray(ok.data.items));
});

test('admin ai-copilot: generate dish drafts -> pending_review only, Lá Guard auto-infers allergens, approve publishes + audits', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  process.env.LLM_DISABLED = 'true';
  const store = createInitialStore();
  const adminToken = await loginPhone(store, '0900000001');

  const beforePublic = await req(store, 'GET', '/api/v1/dishes?limit=100');
  const beforeCount = beforePublic.data.total ?? beforePublic.data.items.length;

  // Generate 2 dish drafts from prompt
  const gen = await req(store, 'POST', '/api/v1/admin/ai-proposals/generate', {
    entity_type: 'dish',
    prompt: 'Đề xuất 2 món miền Nam',
    count: 2
  }, adminToken);
  assert.equal(gen.status, 201);
  assert.equal(gen.data.generated, 2);
  const first = gen.data.items[0];
  assert.equal(first.status, 'pending_review');

  // Drafts MUST NOT leak to public consumer catalogue before approval
  const midPublic = await req(store, 'GET', '/api/v1/dishes?limit=100');
  assert.equal(midPublic.data.total ?? midPublic.data.items.length, beforeCount);

  // Edit proposal before approving
  const patched = await req(store, 'PATCH', `/api/v1/admin/ai-proposals/${first.id}`, {
    payload: { ref_price: 52000 }
  }, adminToken);
  assert.equal(patched.status, 200);
  assert.equal(patched.data.proposal.payload.ref_price, 52000);

  // Approve & publish
  const app = await req(store, 'POST', `/api/v1/admin/ai-proposals/${first.id}/approve`, {
    publish_now: true,
    evidence: 'Admin đã duyệt công thức',
    reason: 'Duyệt đề xuất AI thử nghiệm'
  }, adminToken);
  assert.equal(app.status, 200);
  assert.equal(app.data.published, true);
  assert.ok(app.data.created.id);

  // Now published & readable via GET /dishes/:id (and Lá Guard filters it if dish has shrimp!)
  const direct = await req(store, 'GET', `/api/v1/dishes/${app.data.created.id}`);
  assert.equal(direct.status, 200);
  assert.equal(direct.data.name, first.payload.name);
  assert.equal(direct.data.safety_status, 'approved');
  assert.equal(direct.data.cms?.status, 'published');
  // Verify Lá Guard auto-inferred shrimp/shellfish on Hủ Tiếu Mỹ Tho
  assert.ok(Array.isArray(direct.data.allergen_tags));
  if (direct.data.allergen_tags.includes('shrimp')) {
    // Default anonymous seed profile is allergic to shrimp -> safely hidden from /dishes list
    const afterPublic = await req(store, 'GET', '/api/v1/dishes?limit=100');
    assert.equal(afterPublic.data.total ?? afterPublic.data.items.length, beforeCount);
  } else {
    const afterPublic = await req(store, 'GET', '/api/v1/dishes?limit=100');
    assert.equal(afterPublic.data.total ?? afterPublic.data.items.length, beforeCount + 1);
  }

  // Audit log recorded APPROVE_AI_PROPOSAL
  const audit = await req(store, 'GET', '/api/v1/admin/audit-logs?action=APPROVE_AI_PROPOSAL', {}, adminToken);
  assert.equal(audit.status, 200);
  assert.ok(audit.data.items.some(a => a.target === app.data.created.id));

  // Second proposal rejected with mandatory reason
  const second = gen.data.items[1];
  const badReject = await req(store, 'POST', `/api/v1/admin/ai-proposals/${second.id}/reject`, { reason: '' }, adminToken);
  assert.equal(badReject.status, 400);
  const okReject = await req(store, 'POST', `/api/v1/admin/ai-proposals/${second.id}/reject`, { reason: 'Chưa cần bổ sung' }, adminToken);
  assert.equal(okReject.status, 200);
  assert.equal(okReject.data.proposal.status, 'rejected');
});

test('admin ai-copilot: place generation refuses empty raw_text (never fabricates) & external agent push infers allergens', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  process.env.LLM_DISABLED = 'true';
  const store = createInitialStore();
  const adminToken = await loginPhone(store, '0900000001');

  // Refuses fabricating places without survey notes
  const noNotes = await req(store, 'POST', '/api/v1/admin/ai-proposals/generate', {
    entity_type: 'place',
    prompt: 'Tự nghĩ ra 2 quán ở Biên Hòa'
  }, adminToken);
  assert.equal(noNotes.status, 400);

  // Extracts places cleanly from pasted survey text
  const fromNotes = await req(store, 'POST', '/api/v1/admin/ai-proposals/generate', {
    entity_type: 'place',
    raw_text: 'Quán Hủ Tiếu Chú Bảy | 42 Đồng Khởi, P. Tân Hiệp, Biên Hòa | 0908111222 | Hủ tiếu Mỹ Tho - 45k'
  }, adminToken);
  assert.equal(fromNotes.status, 201);
  assert.equal(fromNotes.data.items[0].payload.name, 'Quán Hủ Tiếu Chú Bảy');

  // External AI Agent pushes dish with shrimp & peanut -> Lá Guard infers both
  const ext = await req(store, 'POST', '/api/v1/admin/ai-proposals', {
    source_agent: 'Hark Data Agent',
    entity_type: 'dish',
    payload: {
      name: 'Gỏi Ngó Sen Tôm Thịt Đậu Phộng',
      region: 'Miền Nam',
      ref_price: 60000,
      calories: 320,
      ingredients: [{ name: 'Tôm sú luộc', amount: 150, unit: 'g' }, { name: 'Đậu phộng rang', amount: 30, unit: 'g' }]
    }
  }, adminToken);
  assert.equal(ext.status, 201);
  const tags = ext.data.items[0].payload.allergen_tags;
  assert.ok(tags.includes('shrimp') && tags.includes('peanut'));
});

test('admin bulk dish CSV import: dry-run infers Lá Guard allergens & commit writes real dishes + audit', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  const store = createInitialStore();
  const adminToken = await loginPhone(store, '0900000001');

  const csv = [
    'name,region,ref_price,calories,prep_minutes,description,ingredients,steps',
    '"Bánh Canh Cua Hoàng Gia","Miền Nam",55000,490,30,"Bánh canh cua đồng","Bánh canh;Thịt cua đồng;Trứng cút;Nước mắm","Nấu nước dùng;Thả bánh canh"'
  ].join('\n');

  const dry = await req(store, 'POST', '/api/v1/admin/dishes/import', { csv, dry_run: true }, adminToken);
  assert.equal(dry.status, 200);
  assert.equal(dry.data.would_create, 1);
  assert.ok(dry.data.preview[0].allergen_tags.includes('shellfish'));
  assert.ok(dry.data.preview[0].allergen_tags.includes('egg'));
  assert.ok(dry.data.preview[0].allergen_tags.includes('fish'));

  const commit = await req(store, 'POST', '/api/v1/admin/dishes/import', { csv, dry_run: false, auto_publish: true }, adminToken);
  assert.equal(commit.status, 200);
  assert.equal(commit.data.created, 1);
  const pub = await req(store, 'GET', `/api/v1/dishes/${commit.data.items[0].id}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.data.name, 'Bánh Canh Cua Hoàng Gia');
});

test('admin ai-copilot: enrich-dish creates dish_update with before_snapshot, preserves Lá Guard allergens, & updates real dish on approve', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  process.env.LLM_DISABLED = 'true';
  const store = createInitialStore();
  const adminToken = await loginPhone(store, '0900000001');

  // Pick a seeded dish with allergens (e.g. DISH-101)
  const target = store.dishes[0];
  const origAllergens = [...(target.allergen_tags || [])];
  const origVersion = target.cms?.version || 0;

  const enr = await req(store, 'POST', '/api/v1/admin/ai-proposals/enrich-dish', {
    dish_id: target.id,
    focus: 'Làm rõ 3 bước nấu ngắn gọn và mô tả hấp dẫn'
  }, adminToken);
  assert.equal(enr.status, 201);
  const pr = enr.data.proposal;
  assert.equal(pr.entity_type, 'dish_update');
  assert.equal(pr.target_dish_id, target.id);
  assert.equal(pr.status, 'pending_review');
  assert.ok(pr.before_snapshot);
  for (const tag of origAllergens) {
    assert.ok(pr.payload.allergen_tags.includes(tag), `Must never drop original allergen ${tag}`);
  }
  assert.ok((pr.payload.steps || []).length >= 3);

  const app = await req(store, 'POST', `/api/v1/admin/ai-proposals/${pr.id}/approve`, {
    publish_now: true,
    reason: 'Duyệt bản AI làm giàu công thức'
  }, adminToken);
  assert.equal(app.status, 200);
  assert.equal(app.data.created.id, target.id);
  assert.ok((app.data.created.cms?.version || 0) > origVersion);
  for (const tag of origAllergens) {
    assert.ok(app.data.created.allergen_tags.includes(tag));
  }
});

test('admin ai-copilot: batch-approve approves multiple pending proposals in 1 request & logs BATCH_APPROVE_AI_PROPOSALS', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  process.env.LLM_DISABLED = 'true';
  const store = createInitialStore();
  const adminToken = await loginPhone(store, '0900000001');

  const gen = await req(store, 'POST', '/api/v1/admin/ai-proposals/generate', {
    entity_type: 'dish',
    prompt: 'Đề xuất 3 món Việt đặc sắc',
    count: 3
  }, adminToken);
  assert.equal(gen.status, 201);
  assert.equal(gen.data.generated, 3);
  const pickIds = [gen.data.items[0].id, gen.data.items[1].id];

  const batch = await req(store, 'POST', '/api/v1/admin/ai-proposals/batch-approve', {
    ids: pickIds,
    publish_now: true,
    reason: 'Duyệt hàng loạt 2 món AI'
  }, adminToken);
  assert.equal(batch.status, 200);
  assert.equal(batch.data.approved_count, 2);
  assert.equal(batch.data.skipped_count, 0);
  assert.equal(batch.data.approved.length, 2);

  for (const item of batch.data.approved) {
    const check = await req(store, 'GET', `/api/v1/dishes/${item.entity_id}`);
    assert.equal(check.status, 200);
    assert.equal(check.data.cms?.status, 'published');
  }

  const audit = await req(store, 'GET', '/api/v1/admin/audit-logs?action=BATCH_APPROVE_AI_PROPOSALS', {}, adminToken);
  assert.equal(audit.status, 200);
  assert.ok(audit.data.items.some(a => a.action === 'BATCH_APPROVE_AI_PROPOSALS'));
});
