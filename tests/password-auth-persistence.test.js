import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { attachLocalFilePersistence } from '../src/db/localFileStore.js';
import { MemoryRepository } from '../src/db/memoryRepository.js';

function req(store, method, urlPath, body = {}, token = null) {
  const url = new URL('http://localhost' + urlPath);
  const headers = token ? { authorization: 'Bearer ' + token } : {};
  return handleApiRequest(store, method, url.pathname, url.searchParams, body, headers);
}

test('real auth: register, duplicate check, login, change password & logout revoke session', async () => {
  const store = createInitialStore();

  // Weak password rejected
  const weak = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Nguyễn Minh',
    email: 'minh@tasteofvn.vn',
    password: '123'
  });
  assert.equal(weak.status, 400);

  // Valid registration
  const reg = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Nguyễn Minh',
    email: 'Minh@TasteOfVN.vn',
    phone: '0912345678',
    password: 'StrongPassword#2026'
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.registered, true);
  assert.equal(reg.data.role, 'user');
  assert.equal(reg.data.email, 'minh@tasteofvn.vn');
  assert.equal(reg.data.phone, '+84912345678');
  assert.ok(reg.data.access_token);
  assert.ok(reg.data.session_id);

  // Duplicate email & duplicate phone rejected with 409
  const dupEmail = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Người khác',
    email: 'minh@tasteofvn.vn',
    password: 'StrongPassword#2026'
  });
  assert.equal(dupEmail.status, 409);

  const dupPhone = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Người khác',
    phone: '0912345678',
    password: 'StrongPassword#2026'
  });
  assert.equal(dupPhone.status, 409);

  // Login by email AND by phone both work; wrong password returns 401
  const badLogin = await req(store, 'POST', '/api/v1/auth/login/password', {
    identifier: 'minh@tasteofvn.vn',
    password: 'WrongPassword!'
  });
  assert.equal(badLogin.status, 401);

  const okEmail = await req(store, 'POST', '/api/v1/auth/login', {
    identifier: 'minh@tasteofvn.vn',
    password: 'StrongPassword#2026'
  });
  assert.equal(okEmail.status, 200);
  assert.equal(okEmail.data.authenticated, true);

  const okPhone = await req(store, 'POST', '/api/v1/auth/login/password', {
    identifier: '0912345678',
    password: 'StrongPassword#2026'
  });
  assert.equal(okPhone.status, 200);

  // /auth/me shows real account info
  const me = await req(store, 'GET', '/api/v1/auth/me', {}, okPhone.data.access_token);
  assert.equal(me.status, 200);
  assert.equal(me.data.guest, false);
  assert.equal(me.data.email, 'minh@tasteofvn.vn');
  assert.equal(me.data.has_password, true);

  // Change password -> old password fails, new password succeeds
  const ch = await req(store, 'POST', '/api/v1/auth/change-password', {
    current_password: 'StrongPassword#2026',
    new_password: 'EvenStronger#2026'
  }, okPhone.data.access_token);
  assert.equal(ch.status, 200);

  const oldFail = await req(store, 'POST', '/api/v1/auth/login/password', {
    identifier: 'minh@tasteofvn.vn',
    password: 'StrongPassword#2026'
  });
  assert.equal(oldFail.status, 401);

  const newOk = await req(store, 'POST', '/api/v1/auth/login/password', {
    identifier: 'minh@tasteofvn.vn',
    password: 'EvenStronger#2026'
  });
  assert.equal(newOk.status, 200);

  // Logout immediately revokes this device session token
  const out = await req(store, 'POST', '/api/v1/auth/logout', {}, newOk.data.access_token);
  assert.equal(out.status, 200);
  const afterOut = await req(store, 'GET', '/api/v1/auth/me', {}, newOk.data.access_token);
  assert.equal(afterOut.status, 401);
});

test('real auth: guest allergies & saved dishes migrate seamlessly on registration', async () => {
  const store = createInitialStore();
  const g = await req(store, 'POST', '/api/v1/auth/guest', {});
  const gTok = g.data.access_token;

  await req(store, 'PUT', '/api/v1/me/profile', { hard_allergies: ['peanut'] }, gTok);
  const saveRes = await req(store, 'POST', '/api/v1/me/collections', { dish_id: 'DISH-101' }, gTok);
  assert.equal(saveRes.status, 200);

  const reg = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Lan Anh',
    email: 'lananh@tasteofvn.vn',
    password: 'MySecretPassword9'
  }, gTok);
  assert.equal(reg.status, 201);
  const tok = reg.data.access_token;

  const prof = await req(store, 'GET', '/api/v1/me/profile', {}, tok);
  assert.equal(prof.status, 200);
  assert.equal(prof.data.name, 'Lan Anh');
  assert.ok(prof.data.hard_allergies.includes('peanut'));

  const cols = await req(store, 'GET', '/api/v1/me/collections', {}, tok);
  assert.equal(cols.status, 200);
  assert.ok(cols.data.collections.some(c => c.dish_ids.includes('DISH-101')));
});

