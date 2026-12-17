import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { attachLocalFilePersistence } from '../src/db/localFileStore.js';
import { MemoryRepository } from '../src/db/memoryRepository.js';
import { resetLoginRateLimiter } from '../src/services/authService.js';
import { requestPasswordReset, completePasswordReset } from '../src/services/passwordReset.js';
import { readMediaBinary } from '../src/services/mediaStore.js';
import { getRepository } from '../src/db/repository.js';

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

test('real auth: login brute-force rate limiter returns 429 after 10 failures', async () => {
  resetLoginRateLimiter();
  const store = createInitialStore();
  await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Rate Limit User',
    email: 'rl@tasteofvn.vn',
    password: 'RealPassword#2026'
  });

  for (let i = 0; i < 10; i++) {
    const r = await req(store, 'POST', '/api/v1/auth/login/password', {
      identifier: 'rl@tasteofvn.vn',
      password: 'WrongPassword!'
    });
    assert.equal(r.status, 401);
  }
  const blocked = await req(store, 'POST', '/api/v1/auth/login/password', {
    identifier: 'rl@tasteofvn.vn',
    password: 'RealPassword#2026'
  });
  assert.equal(blocked.status, 429);
  assert.ok(blocked.data.retry_after_s > 0);
  resetLoginRateLimiter();
});

test('real auth: PATCH /auth/me links VN phone, enforces uniqueness (409) & allows login via linked phone', async () => {
  const store = createInitialStore();
  const u1 = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Email Only User',
    email: 'emailonly@tasteofvn.vn',
    password: 'Password#2026'
  });
  assert.equal(u1.status, 201);

  const u2 = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Phone Taken User',
    phone: '0988777666',
    password: 'Password#2026'
  });
  assert.equal(u2.status, 201);

  // Duplicate phone -> 409
  const dup = await req(store, 'PATCH', '/api/v1/auth/me', { phone: '0988777666' }, u1.data.access_token);
  assert.equal(dup.status, 409);

  // Removing both email & phone -> 400
  const empty = await req(store, 'PATCH', '/api/v1/auth/me', { email: '', phone: '' }, u1.data.access_token);
  assert.equal(empty.status, 400);

  // Valid phone link -> 200 & can log in using new phone
  const linked = await req(store, 'PATCH', '/api/v1/auth/me', { phone: '0911222333' }, u1.data.access_token);
  assert.equal(linked.status, 200);
  assert.equal(linked.data.phone, '+84911222333');

  const phoneLogin = await req(store, 'POST', '/api/v1/auth/login/password', {
    identifier: '0911222333',
    password: 'Password#2026'
  });
  assert.equal(phoneLogin.status, 200);
});

test('admin media upload & create-user: validates real PNG magic bytes, serves binary & provisions staff account', async () => {
  const store = createInitialStore();
  const admin = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Super Admin',
    email: 'super@tasteofvn.vn',
    password: 'SuperPassword#2026',
    account_type: 'admin'
  });
  const tok = admin.data.access_token;

  // Rejects SVG/XSS payload masquerading as image
  const svgB64 = Buffer.from('<svg onload=alert(1)></svg>').toString('base64');
  const badMedia = await req(store, 'POST', '/api/v1/admin/media/upload', {
    data_url: `data:image/png;base64,${svgB64}`,
    filename: 'evil.svg'
  }, tok);
  assert.equal(badMedia.status, 400);

  // Accepts real 1x1 PNG magic bytes
  const png1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const okMedia = await req(store, 'POST', '/api/v1/admin/media/upload', {
    data_url: `data:image/png;base64,${png1x1.toString('base64')}`,
    filename: 'pho-bo.png'
  }, tok);
  assert.equal(okMedia.status, 201);
  assert.match(okMedia.data.url, /^\/api\/v1\/media\/MED-[A-F0-9]{10}$/);

  const served = await readMediaBinary(getRepository(store), okMedia.data.id);
  assert.ok(served);
  assert.equal(served.mime_type, 'image/png');
  assert.equal(Buffer.compare(served.buffer, png1x1), 0);

  // Provision real content_moderator user via POST /api/v1/admin/users
  const staff = await req(store, 'POST', '/api/v1/admin/users', {
    name: 'Biên tập viên Mai',
    email: 'mai@tasteofvn.vn',
    role: 'content_moderator',
    reason: 'Cấp tài khoản biên tập món ăn'
  }, tok);
  assert.equal(staff.status, 201);
  assert.equal(staff.data.user.role, 'content_moderator');
  assert.ok(staff.data.temporary_password.length >= 8);

  const staffLogin = await req(store, 'POST', '/api/v1/auth/login/password', {
    identifier: 'mai@tasteofvn.vn',
    password: staff.data.temporary_password
  });
  assert.equal(staffLogin.status, 200);
  assert.equal(staffLogin.data.role, 'content_moderator');

  // List & delete media via Admin Media Gallery API
  const listM = await req(store, 'GET', '/api/v1/admin/media', {}, tok);
  assert.equal(listM.status, 200);
  assert.ok(listM.data.items.some(i => i.id === okMedia.data.id));

  const delM = await req(store, 'DELETE', `/api/v1/admin/media/${okMedia.data.id}`, {}, tok);
  assert.equal(delM.status, 200);
  assert.equal(await readMediaBinary(getRepository(store), okMedia.data.id), null);
});

