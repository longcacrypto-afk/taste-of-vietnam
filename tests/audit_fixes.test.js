import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { demoModulesDisabled } from '../src/modules/index.js';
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

test('Admin AI Copilot: PATCH /api/v1/admin/ai-proposals/:id edits a dish_update proposal cleanly', async () => {
  const store = createInitialStore();
  const { headers } = await loginAdmin(store);

  const enrichRes = await handleApiRequest(store, 'POST', '/api/v1/admin/ai-proposals/enrich-dish', q(), {
    dish_id: 'DISH-101',
    instructions: 'Bổ sung mô tả chi tiết hơn',
  }, headers);
  assert.equal(enrichRes.status, 201);
  const prop = enrichRes.data.proposal || enrichRes.data;
  assert.equal(prop.entity_type, 'dish_update');
  const propId = prop.id;

  const editRes = await handleApiRequest(store, 'PATCH', `/api/v1/admin/ai-proposals/${encodeURIComponent(propId)}`, q(), {
    payload: {
      ...prop.payload,
      description: 'Mô tả món ăn đã được admin biên tập lại trước khi duyệt.',
      ref_price: 55000,
    },
  }, headers);
  assert.equal(editRes.status, 200);
  const edited = editRes.data.proposal || editRes.data;
  assert.equal(edited.payload.ref_price, 55000);
  assert.match(edited.payload.description, /admin biên tập lại/);
});

test('Admin M9: PATCH /api/v1/admin/reports/:id resolves a user place report cleanly', async () => {
  const store = createInitialStore();
  const userAuth = await login(store, '0900000092');
  const adminAuth = await loginAdmin(store);

  const placeId = store.places[0].id;
  const repRes = await handleApiRequest(store, 'POST', `/api/v1/places/${encodeURIComponent(placeId)}/reports`, q(), {
    reason: 'Đóng cửa',
    detail: 'Quán tạm nghỉ sửa chữa sáng nay',
  }, userAuth.headers);
  assert.equal(repRes.status, 200);
  const reportId = repRes.data.id || repRes.data.report?.id;
  assert.ok(reportId, 'Report id should be returned');

  const resolveRes = await handleApiRequest(store, 'PATCH', `/api/v1/admin/reports/${encodeURIComponent(reportId)}`, q(), {
    status: 'resolved',
    reason: 'Đã đối chiếu và cập nhật tình trạng quán',
  }, adminAuth.headers);
  assert.equal(resolveRes.status, 200);
  assert.equal(resolveRes.data.report?.status || resolveRes.data.status, 'resolved');
});

test('M6 Merchant Claims: approving a claim auto-upgrades a consumer-role user to merchant', async () => {
  const store = createInitialStore();
  const userAuth = await login(store, '0900000093');
  const adminAuth = await loginAdmin(store);

  // Explicitly ensure user has canonical 'consumer' role (as created by /auth/register)
  const userObj = userAuth.user;
  assert.ok(userObj);
  userObj.role = 'consumer';

  // Pick a claimable place that does not already have an owner
  const claimableRes = await handleApiRequest(store, 'GET', '/api/v1/merchant/claimable', q(), {}, userAuth.headers);
  const unowned = (claimableRes.data.items || []).find(p => !p.has_owner) || store.places[store.places.length - 1];
  const placeId = unowned.id;
  const claimRes = await handleApiRequest(store, 'POST', '/api/v1/merchant/claim', q(), {
    place_id: placeId,
    contact_name: 'Chủ Quán Test',
    place_phone: unowned.phone || '0901234567',
    license_no: 'GPKD-2026-01',
    note: 'Chủ quán xác nhận sở hữu',
  }, userAuth.headers);
  assert.equal(claimRes.status, 201);
  const claimId = claimRes.data.claim?.id || claimRes.data.id;
  assert.ok(claimId, 'Claim id should be returned');

  const approveRes = await handleApiRequest(store, 'POST', `/api/v1/admin/claims/${encodeURIComponent(claimId)}/approve`, q(), {
    reason: 'Giấy phép kinh doanh hợp lệ',
  }, adminAuth.headers);
  assert.equal(approveRes.status, 200);
  assert.equal(userObj.role, 'merchant', 'Consumer user must be auto-upgraded to merchant on claim approval');
});

test('M20 Community: PATCH /api/v1/community/recipes/:id persists ingredients and difficulty', async () => {
  const store = createInitialStore();
  const userAuth = await login(store, '0900000094');

  const created = await handleApiRequest(store, 'POST', '/api/v1/community/recipes', q(), {
    title: 'Canh bí đỏ đậu phộng',
    ingredients: ['Bí đỏ 300g', 'Đậu phộng 50g'],
    prep_time_minutes: 25,
    difficulty: 'Dễ',
  }, userAuth.headers);
  assert.equal(created.status, 201);
  const recId = created.data.id;

  const patched = await handleApiRequest(store, 'PATCH', `/api/v1/community/recipes/${encodeURIComponent(recId)}`, q(), {
    difficulty: 'Trung bình',
    ingredients: ['Bí đỏ 400g', 'Đậu phộng 80g', 'Ngò gai'],
  }, userAuth.headers);
  assert.equal(patched.status, 200);
  assert.equal(patched.data.difficulty, 'Trung bình');
  assert.deepEqual(patched.data.ingredients, ['Bí đỏ 400g', 'Đậu phộng 80g', 'Ngò gai']);
});

test('Auth: Guest to real password account registration preserves module_records (Fridge items)', async () => {
  const store = createInitialStore();
  const guestRes = await handleApiRequest(store, 'POST', '/api/v1/auth/guest', q(), {});
  assert.equal(guestRes.status, 200);
  const guestHeaders = { authorization: `Bearer ${guestRes.data.access_token}` };

  const addFridge = await handleApiRequest(store, 'POST', '/api/v1/fridge/inventory', q(), {
    name: 'Trứng gà ta',
    quantity: 6,
    unit: 'quả',
    compartment: 'chill',
  }, guestHeaders);
  assert.equal(addFridge.status, 201);

  const regRes = await handleApiRequest(store, 'POST', '/api/v1/auth/register', q(), {
    name: 'Khách Nâng Cấp',
    email: 'upgrade.guest@tasteofvn.vn',
    password: 'StrongPassword123!',
    account_type: 'user',
  }, guestHeaders);
  assert.equal(regRes.status, 201);
  const userHeaders = { authorization: `Bearer ${regRes.data.access_token}` };

  const invAfter = await handleApiRequest(store, 'GET', '/api/v1/fridge/inventory', q(), {}, userHeaders);
  assert.equal(invAfter.status, 200);
  assert.ok(invAfter.data.items.some(i => i.name === 'Trứng gà ta'), 'Guest fridge item must migrate to real account');
});

test('Admin RBAC & Ads Fraud: createAdminUser defaults role to consumer; /ads/fraud-logs never fabricates fake rows', async () => {
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);

  const created = await handleApiRequest(store, 'POST', '/api/v1/admin/users', q(), {
    name: 'Người dùng mặc định',
    email: 'default.consumer@tasteofvn.vn',
    reason: 'Tạo tài khoản mặc định kiểm thử',
  }, adminAuth.headers);
  assert.equal(created.status, 201);
  assert.equal(created.data.user.role, 'consumer');

  store.fraudLog = [];
  const fraudRes = await handleApiRequest(store, 'GET', '/api/v1/ads/fraud-logs', q(), {}, adminAuth.headers);
  assert.equal(fraudRes.status, 200);
  assert.equal(fraudRes.data.total_fraud_blocked, 0);
  assert.deepEqual(fraudRes.data.logs, []);
});

test('M7 Ads: drinks are never eligible for sponsored meal campaigns (Rule 4)', async () => {
  const store = createInitialStore();
  const merchantAuth = await login(store, '0900000002');
  const place = store.places.find(p => p.id === 'PLC-201') || store.places[0];
  store.dishes.push({
    id: 'DISH-DRINK-999',
    name: 'Trà Sữa Trân Châu Đường Đen',
    category: 'drink',
    ref_price: 35000,
    allergen_tags: ['dairy'],
    safety_status: 'verified',
  });
  place.menu = place.menu || [];
  place.menu.push({ dish_id: 'DISH-DRINK-999', name: 'Trà Sữa Trân Châu Đường Đen', price: 35000, available: true });

  const bldRes = await handleApiRequest(store, 'GET', '/api/v1/ads/campaigns/builder', q(), {}, merchantAuth.headers);
  assert.equal(bldRes.status, 200);
  const drinkEntry = (bldRes.data.dishes || []).find(d => d.dish_id === 'DISH-DRINK-999');
  assert.ok(drinkEntry, 'Drink menu item should appear in builder inspection list');
  assert.equal(drinkEntry.eligible, false, 'Drink must be marked ineligible for meal ads');
  assert.match(drinkEntry.reason || '', /Đồ uống/i);
});

test('M7 Ads: merchant-scoped GET /api/v1/ads/campaigns/fraud-logs works for merchant & admin', async () => {
  const store = createInitialStore();
  const merchantAuth = await login(store, '0900000002');
  const adminAuth = await loginAdmin(store);

  const cmpRes = await handleApiRequest(store, 'GET', '/api/v1/ads/campaigns', q(), {}, merchantAuth.headers);
  assert.equal(cmpRes.status, 200);
  const myCmp = cmpRes.data.items?.[0];
  assert.ok(myCmp, 'Merchant should have at least one campaign');

  store.fraudLog = [
    { id: 'FRD-MINE', campaign_id: myCmp.id, reason: 'Click lặp 60s', timestamp: new Date().toISOString() },
    { id: 'FRD-OTHER', campaign_id: 'CMP-UNRELATED-999', reason: 'Click lặp 60s', timestamp: new Date().toISOString() },
  ];

  const mRes = await handleApiRequest(store, 'GET', '/api/v1/ads/campaigns/fraud-logs', q(), {}, merchantAuth.headers);
  assert.equal(mRes.status, 200);
  assert.equal(mRes.data.logs.length, 1);
  assert.equal(mRes.data.logs[0].id, 'FRD-MINE');

  const aRes = await handleApiRequest(store, 'GET', '/api/v1/ads/campaigns/fraud-logs', q(), {}, adminAuth.headers);
  assert.equal(aRes.status, 200);
  assert.equal(aRes.data.logs.length, 2);
});

test('M6 Merchant OCR & Staff: OCR auto-infers allergens on unmatched items and PATCH /merchant/staff/:id updates title', async () => {
  const store = createInitialStore();
  const merchantAuth = await login(store, '0900000002');
  const meRes = await handleApiRequest(store, 'GET', '/api/v1/merchant/me', q(), {}, merchantAuth.headers);
  assert.equal(meRes.status, 200);
  const ownedPlaceId = meRes.data.places?.[0]?.id;
  assert.ok(ownedPlaceId, 'Merchant 0900000002 must own at least one place');

  const ocrRes = await handleApiRequest(store, 'POST', '/api/v1/merchant/menu/ocr', q(), {
    place_id: ownedPlaceId,
    raw_text: '1. Bún đậu mắm tôm đậu phộng rang 48k',
  }, merchantAuth.headers);
  assert.equal(ocrRes.status, 201);
  const row = ocrRes.data.items?.[0] || ocrRes.data.scan?.items?.[0];
  assert.ok(row, 'OCR should parse menu line');
  assert.ok(Array.isArray(row.allergen_tags), 'OCR row must include allergen_tags array');
  assert.ok(row.allergen_tags.includes('shrimp_paste') || row.allergen_tags.includes('peanut'), 'OCR should infer shrimp_paste/peanut allergen');

  const invite = await handleApiRequest(store, 'POST', '/api/v1/merchant/staff', q(), {
    place_id: ownedPlaceId,
    name: 'Trần Bếp Phó',
    phone: '0909888776',
    role: 'staff',
    title: 'Phụ bếp',
  }, merchantAuth.headers);
  assert.equal(invite.status, 201);
  const staffId = invite.data.id || invite.data.member?.id || invite.data.staff?.id;
  assert.ok(staffId, 'Staff id should be returned');

  const patchRes = await handleApiRequest(store, 'PATCH', `/api/v1/merchant/staff/${encodeURIComponent(staffId)}`, q(), {
    title: 'Bếp trưởng ca tối',
  }, merchantAuth.headers);
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.data.title || patchRes.data.staff?.title, 'Bếp trưởng ca tối');
});

test('M20 Community: POST & PATCH /api/v1/community/recipes persists steps and photo_url', async () => {
  const store = createInitialStore();
  const userAuth = await login(store, '0900000095');

  const created = await handleApiRequest(store, 'POST', '/api/v1/community/recipes', q(), {
    title: 'Canh chua cá lóc nấu nhanh',
    ingredients: ['Cá lóc 300g', 'Cà chua 2 quả', 'Me chua'],
    steps: ['Sơ chế cá với muối', 'Đun sôi nước me và thả cá vào nấu 10 phút'],
    prep_time_minutes: 20,
    difficulty: 'Dễ',
    photo_url: '/api/v1/media/MED-TEST-01',
  }, userAuth.headers);
  assert.equal(created.status, 201);
  assert.deepEqual(created.data.steps, ['Sơ chế cá với muối', 'Đun sôi nước me và thả cá vào nấu 10 phút']);
  assert.equal(created.data.photo_url, '/api/v1/media/MED-TEST-01');

  const detail = await handleApiRequest(store, 'GET', `/api/v1/community/recipes/${encodeURIComponent(created.data.id)}`, q(), {}, userAuth.headers);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.steps.length, 2);
  assert.equal(detail.data.photo_url, '/api/v1/media/MED-TEST-01');

  const patched = await handleApiRequest(store, 'PATCH', `/api/v1/community/recipes/${encodeURIComponent(created.data.id)}`, q(), {
    steps: ['Rửa cá thật sạch', 'Nấu nước dùng me', 'Nêm rau om ngò gai'],
  }, userAuth.headers);
  assert.equal(patched.status, 200);
  assert.equal(patched.data.steps.length, 3);
});