test('real auth: first super_admin setup allowed only once; second admin registration strictly forbidden (403)', async () => {
  const store = createInitialStore();
  const cfg1 = await req(store, 'GET', '/api/v1/auth/config');
  assert.equal(cfg1.status, 200);
  assert.equal(cfg1.data.has_super_admin, false);

  const firstAdmin = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Chủ dự án',
    email: 'founder@tasteofvn.vn',
    password: 'FounderPassword#1'
  });
  assert.equal(firstAdmin.data.role, 'user'); // normal user doesn't take admin slot

  const realAdmin = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Super Admin Thật',
    email: 'admin@tasteofvn.vn',
    password: 'AdminPassword#2026',
    account_type: 'admin'
  });
  assert.equal(realAdmin.status, 201);
  assert.equal(realAdmin.data.role, 'super_admin');

  const cfg2 = await req(store, 'GET', '/api/v1/auth/config');
  assert.equal(cfg2.data.has_super_admin, true);

  // Second caller trying to register as admin MUST get 403!
  const attacker = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Attacker',
    email: 'evil@attacker.com',
    password: 'EvilPassword#2026',
    account_type: 'admin'
  });
  assert.equal(attacker.status, 403);
});

test('local persistent DB: registered user + password survives simulated server restart', async () => {
  const tmpFile = path.join(os.tmpdir(), `tov-persist-test-${Date.now()}.json`);
  try {
    // Boot #1: register real user & flush to disk
    const store1 = createInitialStore();
    store1.repo = attachLocalFilePersistence(store1, new MemoryRepository(store1), tmpFile, () => {});
    const reg = await req(store1, 'POST', '/api/v1/auth/register', {
      name: 'Trần Bảo',
      email: 'bao@tasteofvn.vn',
      password: 'PersistPassword#99'
    });
    assert.equal(reg.status, 201);
    store1.repo.flushNow();

    // Boot #2: brand-new store hydrated from disk -> login STILL works!
    const store2 = createInitialStore();
    store2.repo = attachLocalFilePersistence(store2, new MemoryRepository(store2), tmpFile, () => {});
    const loginRes = await req(store2, 'POST', '/api/v1/auth/login/password', {
      identifier: 'bao@tasteofvn.vn',
      password: 'PersistPassword#99'
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.authenticated, true);
    assert.equal(loginRes.data.user.name, 'Trần Bảo');
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

test('admin RBAC: reset-password issues temporary password, revokes old tokens & logs RESET_USER_PASSWORD', async () => {
  const store = createInitialStore();
  // Create first super_admin & a normal user
  const admin = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Admin Chính',
    email: 'root@tasteofvn.vn',
    password: 'RootPassword#2026',
    account_type: 'admin'
  });
  assert.equal(admin.status, 201);

  const member = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Khách Quên MK',
    email: 'forgot@tasteofvn.vn',
    password: 'OldPassword#2026'
  });
  assert.equal(member.status, 201);
  const oldTok = member.data.access_token;

  // Fetch user ID from /auth/me
  const meBefore = await req(store, 'GET', '/api/v1/auth/me', {}, oldTok);
  assert.equal(meBefore.status, 200);
  const userId = meBefore.data.id;

  // Admin resets password
  const rst = await req(store, 'POST', `/api/v1/admin/users/${userId}/reset-password`, {
    reason: 'Người dùng yêu cầu cấp lại mật khẩu'
  }, admin.data.access_token);
  assert.equal(rst.status, 200);
  assert.ok(rst.data.temporary_password && rst.data.temporary_password.length >= 8);

  // Old token is revoked immediately (sessions_valid_after updated)
  const meAfter = await req(store, 'GET', '/api/v1/auth/me', {}, oldTok);
  assert.equal(meAfter.status, 401);

  // Old password fails; new temporary password succeeds
  const oldLogin = await req(store, 'POST', '/api/v1/auth/login/password', {
    identifier: 'forgot@tasteofvn.vn',
    password: 'OldPassword#2026'
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await req(store, 'POST', '/api/v1/auth/login/password', {
    identifier: 'forgot@tasteofvn.vn',
    password: rst.data.temporary_password
  });
  assert.equal(newLogin.status, 200);

  // Audit log recorded RESET_USER_PASSWORD
  const audit = await req(store, 'GET', '/api/v1/admin/audit-logs?action=RESET_USER_PASSWORD', {}, admin.data.access_token);
  assert.equal(audit.status, 200);
  assert.ok(audit.data.items.some(a => a.target === userId));
});
