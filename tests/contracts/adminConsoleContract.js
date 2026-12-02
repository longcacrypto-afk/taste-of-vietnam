// Khu Quản trị console (src/api/adminConsole.js) — same contract on memory and Postgres.
// Roles (403 for guest/user/owner, 401 anonymous), audit rows for every change, paging,
// allergen lock, lock/unlock, hide/show, demo clean-up in two steps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApiRequest } from '../../src/api/router.js';
import { signToken } from '../../src/services/authService.js';

const CONSOLE_ROUTES = [
  ['GET', 'stats'], ['GET', 'users'], ['POST', 'users/u1/role'], ['POST', 'users/u1/lock'], ['POST', 'users/u1/unlock'],
  ['GET', 'catalog/dishes'], ['GET', 'dishes/DISH-105/allergens'], ['POST', 'dishes/DISH-105/allergens'], ['POST', 'dishes/DISH-105/visibility'],
  ['GET', 'catalog/places'], ['POST', 'places/PLACE-401/visibility'], ['GET', 'claims'], ['POST', 'claims/NOPE/approve'],
  ['POST', 'claims/NOPE/reject'], ['GET', 'demo-data'], ['POST', 'demo-data/purge'], ['GET', 'ads'], ['GET', 'audit-logs']
];

export function consoleContracts(setup, { skip = false } = {}) {
  async function world(t) {
    const ctx = await setup(t);
    const { store, repo } = ctx;
    const mk = (id, role, extra = {}) => repo.createUser({ id, role, guest: role === 'guest', phone: extra.phone || null,
      profile: { ...store.userProfile, display_name: extra.name || id }, created_at: new Date().toISOString() });
    await mk('admin1', 'super_admin', { phone: '+84911111111', name: 'Quản trị Một' });
    await mk('u1', 'consumer', { phone: '+84922222222', name: 'Nguyễn Văn An' });
    await mk('owner1', 'merchant_owner', { phone: '+84933333333', name: 'Chủ quán Ba' });
    await mk('guest1', 'guest');
    for (let i = 0; i < 25; i++) await mk('bulk' + String(i).padStart(2, '0'), 'consumer', { name: 'Người thử ' + i });
    const api = (method, path, who, body = {}, query = '') => handleApiRequest(store, method, '/api/v1/admin/' + path,
      new URLSearchParams(query), body, who ? { authorization: `Bearer ${signToken({ sub: who })}` } : {});
    const audit = async () => (await repo.listAudit(1000)).filter(a => a.action !== 'BOOTSTRAP_SUPER_ADMIN');
    return { ...ctx, api, audit };
  }

  test('admin console: every route is 401 anonymous, 403 for guest/user/owner, allowed for super_admin', { skip }, async t => {
    const { api } = await world(t);
    for (const [method, path] of CONSOLE_ROUTES) {
      assert.equal((await api(method, path, null)).status, 401, `${method} ${path} anon`);
      for (const who of ['guest1', 'u1', 'owner1']) assert.equal((await api(method, path, who, { reason: 'thử quyền' })).status, 403, `${method} ${path} ${who}`);
      const r = await api(method, path, 'admin1', {});
      assert.notEqual(r.status, 403, `${method} ${path} admin got 403 ${JSON.stringify(r.data)}`);
      assert.notEqual(r.status, 401);
    }
  });

  test('admin console: stats are real counts from the store, no sample figure', { skip }, async t => {
    const { api, repo } = await world(t);
    const r = await api('GET', 'stats', 'admin1');
    assert.equal(r.status, 200);
    const users = (await repo.listUsersForAdmin()).filter(u => !u.guest);
    assert.equal(r.data.users.total, users.length);
    assert.equal(r.data.users.by_group.admin + r.data.users.by_group.owner + r.data.users.by_group.user, users.length);
    assert.equal(r.data.places.total, (await repo.listPlaces()).length);
    const dishes = await repo.listDishes();
    assert.equal(r.data.dishes.total + r.data.dishes.drinks, dishes.length);
    const campaigns = await repo.listCampaigns();
    assert.equal(r.data.ads.pending_review, campaigns.filter(c => c.status === 'pending_review').length);
    for (const k of ['mam_chat', 'ai_images', 'bookings', 'order_redirects', 'claims', 'reports']) assert.ok(r.data[k], k);
    assert.equal(typeof r.data.ai_images.today, 'number');
  });

  test('admin console: users search/filter/paging', { skip }, async t => {
    const { api } = await world(t);
    const p1 = await api('GET', 'users', 'admin1', {}, 'limit=10');
    assert.equal(p1.data.total, 28); // 3 named + 25 bulk, guests excluded
    assert.equal(p1.data.users.length, 10);
    const p3 = await api('GET', 'users', 'admin1', {}, 'limit=10&offset=20');
    assert.equal(p3.data.users.length, 8);
    const ids = new Set([...p1.data.users, ...(await api('GET', 'users', 'admin1', {}, 'limit=10&offset=10')).data.users, ...p3.data.users].map(u => u.id));
    assert.equal(ids.size, 28);
    assert.deepEqual((await api('GET', 'users', 'admin1', {}, 'q=van an')).data.users.map(u => u.id), ['u1']);
    assert.deepEqual((await api('GET', 'users', 'admin1', {}, 'q=0922222222')).data.users.map(u => u.id), ['u1']);
    assert.deepEqual((await api('GET', 'users', 'admin1', {}, 'role=owner')).data.users.map(u => u.id), ['owner1']);
    assert.equal((await api('GET', 'users', 'admin1', {}, 'role=nope')).status, 400);
    const one = p1.data.users.find(u => u.id === 'u1') || (await api('GET', 'users', 'admin1', {}, 'q=u1')).data.users[0];
    assert.equal(one.phone_masked, '092****222');
    assert.ok(!('phone' in one));
  });

  test('admin console: role change (user/owner/admin) and lock/unlock are audited', { skip }, async t => {
    const { api, audit, repo } = await world(t);
    assert.equal((await api('POST', 'users/u1/role', 'admin1', { role: 'owner' })).status, 400); // reason required
    const r = await api('POST', 'users/u1/role', 'admin1', { role: 'owner', reason: 'Đã xác minh chủ quán' });
    assert.equal(r.status, 200);
    assert.equal((await repo.getUser('u1')).role, 'merchant_owner');
    assert.equal((await api('POST', 'users/admin1/role', 'admin1', { role: 'user', reason: 'tự hạ quyền' })).status, 409);
    assert.equal((await api('POST', 'users/admin1/lock', 'admin1', { reason: 'tự khóa' })).status, 409);
    assert.equal((await api('POST', 'users/u1/lock', 'admin1', { reason: 'Spam báo cáo' })).status, 200);
    const rows = await audit();
    const actions = rows.map(a => a.action);
    assert.ok(actions.includes('ASSIGN_ROLE') && actions.includes('LOCK_USER'));
    const lock = rows.find(a => a.action === 'LOCK_USER');
    assert.equal(lock.actor_id, 'admin1');
    assert.equal(lock.target, 'u1');
    assert.equal(lock.reason, 'Spam báo cáo');
    assert.ok(lock.timestamp);
    assert.equal((await api('POST', 'users/u1/lock', 'admin1', { reason: 'lần hai' })).status, 409);
    assert.equal((await api('POST', 'users/u1/unlock', 'admin1', { reason: 'Đã xác minh lại' })).status, 200);
    assert.equal((await repo.getUser('u1')).locked_at ?? null, null);
  });

  test('admin console: a locked account gets 403 account_locked on every call', { skip }, async t => {
    const { api, store } = await world(t);
    const me = () => handleApiRequest(store, 'GET', '/api/v1/auth/me', new URLSearchParams(), {}, { authorization: `Bearer ${signToken({ sub: 'u1' })}` });
    assert.equal((await me()).status, 200);
    await api('POST', 'users/u1/lock', 'admin1', { reason: 'Vi phạm điều khoản' });
    const r = await me();
    assert.equal(r.status, 403);
    assert.equal(r.data.code, 'account_locked');
    await api('POST', 'users/u1/unlock', 'admin1', { reason: 'Đã xử lý' });
    assert.equal((await me()).status, 200);
  });

  test('admin console: dishes paging/filter, hide/show removes the dish from consumer reads', { skip }, async t => {
    const { api, store, audit } = await world(t);
    const all = await api('GET', 'catalog/dishes', 'admin1', {}, 'limit=5');
    assert.equal(all.data.dishes.length, Math.min(5, all.data.total));
    const q = await api('GET', 'catalog/dishes', 'admin1', {}, 'q=canh chua');
    assert.ok(q.data.dishes.some(d => d.id === 'DISH-105'));
    assert.ok((await api('GET', 'catalog/dishes', 'admin1', {}, 'allergen=fish')).data.dishes.every(d => d.allergen_tags.includes('fish')));
    const pub = () => handleApiRequest(store, 'GET', '/api/v1/dishes/DISH-105', new URLSearchParams(), {}, {});
    assert.equal((await pub()).status, 200);
    assert.equal((await api('POST', 'dishes/DISH-105/visibility', 'admin1', { hidden: true })).status, 400);
    assert.equal((await api('POST', 'dishes/DISH-105/visibility', 'admin1', { hidden: true, reason: 'Ảnh sai' })).status, 200);
    assert.equal((await pub()).status, 404);
    assert.equal((await api('GET', 'catalog/dishes', 'admin1', {}, 'visibility=hidden')).data.dishes.map(d => d.id).join(), 'DISH-105');
    assert.equal((await api('POST', 'dishes/DISH-105/visibility', 'admin1', { hidden: false, reason: 'Đã sửa ảnh' })).status, 200);
    assert.equal((await pub()).status, 200);
    const acts = (await audit()).map(a => a.action);
    assert.ok(acts.includes('HIDE_DISH') && acts.includes('SHOW_DISH'));
  });

  test('admin console: allergen tags — inferred tags cannot be removed (reason shown), adding works and is audited', { skip }, async t => {
    const { api, audit } = await world(t);
    const view = await api('GET', 'dishes/DISH-105/allergens', 'admin1');
    assert.ok(view.data.dish.locked.includes('fish'));
    assert.ok(view.data.dish.because.fish.length > 0);
    const blocked = await api('POST', 'dishes/DISH-105/allergens', 'admin1', { allergen_tags: [], reason: 'Bỏ thử nhãn cá' });
    assert.equal(blocked.status, 422);
    assert.equal(blocked.data.code, 'allergen_locked');
    assert.match(blocked.data.error, /Cá/);
    assert.equal(blocked.data.blocked[0].tag, 'fish');
    assert.equal((await api('POST', 'dishes/DISH-105/allergens', 'admin1', { allergen_tags: ['fish', 'nope'], reason: 'nhãn lạ' })).status, 400);
    const add = await api('POST', 'dishes/DISH-105/allergens', 'admin1', { allergen_tags: ['fish', 'soy'], reason: 'Công thức có nước tương' });
    assert.equal(add.status, 200);
    assert.deepEqual(add.data.added, ['soy']);
    assert.equal(add.data.audit.missing_count, 0);
    assert.ok(add.data.audit.checked > 0);
    const filtered = await api('GET', 'catalog/dishes', 'admin1', {}, 'allergen=soy&q=canh chua ca loc');
    assert.ok(filtered.data.dishes.some(d => d.id === 'DISH-105'));
    const row = (await audit()).find(a => a.action === 'UPDATE_DISH_ALLERGENS');
    assert.equal(row.target, 'DISH-105');
    assert.ok(row.after.allergen_tags.includes('soy'));
  });

  test('admin console: places paging/filter + hide/show (hidden place leaves the public list)', { skip }, async t => {
    const { api, store } = await world(t);
    const list = await api('GET', 'catalog/places', 'admin1', {}, 'limit=3');
    assert.equal(list.data.places.length, 3);
    assert.ok(list.data.total >= 3);
    assert.ok((await api('GET', 'catalog/places', 'admin1', {}, 'q=pho gia truyen')).data.places.some(p => p.id === 'PLACE-401'));
    const pub = async () => (await handleApiRequest(store, 'GET', '/api/v1/places', new URLSearchParams('scope=all&limit=100'), {}, {})).data;
    const has = d => JSON.stringify(d).includes('PLACE-401');
    assert.ok(has(await pub()));
    assert.equal((await api('POST', 'places/PLACE-401/visibility', 'admin1', { hidden: true, reason: 'Quán đổi chủ, chờ xác minh' })).status, 200);
    assert.ok(!has(await pub()));
    assert.equal((await api('GET', 'catalog/places', 'admin1', {}, 'status=hidden')).data.places.map(p => p.id).join(), 'PLACE-401');
    assert.equal((await api('POST', 'places/PLACE-401/visibility', 'admin1', { hidden: false, reason: 'Đã xác minh lại' })).status, 200);
    assert.ok(has(await pub()));
  });

  test('admin console: demo clean-up needs both steps (token + typed phrase) and is audited', { skip }, async t => {
    const { api, repo, audit } = await world(t);
    const info = await api('GET', 'demo-data', 'admin1');
    assert.equal(info.status, 200);
    assert.equal(info.data.confirm_text, 'XÓA DỮ LIỆU DEMO');
    assert.equal((await api('POST', 'demo-data/purge', 'admin1', { confirm_text: 'XÓA DỮ LIỆU DEMO', reason: 'Nạp dữ liệu thật' })).status, 409);
    assert.equal((await api('POST', 'demo-data/purge', 'admin1', { confirm_token: info.data.confirm_token, confirm_text: 'xoa', reason: 'Nạp dữ liệu thật' })).status, 400);
    const r = await api('POST', 'demo-data/purge', 'admin1', { confirm_token: info.data.confirm_token, confirm_text: 'XÓA DỮ LIỆU DEMO', reason: 'Nạp dữ liệu thật' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(await repo.demoDataCounts(), { place_dishes: 0, dishes: 0, module_records: 0 });
    const row = (await audit()).find(a => a.action === 'PURGE_DEMO_DATA');
    assert.equal(row.actor_id, 'admin1');
    assert.equal(row.reason, 'Nạp dữ liệu thật');
    // a token issued to someone else is refused
    await repo.createUser({ id: 'admin2', role: 'super_admin', guest: false, phone: '+84944444444', profile: {} });
    const other = await api('GET', 'demo-data', 'admin2');
    assert.equal((await api('POST', 'demo-data/purge', 'admin1', { confirm_token: other.data.confirm_token, confirm_text: 'XÓA DỮ LIỆU DEMO', reason: 'Nạp dữ liệu thật' })).status, 409);
  });

  test('admin console: audit log pages with limit/offset', { skip }, async t => {
    const { api } = await world(t);
    for (let i = 0; i < 6; i++) await api('POST', 'dishes/DISH-101/visibility', 'admin1', { hidden: i % 2 === 0, reason: 'lần ' + i });
    const a = await api('GET', 'audit-logs', 'admin1', {}, 'limit=4&action=HIDE_DISH');
    assert.equal(a.data.total, 3);
    const p1 = await api('GET', 'audit-logs', 'admin1', {}, 'limit=4');
    const p2 = await api('GET', 'audit-logs', 'admin1', {}, 'limit=4&offset=4');
    assert.equal(p1.data.logs.length, 4);
    assert.ok(p2.data.logs.length >= 2);
    assert.ok(!p2.data.logs.some(l => p1.data.logs.some(x => x.id === l.id)));
  });

  test('admin console: ads keep the "Tài trợ" pre-checks and page only when asked', { skip }, async t => {
    const { api } = await world(t);
    const all = await api('GET', 'ads', 'admin1');
    assert.equal(all.status, 200);
    assert.equal(all.data.items.length, all.data.total);
    assert.equal(all.data.serving_rules.max_sponsored_ratio, '1/3');
    const p = await api('GET', 'ads', 'admin1', {}, 'limit=2');
    assert.equal(p.data.items.length, Math.min(2, all.data.total));
    assert.equal(p.data.total, all.data.total);
  });

  test('admin console: merchant claim approve/reject through /admin/claims is audited', { skip }, async t => {
    const { api, store, audit } = await world(t);
    const owner = (method, path, body = {}) => handleApiRequest(store, method, '/api/v1/merchant' + path, new URLSearchParams(), body,
      { authorization: `Bearer ${signToken({ sub: 'owner1' })}` });
    const c = await owner('POST', '/claim', { place_id: 'PLACE-402', note: 'Tôi là chủ quán', evidence: { contact_name: 'Chủ quán thử', place_phone: '02513999222' } });
    assert.equal(c.status, 201, JSON.stringify(c.data));
    const list = await api('GET', 'claims', 'admin1', {}, 'limit=5');
    assert.equal(list.status, 200);
    assert.ok(list.data.claims.some(x => x.id === c.data.id));
    assert.equal((await api('POST', `claims/${c.data.id}/approve`, 'admin1', {})).status, 400); // reason required
    const ok = await api('POST', `claims/${c.data.id}/approve`, 'admin1', { reason: 'Đã gọi xác minh' });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal(ok.data.claim.status, 'approved');
    assert.equal((await api('POST', `claims/${c.data.id}/reject`, 'admin1', { reason: 'lần hai' })).status, 409);
    const row = (await audit()).find(a => a.action === 'APPROVE_CLAIM');
    assert.equal(row.target, c.data.id);
    assert.equal(row.reason, 'Đã gọi xác minh');
  });
}