test('M12 Reviews: PATCH /api/v1/reviews/:id allows owner edit and forbids other users', async () => {
  const store = createInitialStore();
  const author = await login(store, '0900000096');
  const other = await login(store, '0900000097');
  const place = store.places[0];

  const posted = await handleApiRequest(store, 'POST', `/api/v1/places/${encodeURIComponent(place.id)}/reviews`, q(), {
    lat: place.lat,
    lng: place.lng,
    rating: 4,
    text: 'Nước dùng ổn áp, phục vụ nhanh.',
  }, author.headers);
  assert.equal(posted.status, 200);
  const revId = posted.data.id;

  const forbidden = await handleApiRequest(store, 'PATCH', `/api/v1/reviews/${encodeURIComponent(revId)}`, q(), {
    rating: 1,
    text: 'Sửa hộ người khác',
  }, other.headers);
  assert.equal(forbidden.status, 403);

  const edited = await handleApiRequest(store, 'PATCH', `/api/v1/reviews/${encodeURIComponent(revId)}`, q(), {
    rating: 5,
    text: 'Quay lại lần 2 thấy nước dùng còn đậm đà hơn nữa!',
  }, author.headers);
  assert.equal(edited.status, 200);
  assert.equal(edited.data.rating, 5);
  assert.match(edited.data.text, /đậm đà/);
});

test('M12 Consumer Place Contribution: POST /community/place-suggestions enters Admin pending_review queue only (Rule 5)', async () => {
  const store = createInitialStore();
  const userAuth = await login(store, '0900000098');
  const adminAuth = await loginAdmin(store);
  const publicBefore = store.places.length;

  const created = await handleApiRequest(store, 'POST', '/api/v1/community/place-suggestions', q(), {
    name: 'Quán Bánh Canh Cô Ba Biên Hòa',
    address: '45 Đồng Khởi, P. Tân Hiệp, Biên Hòa',
    signature_dishes: 'Bánh canh chả cá, bánh canh giò heo',
    price_range: '35k-45k',
    hours: '06:00-14:00',
  }, userAuth.headers);
  assert.equal(created.status, 201);
  assert.equal(created.data.status, 'pending_review');
  assert.equal(store.places.length, publicBefore, 'Unverified suggestion must NOT appear in public places before Admin approval');

  const mine = await handleApiRequest(store, 'GET', '/api/v1/community/place-suggestions/mine', q(), {}, userAuth.headers);
  assert.equal(mine.status, 200);
  assert.ok(mine.data.items.some(x => x.id === created.data.id && x.status === 'pending_review'));

  const queue = await handleApiRequest(store, 'GET', '/api/v1/admin/ai-proposals', q(), {}, adminAuth.headers);
  assert.equal(queue.status, 200);
  assert.ok((queue.data.items || []).some(p => p.id === created.data.id && p.source === 'community_user'));
});

test('Pass 6: SEED_DEMO_MODULES="0" and "false" both disable demo module seeding', () => {
  const prev = process.env.SEED_DEMO_MODULES;
  try {
    process.env.SEED_DEMO_MODULES = '0';
    assert.equal(demoModulesDisabled(), true);
    process.env.SEED_DEMO_MODULES = 'false';
    assert.equal(demoModulesDisabled(), true);
    process.env.SEED_DEMO_MODULES = 'off';
    assert.equal(demoModulesDisabled(), true);
    process.env.SEED_DEMO_MODULES = 'true';
    assert.equal(demoModulesDisabled(), false);
    delete process.env.SEED_DEMO_MODULES;
    assert.equal(demoModulesDisabled(), false);
  } finally {
    if (prev === undefined) delete process.env.SEED_DEMO_MODULES;
    else process.env.SEED_DEMO_MODULES = prev;
  }
});

test('Pass 6: Core seed has zero QA-10 test strings, complete DISH-107 recipe, and realistic single-dish menu pricing', () => {
  const store = createInitialStore();
  for (const d of store.dishes) {
    assert.ok(!/QA-\d+/i.test(d.description || ''), `Dish ${d.id} description must not leak QA test text`);
  }
  const goiCuon = store.dishes.find(d => d.id === 'DISH-107');
  assert.ok(goiCuon && goiCuon.ingredients.length >= 4 && goiCuon.steps.length >= 2, 'DISH-107 must have real ingredients & steps');
  const place402 = store.places.find(p => p.id === 'PLACE-402');
  const canhChuaRow = place402?.menu?.find(m => m.dish_id === 'DISH-105');
  assert.ok(canhChuaRow && canhChuaRow.price < 100000, 'Single-dish Canh Chua menu price must not be a 4-person combo price');
});

test('Pass 6: Admin importStarterCatalog preserves market_cost_base, base_servings, and non-demo curated status', async () => {
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);
  const res = await handleApiRequest(store, 'POST', '/api/v1/admin/catalog/import-starter', q(), { limit: 6 }, adminAuth.headers);
  assert.equal(res.status, 200);
  assert.ok(res.data.imported >= 4, 'Should import starter Vietnamese dishes');
  const importedIds = new Set((res.data.items || []).map(x => x.id));
  const importedDishes = store.dishes.filter(d => importedIds.has(d.id));
  assert.ok(importedDishes.length >= 4);
  for (const d of importedDishes) {
    assert.equal(d.is_demo, false, `${d.name} must be real non-demo curated dish`);
    assert.ok(Number(d.market_cost_base) > 0, `${d.name} must preserve market_cost_base for M11 Weekly Meal Plan`);
    assert.ok(Number(d.base_servings) >= 1, `${d.name} must preserve base_servings`);
  }
});

test('Pass 7 P0 Fix: Community place suggestion writes canonical payload & Admin can approve it into real places', async () => {
  const store = createInitialStore();
  const userAuth = await login(store, '0900000099');
  const adminAuth = await loginAdmin(store);

  const created = await handleApiRequest(store, 'POST', '/api/v1/community/place-suggestions', q(), {
    name: 'Quán Hủ Tiếu Chú Bảy Biên Hòa',
    address: '108 Phạm Văn Thuận, P. Tân Mai, Biên Hòa',
    phone: '0909333444',
    signature_dishes: 'Hủ tiếu xương heo',
    price_range: '40k-50k',
  }, userAuth.headers);
  assert.equal(created.status, 201);

  const queue = await handleApiRequest(store, 'GET', '/api/v1/admin/ai-proposals', q('status=pending_review'), {}, adminAuth.headers);
  const prop = (queue.data.items || []).find(x => x.id === created.data.id);
  assert.ok(prop && prop.payload?.name === 'Quán Hủ Tiếu Chú Bảy Biên Hòa', 'Community suggestion must populate canonical payload.name');

  const approved = await handleApiRequest(store, 'POST', `/api/v1/admin/ai-proposals/${encodeURIComponent(prop.id)}/approve`, q(), {
    publish_now: true,
    reason: 'Đã xác minh địa chỉ thực địa Biên Hòa',
  }, adminAuth.headers);
  assert.equal(approved.status, 200);
  assert.ok(store.places.some(p => p.name === 'Quán Hủ Tiếu Chú Bảy Biên Hòa' && p.is_verified), 'Approved community place must be created & verified');
});

test('Pass 7 Extended Admin CMS: M20 Recipes, M12 Reviews, M13 Vouchers/Bookings, M14 Stories, M15 Trails, M8 Broadcast & Allergen Audit', async () => {
  const store = createInitialStore();
  const userAuth = await login(store, '0900000094');
  const adminAuth = await loginAdmin(store);

  // 1. Standalone catalogue allergen audit
  const auditRes = await handleApiRequest(store, 'GET', '/api/v1/admin/allergen-audit', q(), {}, adminAuth.headers);
  assert.equal(auditRes.status, 200);
  assert.equal(auditRes.data.missing_count, 0);

  // 2. M20 Community recipe moderation
  const rec = await handleApiRequest(store, 'POST', '/api/v1/community/recipes', q(), {
    title: 'Mì trộn muối ớt thử kiểm duyệt',
    ingredients: ['Mì trứng 1 gói', 'Tôm khô 20g'],
    prep_time_minutes: 10,
  }, userAuth.headers);
  assert.equal(rec.status, 201);
  const listRec = await handleApiRequest(store, 'GET', '/api/v1/admin/community/recipes', q('q=muoi ot'), {}, adminAuth.headers);
  assert.equal(listRec.status, 200);
  assert.ok(listRec.data.recipes.some(r => r.id === rec.data.id));
  const delRec = await handleApiRequest(store, 'DELETE', `/api/v1/admin/community/recipes/${encodeURIComponent(rec.data.id)}`, q(), { reason: 'Kiểm duyệt xóa bài thử nghiệm' }, adminAuth.headers);
  assert.equal(delRec.status, 200);

  // 3. M12 GPS Review moderation
  const place = store.places[0];
  const rev = await handleApiRequest(store, 'POST', `/api/v1/places/${encodeURIComponent(place.id)}/reviews`, q(), {
    lat: place.lat, lng: place.lng, rating: 3, text: 'Đánh giá spam cần kiểm duyệt xóa',
  }, userAuth.headers);
  assert.equal(rev.status, 200);
  const delRev = await handleApiRequest(store, 'DELETE', `/api/v1/admin/reviews/${encodeURIComponent(rev.data.id)}`, q(), { reason: 'Gỡ đánh giá spam' }, adminAuth.headers);
  assert.equal(delRev.status, 200);

  // 4. M13 Vouchers CRUD + Bookings list
  const vCreate = await handleApiRequest(store, 'POST', '/api/v1/admin/vouchers', q(), {
    code: 'TESTBH25', title: 'Giảm 25k đặc biệt Biên Hòa', discount_type: 'amount', discount_vnd: 25000, min_bill_vnd: 100000,
  }, adminAuth.headers);
  assert.equal(vCreate.status, 201);
  const vPatch = await handleApiRequest(store, 'PATCH', `/api/v1/admin/vouchers/${encodeURIComponent(vCreate.data.id)}`, q(), { active: false }, adminAuth.headers);
  assert.equal(vPatch.status, 200);
  assert.equal(vPatch.data.active, false);
  const bkList = await handleApiRequest(store, 'GET', '/api/v1/admin/bookings', q(), {}, adminAuth.headers);
  assert.equal(bkList.status, 200);

  // 5. M14 Story & M15 Trail CRUD
  const stCreate = await handleApiRequest(store, 'POST', '/api/v1/admin/stories', q(), {
    title: 'Gỏi Cá Tân Mai Biên Hòa', region: 'Miền Nam', summary: 'Đặc sản ven sông Đồng Nai trứ danh nhiều thế hệ.', body: 'Đoạn 1\nĐoạn 2',
  }, adminAuth.headers);
  assert.equal(stCreate.status, 201);
  const trCreate = await handleApiRequest(store, 'POST', '/api/v1/admin/trails', q(), {
    title: 'Food Tour Sáng Biên Hòa', city: 'Biên Hòa',
    stops: [{ slot: 'sang', time: '07:30', place_id: place.id, dish_id: 'DISH-101', note: 'Phở sáng' }],
  }, adminAuth.headers);
  assert.equal(trCreate.status, 201);

  // 6. M8 System Notification Broadcast
  const bc = await handleApiRequest(store, 'POST', '/api/v1/admin/notifications/broadcast', q(), {
    title: 'Chào đón thực đơn bữa sáng', body: 'Tính năng thực đơn 3 bữa kèm bữa sáng đã mở cho mọi người dùng!', target_role: 'all',
  }, adminAuth.headers);
  assert.equal(bc.status, 201);
  assert.ok(bc.data.sent >= 1);
});