test('real auth: forgot/reset password with Resend email sends 6-digit code, revokes old tokens & never leaks token', async () => {
  const store = createInitialStore();
  const reg = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Minh Khôi',
    email: 'khoi@tasteofvn.vn',
    password: 'InitialPassword#1'
  });
  assert.equal(reg.status, 201);
  const oldTok = reg.data.access_token;

  let sentCode = null;
  const mockFetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    const m = String(body.subject || '').match(/(\d{6})/);
    sentCode = m?.[1] || null;
    return { ok: true, status: 200, text: async () => '{"id":"re_123"}' };
  };

  const repo = getRepository(store);
  const forgotRes = await requestPasswordReset(repo, { email: 'khoi@tasteofvn.vn' }, {
    env: { NODE_ENV: 'production', RESEND_API_KEY: 're_test_key' },
    fetchImpl: mockFetch
  });
  assert.equal(forgotRes.status, 200);
  assert.equal(forgotRes.data.email_delivery, true);
  assert.equal(forgotRes.data.code, undefined); // Never leaked in response
  assert.match(sentCode, /^\d{6}$/);

  const badReset = await completePasswordReset(repo, { email: 'khoi@tasteofvn.vn', code: '000000', new_password: 'NewPassword#2026' });
  assert.equal(badReset.status, 400);

  const okReset = await completePasswordReset(repo, { email: 'khoi@tasteofvn.vn', code: sentCode, new_password: 'NewPassword#2026' });
  assert.equal(okReset.status, 200);
  assert.equal(okReset.data.reset, true);

  // Old JWT revoked immediately
  assert.equal((await req(store, 'GET', '/api/v1/auth/me', {}, oldTok)).status, 401);

  // New password logs in cleanly
  const loginNew = await req(store, 'POST', '/api/v1/auth/login/password', {
    identifier: 'khoi@tasteofvn.vn',
    password: 'NewPassword#2026'
  });
  assert.equal(loginNew.status, 200);
});

test('admin system health, safe JSON backup & idempotent starter Vietnamese catalog importer', async () => {
  const store = createInitialStore();
  const admin = await req(store, 'POST', '/api/v1/auth/register', {
    name: 'Root Admin',
    email: 'sysadmin@tasteofvn.vn',
    password: 'SysAdminPassword#2026',
    account_type: 'admin'
  });
  const tok = admin.data.access_token;

  const h = await req(store, 'GET', '/api/v1/admin/system/health', {}, tok);
  assert.equal(h.status, 200);
  assert.equal(h.data.security.password_scrypt, true);
  assert.equal(h.data.security.login_rate_limit, true);
  assert.ok(h.data.counts.users_real >= 1);

  const bak = await req(store, 'GET', '/api/v1/admin/system/backup', {}, tok);
  assert.equal(bak.status, 200);
  assert.equal(bak.data.format_version, 'tov-backup-v1');
  assert.ok(!JSON.stringify(bak.data).includes('password_hash'), 'Backup must never include password hashes');

  const imp1 = await req(store, 'POST', '/api/v1/admin/catalog/import-starter', { limit: 10 }, tok);
  assert.equal(imp1.status, 200);
  assert.equal(imp1.data.imported, 10);
  // Every imported dish is real (not demo) & published
  const sample = await req(store, 'GET', `/api/v1/dishes/${imp1.data.items[0].id}`);
  assert.equal(sample.status, 200);
  assert.notEqual(sample.data.is_demo, true);
  assert.equal(sample.data.safety_status, 'approved');
});