test('Pass 8 Admin M13: Booking Configs CRUD per place & Admin Cancel Booking releases slot', async () => {
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);
  const userAuth = await login(store, '0900000088');
  const place = store.places[0];

  // Enable booking config with 1 table per slot
  const putCfg = await handleApiRequest(store, 'PUT', `/api/v1/admin/bookings/configs/${encodeURIComponent(place.id)}`, q(), {
    tables_per_slot: 1,
    max_party: 8,
    lead_minutes: 0,
    reason: 'Bật đặt bàn 1 bàn/khung giờ để kiểm thử',
  }, adminAuth.headers);
  assert.equal(putCfg.status, 200);
  assert.equal(putCfg.data.tables_per_slot, 1);

  const cfgList = await handleApiRequest(store, 'GET', '/api/v1/admin/bookings/configs', q(), {}, adminAuth.headers);
  assert.equal(cfgList.status, 200);
  assert.ok(cfgList.data.items.some(c => c.place_id === place.id && c.enabled === true && c.tables_per_slot === 1));

  // User books the only slot tomorrow at 19:00
  const tomorrow = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);
  const bk1 = await handleApiRequest(store, 'POST', '/api/v1/bookings', q(), {
    place_id: place.id, date: tomorrow, time: '19:00', party_size: 2,
  }, userAuth.headers);
  assert.equal(bk1.status, 200);
  const bookingId = bk1.data.booking?.id || bk1.data.id;
  assert.ok(bookingId, 'Booking ID should exist');

  // Admin cancels booking -> must mark cancelled & release slot
  const cancelRes = await handleApiRequest(store, 'POST', `/api/v1/admin/bookings/${encodeURIComponent(bookingId)}/cancel`, q(), {
    reason: 'Quán bảo trì đột xuất',
  }, adminAuth.headers);
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.status, 'cancelled');

  // Re-booking the same slot must now succeed because slot was released
  const bk2 = await handleApiRequest(store, 'POST', '/api/v1/bookings', q(), {
    place_id: place.id, date: tomorrow, time: '19:00', party_size: 2,
  }, userAuth.headers);
  assert.equal(bk2.status, 200);

  // Disable booking config
  const delCfg = await handleApiRequest(store, 'DELETE', `/api/v1/admin/bookings/configs/${encodeURIComponent(place.id)}`, q(), {
    reason: 'Tạm tắt đặt bàn',
  }, adminAuth.headers);
  assert.equal(delCfg.status, 200);
});

test('Pass 8 Admin M6/M7/Backup: Merchant Memberships oversight, Ads Payments/Fraud & Full 13-entity Backup', async () => {
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);
  const merchantAuth = await login(store, '0900000002');
  const meRes = await handleApiRequest(store, 'GET', '/api/v1/merchant/me', q(), {}, merchantAuth.headers);
  const ownedPlaceId = meRes.data.places?.[0]?.id;

  // Invite a staff member then inspect & revoke via Admin M6 oversight
  const inv = await handleApiRequest(store, 'POST', '/api/v1/merchant/staff', q(), {
    place_id: ownedPlaceId, name: 'Nhân sự Kiểm Thử', phone: '0909777665', role: 'staff', title: 'Thu ngân',
  }, merchantAuth.headers);
  assert.equal(inv.status, 201);
  const memId = inv.data.id || inv.data.member?.id || inv.data.staff?.id;

  const memList = await handleApiRequest(store, 'GET', '/api/v1/admin/merchants/memberships', q(), {}, adminAuth.headers);
  assert.equal(memList.status, 200);
  assert.ok(memList.data.items.some(m => m.id === memId));

  const memDel = await handleApiRequest(store, 'DELETE', `/api/v1/admin/merchants/memberships/${encodeURIComponent(memId)}`, q(), {
    reason: 'Thu hồi quyền nhân sự thử nghiệm',
  }, adminAuth.headers);
  assert.equal(memDel.status, 200);

  // M7 Ads payments & fraud-logs endpoints
  const payRes = await handleApiRequest(store, 'GET', '/api/v1/admin/ads/payments', q(), {}, adminAuth.headers);
  assert.equal(payRes.status, 200);
  assert.ok(Array.isArray(payRes.data.items));
  const frRes = await handleApiRequest(store, 'GET', '/api/v1/admin/ads/fraud-logs', q(), {}, adminAuth.headers);
  assert.equal(frRes.status, 200);
  assert.ok(Array.isArray(frRes.data.items));

  // Expanded System Backup includes all module collections
  const bk = await handleApiRequest(store, 'GET', '/api/v1/admin/system/backup', q(), {}, adminAuth.headers);
  assert.equal(bk.status, 200);
  for (const key of ['dishes', 'places', 'collections', 'stories', 'trails', 'vouchers', 'reviews', 'bookings', 'booking_configs', 'merchant_memberships']) {
    assert.ok(Array.isArray(bk.data.data[key]), `Backup must include array "${key}"`);
  }
});

test('Pass 8 Admin Recipe Editor: PUT /api/v1/admin/recipes/:id updates ingredients, steps, meal_slots & macros', async () => {
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);
  const dish = store.dishes[0];

  const getRec = await handleApiRequest(store, 'GET', `/api/v1/admin/recipes/${encodeURIComponent(dish.id)}`, q(), {}, adminAuth.headers);
  assert.equal(getRec.status, 200);

  const putRec = await handleApiRequest(store, 'PUT', `/api/v1/admin/recipes/${encodeURIComponent(dish.id)}`, q(), {
    version: getRec.data.cms?.version,
    base_servings: 2,
    market_cost_base: 62000,
    meal_slots: ['breakfast', 'lunch'],
    macros: { carbs: 55, protein: 34, fat: 15 },
    ingredients: [
      { name: 'Bánh phở tươi', amount: 360, unit: 'g' },
      { name: 'Thịt bò thăn', amount: 260, unit: 'g' },
    ],
    steps: [
      { title: 'Nấu nước dùng', text: 'Ninh xương bò thơm thảo quả', duration_min: 10 },
      { title: 'Trụng bánh và chan', text: 'Chần bánh phở và chan nước dùng nóng', duration_min: 4 },
    ],
    reason: 'Cập nhật định lượng chuẩn 2 người từ Admin Recipe Editor',
  }, adminAuth.headers);
  assert.equal(putRec.status, 200);
  assert.equal(putRec.data.market_cost_base, 62000);
  assert.deepEqual(putRec.data.meal_slots, ['breakfast', 'lunch']);
  assert.equal(putRec.data.macros.protein, 34);
  assert.equal(putRec.data.ingredients.length, 2);
  assert.equal(putRec.data.steps.length, 2);
});

test('Pass 9 P0 Safety: semanticSearch enforces Lá Guard on empty q & excludes drinks (Rule 4); adModeration fails drinks', async () => {
  const { searchDishesSemantically } = await import('../src/services/semanticSearch.js');
  const { moderationChecks } = await import('../src/services/adModeration.js');

  const sampleDishes = [
    { id: 'D1', name: 'Phở Bò', category: 'food', region: 'bac', prep_minutes: 20, allergen_tags: [], spice_level: 1 },
    { id: 'D2', name: 'Bún Tôm', category: 'food', region: 'nam', prep_minutes: 15, allergen_tags: ['shrimp'], spice_level: 1 },
    { id: 'D3', name: 'Trà Sữa Trân Châu', category: 'drink', region: 'nam', prep_minutes: 5, allergen_tags: ['dairy'], spice_level: 0 },
  ];
  const profile = { hard_allergies: ['shrimp'] };

  // Empty query must STILL apply Lá Guard AND exclude drinks
  const emptyRes = searchDishesSemantically('', sampleDishes, profile);
  assert.deepEqual(emptyRes.results.map(d => d.id), ['D1']);

  // Non-empty query must also exclude drinks & unsafe dishes
  const qRes = searchDishesSemantically('nhanh gọn cơm nhà', sampleDishes, profile);
  assert.ok(!qRes.results.some(d => d.id === 'D2' || d.id === 'D3'));

  // Ad moderation must reject drink dishes
  const mod = moderationChecks(
    { badge_label: 'Tài trợ', dish_id: 'D3' },
    sampleDishes[2],
    { menu: [{ dish_id: 'D3', price: 35000 }] }
  );
  assert.equal(mod.ready, false);
  const drinkChk = mod.checks.find(c => c.key === 'allergens_declared');
  assert.equal(drinkChk?.ok, false);
  assert.match(drinkChk?.label || '', /Đồ uống/i);
});

test('Pass 9 P0 Data & Uploads: eatingHistory includes calories & bodyLimitFor permits image upload routes', async () => {
  const { buildEatingHistory } = await import('../src/services/eatingHistory.js');
  const { bodyLimitFor, IMAGE_BODY_LIMIT_BYTES } = await import('../server.js');

  const events = buildEatingHistory({
    history: [{ id: 'h1', action: 'eaten', dish_id: 'DISH-999', dish_name: 'Cơm Gà Xối Mỡ', created_at: new Date().toISOString() }],
    dishes: [{ id: 'DISH-999', name: 'Cơm Gà Xối Mỡ', calories: 640, region: 'nam' }],
  });
  assert.equal(events[0].calories, 640);
  assert.equal(bodyLimitFor('/api/v1/me/avatar'), IMAGE_BODY_LIMIT_BYTES);
  assert.equal(bodyLimitFor('/api/v1/community/recipes'), IMAGE_BODY_LIMIT_BYTES);
  assert.equal(bodyLimitFor('/api/v1/merchant/places/PLC-201/photos'), IMAGE_BODY_LIMIT_BYTES);
});

test('Pass 9 Admin M6 Photo Moderation: merchant uploads pending photo -> admin lists & approves onto place cover', async () => {
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);
  const merchantAuth = await login(store, '0900000002');
  const meRes = await handleApiRequest(store, 'GET', '/api/v1/merchant/me', q(), {}, merchantAuth.headers);
  const placeId = meRes.data.places?.[0]?.id;
  assert.ok(placeId);

  // Tiny valid 1x1 PNG data URL
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const up = await handleApiRequest(store, 'POST', `/api/v1/merchant/places/${encodeURIComponent(placeId)}/photos`, q(), {
    data_url: tinyPng,
    caption: 'Mặt tiền quán mới',
    rights_confirmed: true,
  }, merchantAuth.headers);
  assert.equal(up.status, 201);
  const photoId = up.data.id;

  const listPh = await handleApiRequest(store, 'GET', '/api/v1/admin/merchant-photos', q('status=pending_review'), {}, adminAuth.headers);
  assert.equal(listPh.status, 200);
  assert.ok(listPh.data.items.some(p => p.id === photoId));

  const appr = await handleApiRequest(store, 'POST', `/api/v1/admin/merchant-photos/${encodeURIComponent(photoId)}/approve`, q(), {
    set_cover: true,
    reason: 'Ảnh rõ nét hợp lệ',
  }, adminAuth.headers);
  assert.equal(appr.status, 200);
  assert.equal(appr.data.status, 'approved');
});

test('Dish Ratings Summary: GET/POST/DELETE /api/v1/dishes/:id/ratings aggregates real avg, breakdown, top_tags & comments', async () => {
  const store = createInitialStore();
  const userA = await login(store, '0900000011');
  const userB = await login(store, '0900000012');
  const dishId = store.dishes[0].id;

  // Public GET starts with 0 fabricated ratings
  const emptyRes = await handleApiRequest(store, 'GET', `/api/v1/dishes/${encodeURIComponent(dishId)}/ratings`, q(), {}, {});
  assert.equal(emptyRes.status, 200);
  assert.equal(emptyRes.data.total_ratings, 0);
  assert.equal(emptyRes.data.avg_rating, null);

  // User A submits 5-star rating with tags & comment
  const postA = await handleApiRequest(store, 'POST', `/api/v1/dishes/${encodeURIComponent(dishId)}/ratings`, q(), {
    rating: 5,
    tags: ['Chuẩn vị', 'Dễ nấu'],
    comment: 'Nước dùng rất thanh và dễ làm tại nhà!',
  }, userA.headers);
  assert.equal(postA.status, 200);
  assert.equal(postA.data.total_ratings, 1);
  assert.equal(postA.data.avg_rating, 5);
  assert.equal(postA.data.breakdown['5'], 1);

  // User B submits 4-star rating with overlapping tag
  const postB = await handleApiRequest(store, 'POST', `/api/v1/dishes/${encodeURIComponent(dishId)}/ratings`, q(), {
    rating: 4,
    tags: ['Chuẩn vị', 'Vừa túi tiền'],
    comment: 'Ổn áp, nên giảm chút đường.',
  }, userB.headers);
  assert.equal(postB.status, 200);
  assert.equal(postB.data.total_ratings, 2);
  assert.equal(postB.data.avg_rating, 4.5);
  assert.equal(postB.data.breakdown['5'], 1);
  assert.equal(postB.data.breakdown['4'], 1);
  assert.equal(postB.data.top_tags[0].tag, 'Chuẩn vị');
  assert.equal(postB.data.top_tags[0].count, 2);

  // User A updates their own rating (upsert — no duplicate!)
  const updateA = await handleApiRequest(store, 'POST', `/api/v1/dishes/${encodeURIComponent(dishId)}/ratings`, q(), {
    rating: 3,
    tags: ['Cần chỉnh định lượng'],
    comment: 'Cập nhật lại khẩu vị',
  }, userA.headers);
  assert.equal(updateA.status, 200);
  assert.equal(updateA.data.total_ratings, 2);
  assert.equal(updateA.data.avg_rating, 3.5);

  // User A deletes their own rating
  const delA = await handleApiRequest(store, 'DELETE', `/api/v1/dishes/${encodeURIComponent(dishId)}/ratings/mine`, q(), {}, userA.headers);
  assert.equal(delA.status, 200);
  assert.equal(delA.data.total_ratings, 1);
  assert.equal(delA.data.avg_rating, 4);
});

test('Pass 11 Merchant Panel: self-serve booking-config, POS check-in/complete/no-show, self-serve O2O voucher & counter-redeem', async () => {
  const store = createInitialStore();
  const merchantAuth = await login(store, '0900000002');
  const guestAuth = await login(store, '0900000031');
  const adminAuth = await loginAdmin(store);

  const meRes = await handleApiRequest(store, 'GET', '/api/v1/merchant/me', q(), {}, merchantAuth.headers);
  const placeId = meRes.data.places?.[0]?.id;
  assert.ok(placeId);

  // 1. Self-serve booking config
  const putCfg = await handleApiRequest(store, 'PUT', '/api/v1/merchant/booking-config', q(), {
    place_id: placeId,
    enabled: true,
    tables_per_slot: 6,
    max_party: 12,
    lead_minutes: 15,
  }, merchantAuth.headers);
  assert.equal(putCfg.status, 200);
  assert.equal(putCfg.data.tables_per_slot, 6);
  assert.equal(putCfg.data.max_party, 12);

  // 2. Customer creates 2 bookings -> Merchant confirms & checks in & completes #1, marks #2 no_show
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const bk1 = await handleApiRequest(store, 'POST', '/api/v1/bookings', q(), {
    place_id: placeId,
    date: tomorrow,
    time: '12:00',
    party_size: 4,
    note: 'Bàn gần cửa sổ',
  }, guestAuth.headers);
  assert.equal(bk1.status, 200);
  const bk2 = await handleApiRequest(store, 'POST', '/api/v1/bookings', q(), {
    place_id: placeId,
    date: tomorrow,
    time: '18:30',
    party_size: 2,
  }, guestAuth.headers);
  assert.equal(bk2.status, 200);

  const cf1 = await handleApiRequest(store, 'POST', `/api/v1/merchant/bookings/${encodeURIComponent(bk1.data.id)}/confirm`, q(), {}, merchantAuth.headers);
  assert.equal(cf1.status, 200);
  assert.equal(cf1.data.place_status, 'confirmed');

  const ci1 = await handleApiRequest(store, 'POST', `/api/v1/merchant/bookings/${encodeURIComponent(bk1.data.id)}/check_in`, q(), {}, merchantAuth.headers);
  assert.equal(ci1.status, 200);
  assert.equal(ci1.data.status, 'checked_in');

  const done1 = await handleApiRequest(store, 'POST', `/api/v1/merchant/bookings/${encodeURIComponent(bk1.data.id)}/complete`, q(), {}, merchantAuth.headers);
  assert.equal(done1.status, 200);
  assert.equal(done1.data.status, 'completed');

  const ns2 = await handleApiRequest(store, 'POST', `/api/v1/merchant/bookings/${encodeURIComponent(bk2.data.id)}/no_show`, q(), {}, merchantAuth.headers);
  assert.equal(ns2.status, 200);
  assert.equal(ns2.data.status, 'no_show');

  // Admin bookings filter matches exact statuses & includes customer info
  const admCompleted = await handleApiRequest(store, 'GET', '/api/v1/admin/bookings', q('status=completed'), {}, adminAuth.headers);
  assert.equal(admCompleted.status, 200);
  assert.ok(admCompleted.data.bookings.some(b => b.id === bk1.data.id && b.customer_name));

  // 3. Merchant creates self-serve O2O voucher, customer saves it, counter staff verifies & redeems atomically
  const vRes = await handleApiRequest(store, 'POST', '/api/v1/merchant/vouchers', q(), {
    place_id: placeId,
    code: 'QUAN20K',
    title: 'Giảm 20k bàn trưa tại quán',
    discount_type: 'amount',
    discount_vnd: 20000,
    min_bill_vnd: 80000,
    days_valid: 14,
  }, merchantAuth.headers);
  assert.equal(vRes.status, 201);
  const voucherId = vRes.data.id;

  const saveW = await handleApiRequest(store, 'POST', `/api/v1/vouchers/${encodeURIComponent(voucherId)}/save`, q(), {}, guestAuth.headers);
  assert.equal(saveW.status, 201);
  const qrPayload = saveW.data.qr_payload;
  assert.ok(qrPayload);

  // Unowned/wrong place must be rejected by counter-redeem (403 ownership guard or 400 wrong place)
  const wrongPlace = await handleApiRequest(store, 'POST', '/api/v1/vouchers/counter-redeem', q(), {
    qr_payload: qrPayload,
    place_id: 'PLC-WRONG-999',
    bill_vnd: 120000,
  }, merchantAuth.headers);
  assert.equal(wrongPlace.status, 403);

  // Valid place + valid bill succeeds and marks wallet used
  const redeemOk = await handleApiRequest(store, 'POST', '/api/v1/vouchers/counter-redeem', q(), {
    qr_payload: qrPayload,
    place_id: placeId,
    bill_vnd: 120000,
  }, merchantAuth.headers);
  assert.equal(redeemOk.status, 200);
  assert.equal(redeemOk.data.redeemed, true);
  assert.equal(redeemOk.data.discount_vnd, 20000);
  assert.equal(redeemOk.data.payable_vnd, 100000);

  // Admin vouchers list reflects real saved_count=1 & redeemed_count=1
  const admV = await handleApiRequest(store, 'GET', '/api/v1/admin/vouchers', q(), {}, adminAuth.headers);
  const foundV = admV.data.vouchers.find(x => x.id === voucherId);
  assert.equal(foundV?.saved_count, 1);
  assert.equal(foundV?.redeemed_count, 1);
  assert.equal(foundV?.total_discount_vnd, 20000);
});

test('Pass 11 Admin & Merchant Bridge: profile change queue, befood link, photo cover upload, dish-ratings mod, memberships, pause, fraud & payments', async () => {
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);
  const merchantAuth = await login(store, '0900000002');
  const dinerAuth = await login(store, '0900000032');

  const meRes = await handleApiRequest(store, 'GET', '/api/v1/merchant/me', q(), {}, merchantAuth.headers);
  const placeId = meRes.data.places?.[0]?.id;
  assert.ok(placeId);

  // 1. Merchant updates phone, befood link & requests pending name/address change -> Admin approves
  const mUp = await handleApiRequest(store, 'PUT', `/api/v1/merchant/places/${encodeURIComponent(placeId)}`, q(), {
    phone: '0909555666',
    links: { befood: 'https://be.com.vn/food/quan-test' },
    name: 'Quán Đặc Sản Biên Hòa Mới',
    address: '123 Võ Thị Sáu, Biên Hòa',
  }, merchantAuth.headers);
  assert.equal(mUp.status, 200);
  assert.equal(mUp.data.links.befood, 'https://be.com.vn/food/quan-test');
  assert.equal(mUp.data.phone, '0909555666');

  const pcList = await handleApiRequest(store, 'GET', '/api/v1/admin/merchant-profile-changes', q(), {}, adminAuth.headers);
  assert.equal(pcList.status, 200);
  assert.ok(pcList.data.items.some(x => x.place_id === placeId && x.pending?.name === 'Quán Đặc Sản Biên Hòa Mới'));

  const pcAppr = await handleApiRequest(store, 'POST', `/api/v1/admin/merchant-profile-changes/${encodeURIComponent(placeId)}/approve`, q(), {
    reason: 'Đã đối chiếu GPKD mới',
  }, adminAuth.headers);
  assert.equal(pcAppr.status, 200);
  assert.equal(pcAppr.data.applied, true);
  assert.equal(store.places.find(p => p.id === placeId)?.name, 'Quán Đặc Sản Biên Hòa Mới');

  // 2. Regression: Admin approving merchant photo MUST persist media_url & update place.img_key
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const upPh = await handleApiRequest(store, 'POST', `/api/v1/merchant/places/${encodeURIComponent(placeId)}/photos`, q(), {
    data_url: tinyPng,
    caption: 'Ảnh bìa mới',
    rights_confirmed: true,
  }, merchantAuth.headers);
  const apprPh = await handleApiRequest(store, 'POST', `/api/v1/admin/merchant-photos/${encodeURIComponent(upPh.data.id)}/approve`, q(), {
    set_cover: true,
    reason: 'Ảnh chuẩn',
  }, adminAuth.headers);
  assert.equal(apprPh.status, 200);
  assert.match(apprPh.data.media_url || '', /^\/api\/v1\/media\//);
  assert.equal(store.places.find(p => p.id === placeId)?.img_key, apprPh.data.media_url);

  // 3. Admin dish ratings moderation (list + delete)
  const dishId = store.dishes[0].id;
  await handleApiRequest(store, 'POST', `/api/v1/dishes/${encodeURIComponent(dishId)}/ratings`, q(), {
    rating: 2,
    comment: 'Spam quảng cáo không liên quan',
  }, dinerAuth.headers);
  const drList = await handleApiRequest(store, 'GET', '/api/v1/admin/dish-ratings', q('rating=2'), {}, adminAuth.headers);
  assert.equal(drList.status, 200);
  assert.ok(drList.data.ratings.length >= 1);
  const drDel = await handleApiRequest(store, 'DELETE', `/api/v1/admin/dish-ratings/${encodeURIComponent(drList.data.ratings[0].id)}`, q(), {
    reason: 'Xóa spam',
  }, adminAuth.headers);
  assert.equal(drDel.status, 200);

  // 4. Admin grant merchant membership + pause place + ads fraud logs + system health
  const grantMem = await handleApiRequest(store, 'POST', '/api/v1/admin/merchants/memberships', q(), {
    place_id: placeId,
    phone: '0911222333',
    name: 'Nhân viên Quầy 1',
    role: 'staff',
  }, adminAuth.headers);
  assert.equal(grantMem.status, 201);

  const pauseRes = await handleApiRequest(store, 'POST', `/api/v1/admin/places/${encodeURIComponent(placeId)}/pause`, q(), {
    reason: 'Tạm dừng kiểm tra ATTP',
  }, adminAuth.headers);
  assert.equal(pauseRes.status, 200);
  assert.equal(store.places.find(p => p.id === placeId)?.is_open_override, false);

  (store.fraudLog ||= []).push({ id: 'FRD-TEST-1', campaign_id: 'AD-1', reason: 'duplicate_ip_30s', ip: '127.0.0.1', timestamp: new Date().toISOString() });
  const frRes = await handleApiRequest(store, 'GET', '/api/v1/admin/ads/fraud-logs', q(), {}, adminAuth.headers);
  assert.equal(frRes.status, 200);
  assert.ok(frRes.data.items.some(x => x.id === 'FRD-TEST-1'));

  const healthRes = await handleApiRequest(store, 'GET', '/api/v1/admin/system/health', q(), {}, adminAuth.headers);
  assert.equal(healthRes.status, 200);
  assert.equal(typeof healthRes.data.security.payments_sandbox, 'boolean');
  assert.equal(typeof healthRes.data.runtime.memory_rss_mb, 'number');
});

test('Pass 12 Enterprise Admin Panel: Action Inbox, Global Search, 7d Trends, Bulk Ops, Clone, Restore, User 360, Măm Ops, Reference CMS & Settings', async () => {
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);
  const dinerAuth = await login(store, '0900000044');

  // 1. Action Inbox + Global Search + 7d timeseries
  const inbox = await handleApiRequest(store, 'GET', '/api/v1/admin/action-inbox', q(), {}, adminAuth.headers);
  assert.equal(inbox.status, 200);
  assert.equal(typeof inbox.data.total_pending, 'number');
  assert.ok(inbox.data.counts);

  const searchRes = await handleApiRequest(store, 'GET', '/api/v1/admin/search', q('q=Phở'), {}, adminAuth.headers);
  assert.equal(searchRes.status, 200);
  assert.ok(searchRes.data.results.some(r => r.type === 'dish'));

  const statsRes = await handleApiRequest(store, 'GET', '/api/v1/admin/stats', q(), {}, adminAuth.headers);
  assert.equal(statsRes.status, 200);
  assert.equal(statsRes.data.timeseries_7d.length, 7);

  // 2. Bulk Dishes + Clone Dish + Bulk Places + Restore Place
  const d0 = store.dishes[0];
  const bulkHide = await handleApiRequest(store, 'POST', '/api/v1/admin/dishes/bulk', q(), {
    action: 'hide',
    ids: [d0.id],
    reason: 'Ẩn hàng loạt kiểm tra định lượng',
  }, adminAuth.headers);
  assert.equal(bulkHide.status, 200);
  assert.equal(bulkHide.data.updated_count, 1);

  const cloneRes = await handleApiRequest(store, 'POST', `/api/v1/admin/dishes/${encodeURIComponent(d0.id)}/clone`, q(), {
    name: `${d0.name} Đặc Biệt`,
  }, adminAuth.headers);
  assert.equal(cloneRes.status, 201);
  assert.equal(cloneRes.data.dish.name, `${d0.name} Đặc Biệt`);

  const p0 = store.places[0];
  const bulkPause = await handleApiRequest(store, 'POST', '/api/v1/admin/places/bulk', q(), {
    action: 'archive',
    ids: [p0.id],
    reason: 'Lưu trữ tạm quán',
  }, adminAuth.headers);
  assert.equal(bulkPause.status, 200);
  assert.equal(store.places.find(p => p.id === p0.id)?.cms?.status, 'archived');

  const restorePl = await handleApiRequest(store, 'POST', `/api/v1/admin/places/${encodeURIComponent(p0.id)}/restore`, q(), {
    reason: 'Khôi phục quán sau rà soát',
  }, adminAuth.headers);
  assert.equal(restorePl.status, 200);
  assert.notEqual(restorePl.data.place.cms?.status, 'archived');

  // 3. User 360° Detail + Revoke Sessions + Deletions
  const usersRes = await handleApiRequest(store, 'GET', '/api/v1/admin/users', q(), {}, adminAuth.headers);
  const targetUser = usersRes.data.users.find(u => u.phone_masked?.endsWith('044')) || usersRes.data.users[0];
  assert.ok(targetUser);
  const detailRes = await handleApiRequest(store, 'GET', `/api/v1/admin/users/${encodeURIComponent(targetUser.id)}/detail`, q(), {}, adminAuth.headers);
  assert.equal(detailRes.status, 200);
  assert.ok(detailRes.data.profile);
  assert.ok(detailRes.data.counts);

  const revRes = await handleApiRequest(store, 'POST', `/api/v1/admin/users/${encodeURIComponent(targetUser.id)}/revoke-sessions`, q(), {
    reason: 'Đăng xuất thiết bị bảo mật',
  }, adminAuth.headers);
  assert.equal(revRes.status, 200);

  // 4. Măm AI Ops + Order Redirects Ledger
  const mamOps = await handleApiRequest(store, 'GET', '/api/v1/admin/mam/overview', q(), {}, adminAuth.headers);
  assert.equal(mamOps.status, 200);
  assert.ok(mamOps.data.summary);

  const redOps = await handleApiRequest(store, 'GET', '/api/v1/admin/order-redirects', q(), {}, adminAuth.headers);
  assert.equal(redOps.status, 200);
  assert.equal(typeof redOps.data.total, 'number');

  // 5. Reference Data CMS: Barcodes (EAN-13 checksum!), FX Rates, Nutrition GI, Completeness
  const badBc = await handleApiRequest(store, 'POST', '/api/v1/admin/barcodes', q(), {
    barcode: '1234567890123', // invalid EAN-13 check digit
    name: 'Sản phẩm lỗi',
  }, adminAuth.headers);
  assert.equal(badBc.status, 400);

  const goodBc = await handleApiRequest(store, 'POST', '/api/v1/admin/barcodes', q(), {
    barcode: '8934673100113', // valid EAN-13 (check digit 3)
    name: 'Sữa tươi Vinamilk 1L',
    brand: 'Vinamilk',
    compartment: 'door',
    shelf_life_days: 10,
  }, adminAuth.headers);
  assert.equal(goodBc.status, 201);

  const fxPut = await handleApiRequest(store, 'PUT', '/api/v1/admin/fx-rates', q(), {
    rates: { USD: 25500, KRW: 19, JPY: 170, CNY: 3550 },
  }, adminAuth.headers);
  assert.equal(fxPut.status, 200);
  assert.equal(fxPut.data.rates.USD, 25500);

  const giPut = await handleApiRequest(store, 'PUT', `/api/v1/admin/nutrition-gi/${encodeURIComponent(d0.id)}`, q(), {
    gi_level: 'low',
    gi_estimate: 46,
    low_gi_tip: 'Ăn thêm rau xanh trước khi dùng tinh bột',
  }, adminAuth.headers);
  assert.equal(giPut.status, 200);
  assert.equal(giPut.data.gi_level, 'low');

  const compRes = await handleApiRequest(store, 'GET', '/api/v1/admin/catalog/completeness', q(), {}, adminAuth.headers);
  assert.equal(compRes.status, 200);
  assert.ok(compRes.data.summary);

  // 6. Broadcast History + Persistent System Settings + v2 Backup
  const bcPost = await handleApiRequest(store, 'POST', '/api/v1/admin/notifications/broadcast', q(), {
    title: 'Thông báo nâng cấp Admin CMS',
    body: 'Hệ thống đã sẵn sàng tính năng mới cho toàn bộ người dùng.',
    target_role: 'all',
  }, adminAuth.headers);
  assert.equal(bcPost.status, 201);
  const bcHist = await handleApiRequest(store, 'GET', '/api/v1/admin/notifications/broadcasts', q(), {}, adminAuth.headers);
  assert.equal(bcHist.status, 200);
  assert.ok(bcHist.data.items.some(x => x.title === 'Thông báo nâng cấp Admin CMS'));

  const setPut = await handleApiRequest(store, 'PUT', '/api/v1/admin/settings', q(), {
    app_banner_text: 'Tuần lễ Ẩm thực Biên Hòa',
    mam_image_daily_limit: 30,
    auto_pause_report_threshold: 4,
  }, adminAuth.headers);
  assert.equal(setPut.status, 200);
  assert.equal(setPut.data.settings.mam_image_daily_limit, 30);

  const bakRes = await handleApiRequest(store, 'GET', '/api/v1/admin/system/backup', q(), {}, adminAuth.headers);
  assert.equal(bakRes.status, 200);
  assert.equal(bakRes.data.format_version, 'tov-backup-v1');
  assert.ok(bakRes.data.counts.barcodes >= 1);
  assert.ok(bakRes.data.counts.broadcast_logs >= 1);
});

test('Pass 13 Admin CMS Complete: Place links, Ads CRUD/wallets, OCR tester, Bookings status, M16 Glossary, M8 Templates, M10/M17 Growth & Ops Tickets', async () => {
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);
  const dinerAuth = await login(store, '0900000055');
  const place = store.places.find(p => p.is_verified && p.is_open_override !== false) || store.places[0];
  place.is_verified = true;
  place.is_open_override = true;
  const foodDish = store.dishes.find(d => d.category !== 'drink') || store.dishes[0];

  // 1. Place PATCH persists links + amenities (dataEntry.js parity)
  const pPatch = await handleApiRequest(store, 'PATCH', `/api/v1/admin/places/${encodeURIComponent(place.id)}`, q(), {
    has_ac: true,
    has_kids_seat: true,
    links: {
      grabfood: 'https://food.grab.com/vn/vi/restaurant/bien-hoa-test',
      shopeefood: 'https://shopeefood.vn/dong-nai/bien-hoa-test',
      befood: 'https://be.com.vn/food/bien-hoa-test',
    },
    reason: 'Cập nhật link đặt món & tiện ích quán',
  }, adminAuth.headers);
  assert.equal(pPatch.status, 200);
  assert.equal(pPatch.data.links?.grabfood, 'https://food.grab.com/vn/vi/restaurant/bien-hoa-test');
  assert.equal(pPatch.data.has_ac, true);
  assert.equal(pPatch.data.has_kids_seat, true);

  // 2. Ads CRUD: rejects drinks (Rule 4), creates & patches food campaign, lists enriched metrics & wallets
  // Note: PATCH /places/:id sets is_verified=false by safety design, so use another verified place for Ads (Rule 5)
  const adPlace = store.places.find(p => p.id !== place.id && p.is_verified && p.is_open_override !== false) || store.places[1];
  adPlace.is_verified = true;
  adPlace.is_open_override = true;
  const drinkDish = { ...foodDish, id: 'DISH-DRINK-PASS13', name: 'Trà Đào Cam Sả', category: 'drink' };
  store.dishes.push(drinkDish);
  const badAd = await handleApiRequest(store, 'POST', '/api/v1/admin/ads', q(), {
    place_id: adPlace.id,
    dish_id: drinkDish.id,
    budget_vnd: 200000,
    cpc_vnd: 1200,
  }, adminAuth.headers);
  assert.equal(badAd.status, 400);

  const okAd = await handleApiRequest(store, 'POST', '/api/v1/admin/ads', q(), {
    place_id: adPlace.id,
    dish_id: foodDish.id,
    budget_vnd: 500000,
    cpc_vnd: 1500,
  }, adminAuth.headers);
  assert.equal(okAd.status, 201);
  assert.equal(okAd.data.campaign.badge_label, 'Tài trợ');
  const adId = okAd.data.campaign.id;

  const patchAd = await handleApiRequest(store, 'PATCH', `/api/v1/admin/ads/${encodeURIComponent(adId)}`, q(), {
    budget_vnd: 750000,
    cpc_vnd: 1800,
    reason: 'Điều chỉnh ngân sách',
  }, adminAuth.headers);
  assert.equal(patchAd.status, 200);
  assert.equal(patchAd.data.campaign.budget_vnd, 750000);

  const adsList = await handleApiRequest(store, 'GET', '/api/v1/admin/ads', q(), {}, adminAuth.headers);
  assert.equal(adsList.status, 200);
  const foundAd = adsList.data.items.find(a => a.id === adId);
  assert.equal(foundAd?.budget_vnd, 750000);
  assert.equal(typeof foundAd?.ctr_pct, 'number');

  const walletsRes = await handleApiRequest(store, 'GET', '/api/v1/admin/ads/wallets', q(), {}, adminAuth.headers);
  assert.equal(walletsRes.status, 200);
  assert.ok(Array.isArray(walletsRes.data.items));

  // 3. Direct OCR Sandbox Tester + push_to_queue
  const ocrTest = await handleApiRequest(store, 'POST', '/api/v1/admin/ocr-review/test', q(), {
    place_id: adPlace.id,
    raw_text: 'Phở bò tái nạm 55k\nBún tôm cua đồng 48.000đ',
    push_to_queue: true,
  }, adminAuth.headers);
  assert.equal(ocrTest.status, 200);
  assert.ok(ocrTest.data.extracted_count >= 2);
  assert.ok(ocrTest.data.queued_count >= 2);

  // 4. Admin Booking status lifecycle (confirm -> complete)
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const bk = await handleApiRequest(store, 'POST', '/api/v1/bookings', q(), {
    place_id: adPlace.id,
    date: tomorrow,
    time: '19:00',
    party_size: 3,
  }, dinerAuth.headers);
  assert.equal(bk.status, 200);
  const st1 = await handleApiRequest(store, 'POST', `/api/v1/admin/bookings/${encodeURIComponent(bk.data.id)}/status`, q(), {
    action: 'confirm',
    reason: 'Admin xác nhận hộ quán',
  }, adminAuth.headers);
  assert.equal(st1.status, 200);
  assert.equal(st1.data.place_status, 'confirmed');

  const st2 = await handleApiRequest(store, 'POST', `/api/v1/admin/bookings/${encodeURIComponent(bk.data.id)}/status`, q(), {
    action: 'complete',
  }, adminAuth.headers);
  assert.equal(st2.status, 200);
  assert.equal(st2.data.status, 'completed');

  // 5. M16 4-language Menu Glossary CMS
  const glPut = await handleApiRequest(store, 'PUT', `/api/v1/admin/glossary/${encodeURIComponent(foodDish.id)}`, q(), {
    en: 'Beef Pho Noodle Soup',
    ko: '소고기 쌀국수 (퍼 보)',
    ja: '牛肉フォー',
    zh: '越南牛肉河粉',
    note_en: 'Traditional Vietnamese noodle soup',
  }, adminAuth.headers);
  assert.equal(glPut.status, 200);
  const glGet = await handleApiRequest(store, 'GET', '/api/v1/admin/glossary', q(), {}, adminAuth.headers);
  assert.equal(glGet.status, 200);
  assert.ok(glGet.data.items.some(g => g.dish_id === foodDish.id && g.en === 'Beef Pho Noodle Soup'));

  // 6. M8 Notification Templates CMS
  const tplPost = await handleApiRequest(store, 'POST', '/api/v1/admin/notification-templates', q(), {
    slot: 'lunch',
    title: 'Trưa nay ăn gì cho mát?',
    body: 'Măm gợi ý 3 món ngon gần bạn tại Biên Hòa.',
    active: true,
  }, adminAuth.headers);
  assert.equal(tplPost.status, 201);
  const tplPatch = await handleApiRequest(store, 'PATCH', `/api/v1/admin/notification-templates/${encodeURIComponent(tplPost.data.id)}`, q(), {
    active: false,
  }, adminAuth.headers);
  assert.equal(tplPatch.status, 200);
  assert.equal(tplPatch.data.active, false);

  // 7. M10 Experiments + NLU Cases + M17 FMCG Campaigns
  const expPost = await handleApiRequest(store, 'POST', '/api/v1/admin/experiments', q(), {
    name: 'Thử nghiệm nút CTA Trang chủ',
    metric: 'conversion_rate',
    variant_a: 'Bản gốc',
    variant_b: 'CTA ấm áp',
    status: 'running',
  }, adminAuth.headers);
  assert.equal(expPost.status, 201);
  const nluPost = await handleApiRequest(store, 'POST', '/api/v1/admin/nlu-cases', q(), {
    text: 'Trưa nay đi ăn 4 người ngân sách 300k có bé nhỏ',
    party_size: 4,
    total_budget_vnd: 300000,
    meal_slot: 'lunch',
    has_kids: true,
  }, adminAuth.headers);
  assert.equal(nluPost.status, 201);
  const fmcgPost = await handleApiRequest(store, 'POST', '/api/v1/admin/fmcg-campaigns', q(), {
    brand: 'Nước Mắm Nam Ngư',
    title: 'Nam Ngư Đệ Nhị 750ml',
    ingredient: 'nước mắm',
    status: 'active',
  }, adminAuth.headers);
  assert.equal(fmcgPost.status, 201);

  // 8. Internal Ops Support Tickets (SYS/ticket)
  const tkPost = await handleApiRequest(store, 'POST', '/api/v1/admin/tickets', q(), {
    subject: 'Quán cần hỗ trợ cập nhật thực đơn Tết',
    category: 'merchant_support',
    priority: 'high',
    target_ref: adPlace.id,
  }, adminAuth.headers);
  assert.equal(tkPost.status, 201);
  assert.equal(tkPost.data.status, 'open');
  const tkPatch = await handleApiRequest(store, 'PATCH', `/api/v1/admin/tickets/${encodeURIComponent(tkPost.data.id)}`, q(), {
    status: 'resolved',
    resolution_note: 'Đã cập nhật xong và xác nhận với chủ quán',
  }, adminAuth.headers);
  assert.equal(tkPatch.status, 200);
  assert.equal(tkPatch.data.status, 'resolved');
});

test('Pass 14 Admin Tools: Areas CMS (+ /areas merge), Custom Lá Guard Rules, Recommender Simulator, LLM Test/Reset, Bulk Users & Executive Summary', async () => {
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);
  const dinerA = await login(store, '0900000061');
  const dinerB = await login(store, '0900000062');

  // 1. Areas CMS + public /api/v1/areas merge
  const areaPost = await handleApiRequest(store, 'POST', '/api/v1/admin/areas', q(), {
    name: 'P. Thảo Điền, TP. Thủ Đức',
    lat: 10.8038,
    lng: 106.7336,
    radius_m: 4000,
    note: 'Khu vực mở rộng đợt 2',
  }, adminAuth.headers);
  assert.equal(areaPost.status, 201);
  const pubAreas = await handleApiRequest(store, 'GET', '/api/v1/areas', q(), {}, {});
  assert.equal(pubAreas.status, 200);
  assert.ok(pubAreas.data.items.some(a => a.name === 'P. Thảo Điền, TP. Thủ Đức'));

  const areaPatch = await handleApiRequest(store, 'PATCH', `/api/v1/admin/areas/${encodeURIComponent(areaPost.data.id)}`, q(), {
    active: false,
  }, adminAuth.headers);
  assert.equal(areaPatch.status, 200);
  assert.equal(areaPatch.data.active, false);

  // 2. Custom Lá Guard Allergen Lexicon Rules + live test evaluator
  const rulePost = await handleApiRequest(store, 'POST', '/api/v1/admin/allergen-rules', q(), {
    keyword: 'mắm cáy hải dương',
    allergen_tags: ['shellfish', 'fish'],
    note: 'Đặc sản mắm cua đồng miền Bắc',
  }, adminAuth.headers);
  assert.equal(rulePost.status, 201);
  const ruleTest = await handleApiRequest(store, 'GET', '/api/v1/admin/allergen-rules', q('test=Rau muống chấm mắm cáy hải dương'), {}, adminAuth.headers);
  assert.equal(ruleTest.status, 200);
  assert.ok(ruleTest.data.test_result.allergen_tags.includes('shellfish'));
  assert.ok(ruleTest.data.test_result.custom_hits.includes('mắm cáy hải dương'));

  // 3. Live Recommender & Lá Guard Simulator (0 allergen leaks, 0 drink leaks, <= 1/3 sponsored)
  const simRes = await handleApiRequest(store, 'POST', '/api/v1/admin/recommender/simulate', q(), {
    mode: 'cook',
    meal_slot: 'lunch',
    weather: 'rain',
    budget_vnd: 80000,
    hard_allergies: ['shrimp', 'peanut'],
  }, adminAuth.headers);
  assert.equal(simRes.status, 200);
  assert.equal(simRes.data.safety_checks.allergen_leaks, 0);
  assert.equal(simRes.data.safety_checks.drink_leaks, 0);
  assert.equal(simRes.data.safety_checks.passed_all, true);

  // 4. LLM Health Test & Circuit Breaker Reset
  const llmPing = await handleApiRequest(store, 'POST', '/api/v1/admin/system/test-llm', q(), {}, adminAuth.headers);
  assert.equal(llmPing.status, 200);
  assert.ok(llmPing.data.health);
  const llmReset = await handleApiRequest(store, 'POST', '/api/v1/admin/system/llm-reset', q(), { reason: 'Kiểm tra mở khóa LLM' }, adminAuth.headers);
  assert.equal(llmReset.status, 200);
  assert.equal(llmReset.data.reset, true);

  // 5. Bulk Users Action (locks diners, skips self/super_admin safely)
  const uList = await handleApiRequest(store, 'GET', '/api/v1/admin/users', q(), {}, adminAuth.headers);
  const uA = uList.data.users.find(u => u.phone_masked?.endsWith('061'));
  const uB = uList.data.users.find(u => u.phone_masked?.endsWith('062'));
  const admU = uList.data.users.find(u => u.role === 'super_admin');
  assert.ok(uA && uB && admU);
  const bulkLock = await handleApiRequest(store, 'POST', '/api/v1/admin/users/bulk', q(), {
    action: 'lock',
    ids: [uA.id, uB.id, admU.id],
    reason: 'Khóa thử nghiệm hàng loạt',
  }, adminAuth.headers);
  assert.equal(bulkLock.status, 200);
  assert.equal(bulkLock.data.updated_count, 2);
  assert.equal(bulkLock.data.skipped.length, 1);

  const bulkUnlock = await handleApiRequest(store, 'POST', '/api/v1/admin/users/bulk', q(), {
    action: 'unlock',
    ids: [uA.id, uB.id],
    reason: 'Mở khóa lại sau kiểm tra',
  }, adminAuth.headers);
  assert.equal(bulkUnlock.status, 200);
  assert.equal(bulkUnlock.data.updated_count, 2);

  // 6. Executive Operations Summary Report
  const execRes = await handleApiRequest(store, 'GET', '/api/v1/admin/reports/executive-summary', q(), {}, adminAuth.headers);
  assert.equal(execRes.status, 200);
  assert.equal(typeof execRes.data.catalog.recipe_coverage_pct, 'number');
  assert.equal(typeof execRes.data.commerce.ads_real_revenue_vnd, 'number');
});

test('Pass 15 Admin AI Providers & Models CMS: ChatGPT Subscription, Gemini, Anthropic Claude, AES-GCM encryption, zero secret leak & live runtime switch', async () => {
  const { llmHealth, setRuntimeLlmOverride, testProviderConfig } = await import('../src/services/llmClient.js');
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);

  try {
    // 1. List returns all 10 presets (including chatgpt_subscription, openai, gemini, anthropic, openrouter, ollama, custom)
    const list0 = await handleApiRequest(store, 'GET', '/api/v1/admin/llm-providers', q(), {}, adminAuth.headers);
    assert.equal(list0.status, 200);
    const presetIds = list0.data.presets.map(p => p.id);
    assert.ok(presetIds.includes('chatgpt_subscription'));
    assert.ok(presetIds.includes('openai'));
    assert.ok(presetIds.includes('gemini'));
    assert.ok(presetIds.includes('anthropic'));
    assert.ok(presetIds.includes('custom'));

    // 2. Create Gemini provider (active) & verify API key is encrypted & never leaked in responses, audit logs, or backup
    const secretKey = 'AIzaSyTEST_SECRET_DO_NOT_LEAK_9876';
    const crGem = await handleApiRequest(store, 'POST', '/api/v1/admin/llm-providers', q(), {
      name: 'Gemini 2.5 Flash Chính',
      provider_type: 'gemini',
      model: 'gemini-2.5-flash',
      vision_model: 'gemini-2.5-flash',
      api_key: secretKey,
      activate: true,
    }, adminAuth.headers);
    assert.equal(crGem.status, 201);
    assert.equal(crGem.data.provider.is_active, true);
    assert.equal(crGem.data.provider.has_api_key, true);
    assert.equal(crGem.data.provider.api_key_enc, undefined);
    assert.equal(crGem.data.provider.api_key, undefined);
    assert.ok(!JSON.stringify(crGem.data).includes(secretKey));

    // Live runtime immediately reflects active Gemini provider
    const h1 = llmHealth();
    assert.equal(h1.source, 'admin_db');
    assert.equal(h1.model, 'gemini-2.5-flash');
    assert.equal(h1.vision_model, 'gemini-2.5-flash');
    assert.equal(h1.configured, true);

    // 3. Create ChatGPT Subscription Bridge profile (localhost bridge URL permitted!) & switch live to it
    const crSub = await handleApiRequest(store, 'POST', '/api/v1/admin/llm-providers', q(), {
      name: 'ChatGPT Plus Subscription Bridge',
      provider_type: 'chatgpt_subscription',
      base_url: 'http://127.0.0.1:8317/v1',
      model: 'gpt-5-mini',
      vision_model: 'gpt-4o',
      api_key: 'sub-session-token-123456',
      activate: false,
    }, adminAuth.headers);
    assert.equal(crSub.status, 201);
    const actSub = await handleApiRequest(store, 'POST', `/api/v1/admin/llm-providers/${encodeURIComponent(crSub.data.provider.id)}/activate`, q(), {}, adminAuth.headers);
    assert.equal(actSub.status, 200);
    assert.equal(llmHealth().provider, 'chatgpt_subscription');
    assert.equal(llmHealth().model, 'gpt-5-mini');

    // 4. Verify Anthropic Messages API protocol works cleanly via mocked fetch
    let seenHeaders = null;
    let seenUrl = '';
    const anthRes = await testProviderConfig({
      provider_type: 'anthropic',
      api_format: 'anthropic',
      base_url: 'https://api.anthropic.com/v1',
      model: 'claude-sonnet-4-20250514',
      api_key: 'sk-ant-test-1234',
    }, {
      fetchImpl: async (url, init) => {
        seenUrl = url;
        seenHeaders = init.headers;
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            model: 'claude-sonnet-4-20250514',
            content: [{ type: 'text', text: 'OK' }],
            usage: { input_tokens: 10, output_tokens: 2 },
            stop_reason: 'end_turn'
          })
        };
      }
    });
    assert.equal(anthRes.ok, true);
    assert.equal(anthRes.content, 'OK');
    assert.equal(seenUrl, 'https://api.anthropic.com/v1/messages');
    assert.equal(seenHeaders['x-api-key'], 'sk-ant-test-1234');
    assert.equal(seenHeaders['anthropic-version'], '2023-06-01');

    // 5. Audit logs & System Backup MUST NOT leak raw secret
    const aud = await handleApiRequest(store, 'GET', '/api/v1/admin/audit-logs', q(), {}, adminAuth.headers);
    assert.ok(!JSON.stringify(aud.data).includes(secretKey));
    const bak = await handleApiRequest(store, 'GET', '/api/v1/admin/system/backup', q(), {}, adminAuth.headers);
    assert.ok(!JSON.stringify(bak.data).includes(secretKey));

    // 6. Revert back to server env vars cleanly
    const envRes = await handleApiRequest(store, 'POST', '/api/v1/admin/llm-providers/use-env', q(), {}, adminAuth.headers);
    assert.equal(envRes.status, 200);
    assert.equal(llmHealth().source, 'env');
  } finally {
    setRuntimeLlmOverride(null);
  }
});

test('Pass 15.1 PG Regression: listAdminAdsFraudLogs handles PostgresRepository { logs: [...] } object shape without crashing', async () => {
  const { getRepository } = await import('../src/db/repository.js');
  const store = createInitialStore();
  const adminAuth = await loginAdmin(store);
  const repo = getRepository(store);
  // Simulate PostgresRepository.listFraudLogs() returning an object with { logs: [...] }
  repo.listFraudLogs = async () => ({
    total_clicks_screened: 12,
    total_fraud_blocked: 1,
    logs: [{ id: 'PG-FRD-1', campaign_id: 'AD-1', fingerprint: 'abc123', reason: 'Trùng lặp click trong 60 giây', blocked_at: new Date().toISOString() }]
  });
  const res = await handleApiRequest(store, 'GET', '/api/v1/admin/ads/fraud-logs', q(), {}, adminAuth.headers);
  assert.equal(res.status, 200);
  assert.equal(res.data.total, 1);
  assert.equal(res.data.items[0].id, 'PG-FRD-1');
  assert.equal(res.data.items[0].ip, 'abc123');
});

test('Pass 16 Partner & Merchant Portal: Busy mode, Walk-in booking + capacity, Bulk 86/Price, Voucher shift ledger, QR Standee Kit, Register-New Place, Review Insights/Report & P0 Paused Voucher/Moderation', async () => {
  const store = createInitialStore();
  const merchantAuth = await login(store, '0900000002');
  const guestAuth = await login(store, '0900000077');
  const meRes = await handleApiRequest(store, 'GET', '/api/v1/merchant/me', q(), {}, merchantAuth.headers);
  const placeId = meRes.data.places?.[0]?.id;
  assert.ok(placeId);

  // 1. Busy Mode (30m timed pause + crowd_level + resume)
  const b1 = await handleApiRequest(store, 'POST', `/api/v1/merchant/places/${encodeURIComponent(placeId)}/busy-mode`, q(), {
    crowd_level: 'very_busy',
    prep_wait_minutes: 35,
    pause_preset: '30m',
  }, merchantAuth.headers);
  assert.equal(b1.status, 200);
  assert.equal(b1.data.crowd_level, 'very_busy');
  assert.equal(b1.data.prep_wait_minutes, 35);
  assert.equal(b1.data.paused_by_merchant, true);
  assert.ok(b1.data.paused_until);

  const b2 = await handleApiRequest(store, 'POST', `/api/v1/merchant/places/${encodeURIComponent(placeId)}/busy-mode`, q(), {
    crowd_level: 'normal',
    pause_preset: 'resume',
  }, merchantAuth.headers);
  assert.equal(b2.status, 200);
  assert.equal(b2.data.paused_by_merchant, false);
  assert.equal(b2.data.paused_until, null);

  // 2. Walk-in booking reserves slot & appears with slots_summary
  const todayStr = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const wk = await handleApiRequest(store, 'POST', '/api/v1/merchant/bookings/walk-in', q(), {
    place_id: placeId,
    guest_name: 'Anh Minh gọi điện',
    guest_phone: '0908111222',
    party_size: 4,
    date: todayStr,
    time: '12:00',
    table_label: 'Bàn 05',
    check_in_now: true,
  }, merchantAuth.headers);
  assert.equal(wk.status, 201);
  assert.equal(wk.data.source, 'walk_in');
  assert.equal(wk.data.table_label, 'Bàn 05');
  assert.equal(wk.data.status, 'checked_in');

  const bkList = await handleApiRequest(store, 'GET', '/api/v1/merchant/bookings', q(`place_id=${encodeURIComponent(placeId)}&when=all`), {}, merchantAuth.headers);
  assert.equal(bkList.status, 200);
  assert.ok(Array.isArray(bkList.data.slots_summary));
  assert.ok(bkList.data.slots_summary.find(s => s.time === '12:00')?.used >= 1);

  // 3. Bulk Menu 86 + Morning Reopen All + Bestseller pin
  const mList = await handleApiRequest(store, 'GET', '/api/v1/merchant/menu', q(`place_id=${encodeURIComponent(placeId)}`), {}, merchantAuth.headers);
  const item0 = mList.data.items[0];
  assert.ok(item0);
  const pinRes = await handleApiRequest(store, 'PATCH', `/api/v1/merchant/menu/${encodeURIComponent(item0.id)}`, q(), {
    is_bestseller: true,
  }, merchantAuth.headers);
  assert.equal(pinRes.status, 200);
  assert.equal(pinRes.data.is_bestseller, true);

  const outRes = await handleApiRequest(store, 'POST', '/api/v1/merchant/menu/bulk', q(), {
    place_id: placeId,
    action: 'mark_out',
    ids: [item0.id],
  }, merchantAuth.headers);
  assert.equal(outRes.status, 200);
  assert.equal(outRes.data.updated_count, 1);

  const reopenRes = await handleApiRequest(store, 'POST', '/api/v1/merchant/menu/bulk', q(), {
    place_id: placeId,
    action: 'reopen_all_out',
  }, merchantAuth.headers);
  assert.equal(reopenRes.status, 200);
  assert.ok(reopenRes.data.updated_count >= 1);

  // 4. P0 Paused Voucher blocked from saving + Shift Redemption Ledger + QR Standee Kit
  const vCr = await handleApiRequest(store, 'POST', '/api/v1/merchant/vouchers', q(), {
    place_id: placeId,
    code: 'PAUSED15K',
    title: 'Giảm 15k giờ trưa',
    discount_type: 'amount',
    discount_vnd: 15000,
    min_bill_vnd: 60000,
    max_redemptions: 50,
  }, merchantAuth.headers);
  assert.equal(vCr.status, 201);
  await handleApiRequest(store, 'PATCH', `/api/v1/merchant/vouchers/${encodeURIComponent(vCr.data.id)}`, q(), { active: false }, merchantAuth.headers);
  const savePaused = await handleApiRequest(store, 'POST', `/api/v1/vouchers/${encodeURIComponent(vCr.data.id)}/save`, q(), {}, guestAuth.headers);
  assert.equal(savePaused.status, 409);

  const ledgerRes = await handleApiRequest(store, 'GET', '/api/v1/merchant/vouchers/redemptions', q(`place_id=${encodeURIComponent(placeId)}`), {}, merchantAuth.headers);
  assert.equal(ledgerRes.status, 200);
  assert.equal(typeof ledgerRes.data.today_discount_vnd, 'number');

  const qrKit = await handleApiRequest(store, 'GET', `/api/v1/merchant/places/${encodeURIComponent(placeId)}/qr-kit`, q(), {}, merchantAuth.headers);
  assert.equal(qrKit.status, 200);
  assert.ok(qrKit.data.cards.length >= 3);
  assert.match(qrKit.data.cards[0].qr_svg_data_url, /^data:image\/svg\+xml;base64,/);

  // 5. Self-serve Register New Place + Submissions tracking
  const regPl = await handleApiRequest(store, 'POST', '/api/v1/merchant/places/register-new', q(), {
    name: 'Quán Cơm Gà Xối Mỡ Biên Hòa Mới',
    address: '88 Đồng Khởi, P. Tân Hiệp, Biên Hòa',
    phone: '0909333444',
    contact_name: 'Chị Hương',
    sample_menu: 'Cơm gà xối mỡ 45k, Canh rong biển 15k',
  }, merchantAuth.headers);
  assert.equal(regPl.status, 201);
  const subs = await handleApiRequest(store, 'GET', '/api/v1/merchant/places/submissions', q(), {}, merchantAuth.headers);
  assert.equal(subs.status, 200);
  assert.ok(subs.data.items.some(s => s.id === regPl.data.id));

  // 6. Review Insights Histogram + Report Abuse creates Admin Ops Ticket
  const revRes = await handleApiRequest(store, 'GET', '/api/v1/merchant/reviews', q(`place_id=${encodeURIComponent(placeId)}`), {}, merchantAuth.headers);
  assert.equal(revRes.status, 200);
  assert.ok(revRes.data.histogram && typeof revRes.data.response_rate_pct === 'number');

  // 7. P0 Payment top-up must NOT activate a pending_review campaign
  const { processSuccessfulPayment } = await import('../src/services/paymentService.js');
  const pendCmp = { id: 'CMP-PEND-16', status: 'pending_review', is_active: false, balance_vnd: 0 };
  store.campaigns.push(pendCmp);
  processSuccessfulPayment(store, { orderId: 'ORD-PEND-16', campaignId: 'CMP-PEND-16', amountVnd: 200000 });
  assert.equal(pendCmp.balance_vnd, 200000);
  assert.equal(pendCmp.status, 'pending_review');
  assert.equal(pendCmp.is_active, false);
});

test('Pass 17 Partner Pro: expired paused_until auto-reopens, holiday overrides, menu addons/CSV, auto-membership on self-reg approval, auto_confirm/blackout/CRM, shift-summary, activity, tickets, & Ads clone/delete/VAT', async () => {
  const { getPlaceOpenStatus, isPlaceEligible } = await import('../src/services/placeHours.js');
  const store = createInitialStore();
  const merchantAuth = await login(store, '0900000002');
  const adminAuth = await login(store, '0900000001');
  const consumerAuth = await login(store, '0900000078');
  const placeId = 'PLACE-401';

  // 1. P0-1 Expired paused_until auto-reopens place cleanly in placeHours
  const testPlace = {
    id: 'P-PAUSE-TEST',
    is_verified: true,
    verified_at: new Date().toISOString(),
    is_open_override: false,
    paused_until: new Date(Date.now() - 60_000).toISOString(), // expired 1 min ago
    opening_hours: { weekly: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [['00:00', '24:00']]])) }
  };
  assert.equal(getPlaceOpenStatus(testPlace).status, 'open');
  assert.equal(isPlaceEligible(testPlace), true);

  // 2. P0-2 QR Kit points to /v2/places (not /v2/nearby)
  const qrKit = await handleApiRequest(store, 'GET', `/api/v1/merchant/places/${encodeURIComponent(placeId)}/qr-kit`, q(), {}, merchantAuth.headers);
  assert.equal(qrKit.status, 200);
  assert.ok(qrKit.data.cards[0].url.includes('/v2/places?placeId='));

  // 3. Holiday / Special Date Closures (opening_hours.overrides)
  const holRes = await handleApiRequest(store, 'PUT', `/api/v1/merchant/places/${encodeURIComponent(placeId)}/holidays`, q(), {
    overrides: { '2027-02-06': [], '2027-02-07': [['08:00', '14:00']] }
  }, merchantAuth.headers);
  assert.equal(holRes.status, 200);
  assert.deepEqual(holRes.data.hours_overrides['2027-02-06'], []);
  assert.deepEqual(holRes.data.hours_overrides['2027-02-07'], [['08:00', '14:00']]);

  // 4. Rich Menu fields (description, prep_minutes, portion_note, addons) + CSV Export
  const menuList = await handleApiRequest(store, 'GET', '/api/v1/merchant/menu', q(`place_id=${placeId}`), {}, merchantAuth.headers);
  const firstItem = menuList.data.items[0];
  const patchMenu = await handleApiRequest(store, 'PATCH', `/api/v1/merchant/menu/${encodeURIComponent(firstItem.id)}`, q(), {
    description: 'Nước dùng hầm xương bò 12 giờ',
    prep_minutes: 8,
    portion_note: 'Tô lớn 450g',
    addons: [{ name: 'Thêm thịt tái', price_vnd: 15000 }, { name: 'Quẩy giòn', price_vnd: 10000 }]
  }, merchantAuth.headers);
  assert.equal(patchMenu.status, 200);
  assert.equal(patchMenu.data.prep_minutes, 8);
  assert.equal(patchMenu.data.addons.length, 2);

  const expCsv = await handleApiRequest(store, 'GET', '/api/v1/merchant/menu/export', q(`place_id=${placeId}`), {}, merchantAuth.headers);
  assert.equal(expCsv.status, 200);
  assert.ok(expCsv.data.csv.includes('name,category,price_vnd'));

  // 5. P0-4 Self-serve Register New Place -> Admin approves -> Auto-grants Owner Membership & upgrades user to merchant
  const selfReg = await handleApiRequest(store, 'POST', '/api/v1/merchant/places/register-new', q(), {
    name: 'Bánh Canh Cá Lóc Bà Tư',
    address: '99 Phạm Văn Thuận, P. Tân Mai, Biên Hòa',
    phone: '0909888777',
    contact_name: 'Cô Tư',
    has_ac: true
  }, consumerAuth.headers);
  assert.equal(selfReg.status, 201);
  const admApp = await handleApiRequest(store, 'POST', `/api/v1/admin/ai-proposals/${encodeURIComponent(selfReg.data.id)}/approve`, q(), {
    publish_now: true,
    reason: 'Đã xác minh địa chỉ thực tế'
  }, adminAuth.headers);
  assert.equal(admApp.status, 200);
  assert.ok(admApp.data.proposal.auto_membership_id);
  const newMerchantMe = await handleApiRequest(store, 'GET', '/api/v1/merchant/me', q(), {}, consumerAuth.headers);
  assert.equal(newMerchantMe.status, 200);
  assert.ok(newMerchantMe.data.places.some(p => p.id === admApp.data.created.id && p.role === 'owner'));

  // 6. Booking auto_confirm + blackout_dates + Shift Summary + Activity + Support Tickets
  const cfgRes = await handleApiRequest(store, 'PUT', '/api/v1/merchant/booking-config', q(), {
    place_id: placeId,
    enabled: true,
    tables_per_slot: 6,
    max_party: 10,
    lead_minutes: 30,
    auto_confirm: true,
    blackout_dates: ['2027-02-06']
  }, merchantAuth.headers);
  assert.equal(cfgRes.status, 200);
  assert.equal(cfgRes.data.auto_confirm, true);
  assert.deepEqual(cfgRes.data.blackout_dates, ['2027-02-06']);

  const shiftRes = await handleApiRequest(store, 'GET', '/api/v1/merchant/shift-summary', q(`place_id=${placeId}`), {}, merchantAuth.headers);
  assert.equal(shiftRes.status, 200);
  assert.equal(shiftRes.data.place_id, placeId);
  assert.equal(typeof shiftRes.data.bookings.total_today, 'number');

  const actRes = await handleApiRequest(store, 'GET', '/api/v1/merchant/activity', q(`place_id=${placeId}`), {}, merchantAuth.headers);
  assert.equal(actRes.status, 200);
  assert.ok(actRes.data.items.length >= 1);

  const tktCreate = await handleApiRequest(store, 'POST', '/api/v1/merchant/tickets', q(), {
    place_id: placeId,
    subject: 'Nhờ cập nhật ghim bản đồ GPS',
    detail: 'Quán vừa dời sang số 128B cách vị trí cũ 30m, nhờ admin cập nhật tọa độ.',
    priority: 'high'
  }, merchantAuth.headers);
  assert.equal(tktCreate.status, 201);
  const tktList = await handleApiRequest(store, 'GET', '/api/v1/merchant/tickets', q(), {}, merchantAuth.headers);
  assert.equal(tktList.status, 200);
  assert.ok(tktList.data.items.some(t => t.id === tktCreate.data.id));

  // 7. Ads VAT Billing Profile + Campaign Clone & Delete
  const vatRes = await handleApiRequest(store, 'PUT', '/api/v1/ads/account', q(), {
    legal_name: 'Hộ Kinh Doanh Phở Gia Truyền Phát Tài',
    tax_code: '3601234567',
    vat_address: '128 Huỳnh Văn Nghệ, Biên Hòa',
    billing_email: 'ketoan@phophattai.vn'
  }, merchantAuth.headers);
  assert.equal(vatRes.status, 200);
  assert.equal(vatRes.data.tax_code, '3601234567');

  const cmpList = await handleApiRequest(store, 'GET', '/api/v1/ads/campaigns', q(), {}, merchantAuth.headers);
  const firstCmp = cmpList.data.items[0];
  const cloned = await handleApiRequest(store, 'POST', `/api/v1/ads/campaigns/${encodeURIComponent(firstCmp.id)}/clone`, q(), {}, merchantAuth.headers);
  assert.equal(cloned.status, 201);
  assert.equal(cloned.data.campaign.status, 'pending_review');

  const delCloned = await handleApiRequest(store, 'DELETE', `/api/v1/ads/campaigns/${encodeURIComponent(cloned.data.campaign.id)}`, q(), {}, merchantAuth.headers);
  assert.equal(delCloned.status, 200);
  assert.equal(delCloned.data.deleted, true);
});

test('Pass 18: Consumer P0 fixes & new APIs (chat name_vi, places radius_m/promos, voucher SVG QR, fridge deduct, health water & custom kcal, recipe comments & unlike)', async () => {
  const store = createInitialStore();
  const userAuth = await login(store, '0912888118');
  const merchantAuth = await login(store, '0900000002');

  // 1. M3 chat/ingredients accepts { name_vi } as sent by MamAiPage
  const ingRes = await handleApiRequest(store, 'POST', '/api/v1/chat/ingredients', q(), {
    items: [{ name_vi: 'Thịt bò' }, { name_vi: 'Bánh phở' }]
  }, userAuth.headers);
  assert.equal(ingRes.status, 200);
  assert.ok(Array.isArray(ingRes.data.suggestions));

  // 2. Nearby places supports radius_m query param + surfaces M6 active promos & rich menu
  const promoUntil = new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  const promoCreate = await handleApiRequest(store, 'POST', '/api/v1/merchant/promotions', q(), {
    place_id: 'PLACE-401',
    type: 'promotion',
    title: 'Giảm 15% cho khách đặt bàn qua app',
    detail: 'Áp dụng khung giờ trưa 11:00–13:30',
    discount_pct: 15,
    valid_until: promoUntil
  }, merchantAuth.headers);
  assert.equal(promoCreate.status, 200);

  const nearbyRes = await handleApiRequest(store, 'GET', '/api/v1/places', q('lat=10.9574&lng=106.8426&radius_m=8000&open_only=false'), {}, userAuth.headers);
  assert.equal(nearbyRes.status, 200);
  assert.equal(nearbyRes.data.center?.radius_m, 8000);

  const p401 = await handleApiRequest(store, 'GET', '/api/v1/places/PLACE-401', q(), {}, userAuth.headers);
  assert.equal(p401.status, 200);
  assert.ok(Array.isArray(p401.data.active_promotions) && p401.data.active_promotions.some(p => p.title.includes('Giảm 15%')));

  // 3. M13 Voucher Wallet returns real scannable qr_svg_data_url & bookings/slots includes is_blackout
  const vList = await handleApiRequest(store, 'GET', '/api/v1/vouchers', q(), {}, userAuth.headers);
  const firstV = vList.data.items[0];
  const vSave = await handleApiRequest(store, 'POST', `/api/v1/vouchers/${encodeURIComponent(firstV.id)}/save`, q(), {}, userAuth.headers);
  assert.ok([200, 201].includes(vSave.status));
  assert.ok(typeof vSave.data.qr_svg_data_url === 'string' && vSave.data.qr_svg_data_url.startsWith('data:image/svg+xml;base64,'));

  const slotRes = await handleApiRequest(store, 'GET', '/api/v1/bookings/slots', q('place_id=PLACE-401&party_size=2'), {}, userAuth.headers);
  assert.equal(slotRes.status, 200);
  assert.equal(typeof slotRes.data.is_blackout, 'boolean');
  assert.ok(Array.isArray(slotRes.data.blackout_dates));

  // 4. M18 Fridge 1-tap deduct after cooking
  const addFridge = await handleApiRequest(store, 'POST', '/api/v1/fridge/inventory', q(), {
    name: 'Thịt bò tái', quantity: 2, unit: 'phần', compartment: 'chill', expires_in_days: 3
  }, userAuth.headers);
  assert.equal(addFridge.status, 201);
  const deductRes = await handleApiRequest(store, 'POST', '/api/v1/fridge/deduct', q(), {
    ingredients: ['Thịt bò']
  }, userAuth.headers);
  assert.equal(deductRes.status, 200);
  assert.ok(deductRes.data.deducted_count >= 1);

  // 5. M19 Custom target_calories_daily persistence + Daily Water Tracker
  const hpPut = await handleApiRequest(store, 'PUT', '/api/v1/health/profile', q(), {
    sex: 'male', age: 29, height_cm: 172, weight_kg: 68, goal: 'maintain', target_calories_daily: 1850
  }, userAuth.headers);
  assert.equal(hpPut.status, 200);
  assert.equal(hpPut.data.target_calories_daily, 1850);

  const wPost = await handleApiRequest(store, 'POST', '/api/v1/health/water', q(), { delta_ml: 500 }, userAuth.headers);
  assert.equal(wPost.status, 200);
  assert.equal(wPost.data.ml, 500);
  const wPost2 = await handleApiRequest(store, 'POST', '/api/v1/health/water', q(), { delta_ml: 250 }, userAuth.headers);
  assert.equal(wPost2.data.ml, 750);

  const np = await handleApiRequest(store, 'GET', '/api/v1/health/nutrition-profile', q(), {}, userAuth.headers);
  assert.equal(np.status, 200);
  assert.equal(np.data.target_calories_daily, 1850);
  assert.equal(np.data.water_today_ml, 750);

  // 6. M20 Recipe comments + Unlike toggle
  const rList = await handleApiRequest(store, 'GET', '/api/v1/community/recipes', q(), {}, userAuth.headers);
  const r0 = rList.data.recipes[0];
  const like1 = await handleApiRequest(store, 'POST', `/api/v1/community/recipes/${encodeURIComponent(r0.id)}/like`, q(), {}, userAuth.headers);
  assert.equal(like1.status, 200);
  assert.equal(like1.data.liked_by_me, true);
  const unlike1 = await handleApiRequest(store, 'DELETE', `/api/v1/community/recipes/${encodeURIComponent(r0.id)}/like`, q(), {}, userAuth.headers);
  assert.equal(unlike1.status, 200);
  assert.equal(unlike1.data.liked_by_me, false);

  const cPost = await handleApiRequest(store, 'POST', `/api/v1/community/recipes/${encodeURIComponent(r0.id)}/comments`, q(), {
    text: 'Nấu thử tối qua cực ngon, mình giảm bớt 1 chút đường cho vừa miệng!'
  }, userAuth.headers);
  assert.equal(cPost.status, 201);
  const cGet = await handleApiRequest(store, 'GET', `/api/v1/community/recipes/${encodeURIComponent(r0.id)}/comments`, q(), {}, userAuth.headers);
  assert.equal(cGet.status, 200);
  assert.ok(cGet.data.items.some(c => c.id === cPost.data.id));
});

test('Pass 20 Full-Stack Upgrades: Saved Places + PDPD, Similar & Pairings (no drinks), Clear-Bought Groceries, M18->M8 Fridge Digest, Memory listFraudLogs & RateLimiter', async () => {
  const store = createInitialStore();
  const userAuth = await login(store, '0900000090');

  // 1. Saved / Favorite Restaurants (M1) + PDPD export inclusion
  const spPost = await handleApiRequest(store, 'POST', '/api/v1/me/saved-places', q(), { place_id: 'PLACE-401' }, userAuth.headers);
  assert.equal(spPost.status, 201);
  assert.equal(spPost.data.saved, true);

  const spPostDup = await handleApiRequest(store, 'POST', '/api/v1/me/saved-places', q(), { place_id: 'PLACE-401' }, userAuth.headers);
  assert.equal(spPostDup.status, 200);
  assert.equal(spPostDup.data.already_saved, true);

  const spList = await handleApiRequest(store, 'GET', '/api/v1/me/saved-places', q(), {}, userAuth.headers);
  assert.equal(spList.status, 200);
  assert.equal(spList.data.total, 1);
  assert.equal(spList.data.items[0].id, 'PLACE-401');

  const exp = await handleApiRequest(store, 'GET', '/api/v1/me/export', q(), {}, userAuth.headers);
  assert.equal(exp.status, 200);
  assert.ok(JSON.stringify(exp.data).includes('PLACE-401'));

  const spDel = await handleApiRequest(store, 'DELETE', '/api/v1/me/saved-places/PLACE-401', q(), {}, userAuth.headers);
  assert.equal(spDel.status, 200);
  const spAfter = await handleApiRequest(store, 'GET', '/api/v1/me/saved-places', q(), {}, userAuth.headers);
  assert.equal(spAfter.data.total, 0);

  // 2. Real Similarity & Complementary Pairings (Rule #4: never include drinks)
  store.dishes.unshift({
    id: 'DISH-DRINK-TEST',
    name: 'Trà Sữa Trân Châu',
    category: 'drink',
    region: 'nam',
    ref_price: 35000,
    allergen_tags: [],
    diet_flags: [],
  });
  const simRes = await handleApiRequest(store, 'GET', '/api/v1/dishes/DISH-101/similar', q(), {}, userAuth.headers);
  assert.equal(simRes.status, 200);
  assert.ok(Array.isArray(simRes.data.items) && simRes.data.items.length > 0);
  assert.ok(simRes.data.items.every(d => d.category !== 'drink' && d.id !== 'DISH-DRINK-TEST'));
  assert.ok(Array.isArray(simRes.data.pairings));
  assert.ok(simRes.data.pairings.every(d => d.category !== 'drink'));

  // 3. Grocery bulk clear-bought (M11)
  const wp = await handleApiRequest(store, 'POST', '/api/v1/meal-plans/weekly', q(), { servings: 2, meals_per_day: 2 }, userAuth.headers);
  assert.ok([200, 201].includes(wp.status));
  const addEx = await handleApiRequest(store, 'POST', '/api/v1/groceries/items', q(), { name: 'Sữa tươi', amount: 2, unit: 'hộp' }, userAuth.headers);
  assert.equal(addEx.status, 201);
  const chkEx = await handleApiRequest(store, 'PATCH', `/api/v1/groceries/items/${encodeURIComponent(addEx.data.id)}`, q(), { checked: true }, userAuth.headers);
  assert.equal(chkEx.status, 200);
  const clr = await handleApiRequest(store, 'POST', '/api/v1/groceries/clear-bought', q(), {}, userAuth.headers);
  assert.equal(clr.status, 200);
  assert.ok(clr.data.cleared_count >= 1);
  assert.ok(!clr.data.items.some(i => i.id === addEx.data.id));

  // 4. M18 expiring fridge item -> M8 daily transactional fridge digest (does not eat meal cap)
  const addExp = await handleApiRequest(store, 'POST', '/api/v1/fridge/inventory', q(), {
    name: 'Cá lóc tươi', quantity: 500, unit: 'g', compartment: 'chill', expires_in_days: 1
  }, userAuth.headers);
  assert.equal(addExp.status, 201);
  const notifs = await handleApiRequest(store, 'GET', '/api/v1/notifications', q(), {}, userAuth.headers);
  assert.equal(notifs.status, 200);
  const fridgeNote = (notifs.data.inbox || []).find(n => n.slot === 'fridge' || n.deeplink === 'fridge');
  assert.ok(fridgeNote, 'Expected M18 -> M8 fridge expiry digest in inbox');
  assert.ok(fridgeNote.body.includes('Cá lóc tươi'));
  assert.equal(notifs.data.sent_today, 0, 'Fridge digest must not consume daily meal-reminder cap');

  // 5. MemoryRepository.listFraudLogs parity & RateLimiter 429 behavior
  const { MemoryRepository } = await import('../src/db/memoryRepository.js');
  const memRepo = new MemoryRepository(store);
  store.fraudLog = [{ campaign_id: 'CAMP-1', fingerprint: 'fp-123', blocked_at: new Date().toISOString() }];
  const fl = await memRepo.listFraudLogs(20);
  assert.equal(fl.total_fraud_blocked, 1);
  assert.equal(fl.logs.length, 1);
  assert.equal(fl.logs[0].fingerprint, 'fp-123');

  const { createRateLimiter } = await import('../src/services/rateLimiter.js');
  const rl = createRateLimiter();
  const fakeReq = { headers: { 'x-forwarded-for': '203.0.113.9' }, socket: { remoteAddress: '127.0.0.1' } };
  let blocked = null;
  for (let i = 0; i < 15; i++) {
    blocked = rl.check('POST', '/api/v1/auth/register', fakeReq, { forceEnable: true, now: 1000000 });
  }
  assert.ok(blocked && blocked.status === 429 && blocked.retryAfterSec >= 1);
});
