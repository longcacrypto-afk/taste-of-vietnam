// =============================================================================
// AUTH: phone OTP + HMAC-signed expiring tokens, per-user profiles.
// Accounts and OTP challenges are stored through the repository
// (src/db/repository.js): PostgreSQL in production, memory in tests/dev.
// Tokens survive a restart only when JWT_SECRET is set.
// =============================================================================

import crypto from 'node:crypto';
import { defaultProfile } from './profileService.js';

const OTP_TTL_MS = 5 * 60 * 1000;      // code valid 5 minutes
const OTP_RESEND_MS = 30 * 1000;       // at most one code per phone every 30 s
const OTP_MAX_ATTEMPTS = 5;            // wrong codes before the challenge is burned
const TOKEN_TTL_S = 7 * 24 * 3600;     // 7 days

let ephemeralSecret = null;
let warnedSecret = false;

/** JWT_SECRET from env; otherwise a random per-boot secret (tokens die on restart). */
export function getJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  if (!warnedSecret) {
    warnedSecret = true;
    console.warn('⚠️  JWT_SECRET not set — using a random secret for this process. All tokens are invalid after a restart. Set JWT_SECRET in production.');
  }
  return ephemeralSecret;
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');

/** HS256 JWT. */
export function signToken(claims, ttlSeconds = TOKEN_TTL_S) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ ...claims, iat: now, iat_ms: Date.now(), exp: now + ttlSeconds }));
  const sig = crypto.createHmac('sha256', getJwtSecret()).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

/** Returns the claims, or null when the token is malformed, forged or expired. */
export function verifyToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  try {
    const h = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
    if (h.alg !== 'HS256') return null;
    const expected = Buffer.from(crypto.createHmac('sha256', getJwtSecret()).update(`${header}.${payload}`).digest('base64url'));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!claims.exp || claims.exp < Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}

/** Vietnamese mobile number -> +84XXXXXXXXX, or null when invalid. */
export function normalizePhone(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let p = String(raw).replace(/[\s.\-()]/g, '');
  if (p.startsWith('+84')) p = p.slice(3);
  else if (p.startsWith('84') && p.length === 11) p = p.slice(2);
  else if (p.startsWith('0')) p = p.slice(1);
  if (!/^[35789]\d{8}$/.test(p)) return null;
  return `+84${p}`;
}

function phoneList(envName) {
  return (process.env[envName] || '').split(',').map(s => normalizePhone(s.trim())).filter(Boolean);
}

/** Role from env: ADMIN_PHONES / MERCHANT_PHONES (comma-separated). Default 'user'. */
export function roleForPhone(phone) {
  // ADMIN_PHONES bootstraps the first super_admin after identity verification, never on every login.
  if (phoneList('MERCHANT_PHONES').includes(phone)) return 'merchant';
  return 'user';
}

function hashCode(phone, code) {
  return crypto.createHmac('sha256', getJwtSecret()).update(`otp:${phone}:${code}`).digest('hex');
}

function smsConfigured() {
  return Boolean(process.env.SMS_API_KEY && process.env.SMS_SECRET_KEY);
}

/**
 * Send the OTP by SMS through eSMS.vn (SMS_API_KEY / SMS_SECRET_KEY / SMS_BRANDNAME).
 * Untested against the live provider: no keys were available when this was written.
 */
async function sendOtpSms(phone, code) {
  const res = await fetch('https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ApiKey: process.env.SMS_API_KEY,
      SecretKey: process.env.SMS_SECRET_KEY,
      Phone: '0' + phone.slice(3),
      Content: `${code} la ma xac thuc Hom Nay An Gi cua ban. Ma het han sau 5 phut.`,
      Brandname: process.env.SMS_BRANDNAME || undefined,
      SmsType: process.env.SMS_BRANDNAME ? '2' : '8',
      IsUnicode: '0'
    }),
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || String(data.CodeResult) !== '100') {
    throw new Error(`SMS provider error ${res.status} ${data.CodeResult || ''} ${data.ErrorMessage || ''}`.trim());
  }
}

/** POST /auth/otp/request. Dev mode (NODE_ENV !== 'production', no SMS keys) or OTP_SANDBOX=true logs and returns the code. */
export async function requestOtp(repo, rawPhone) {
  const phone = normalizePhone(rawPhone);
  if (!phone) return { status: 400, data: { error: 'Số điện thoại không hợp lệ' } };
  const isProd = process.env.NODE_ENV === 'production';
  const otpSandbox = String(process.env.OTP_SANDBOX || '').trim().toLowerCase() === 'true';
  if (isProd && !smsConfigured() && !otpSandbox) {
    return { status: 503, data: { error: 'Đăng nhập bằng SMS chưa được cấu hình (SMS_API_KEY / SMS_SECRET_KEY).' } };
  }
  const now = Date.now();
  const prev = await repo.getOtp(phone);
  if (prev && now - prev.created_at < OTP_RESEND_MS) {
    return { status: 429, data: { error: 'Vui lòng đợi trước khi gửi lại mã', retry_after_s: Math.ceil((OTP_RESEND_MS - (now - prev.created_at)) / 1000) } };
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await repo.putOtp(phone, { hash: hashCode(phone, code), created_at: now, expires_at: now + OTP_TTL_MS, attempts: 0 });

  const data = { otp_sent: true, phone, expires_in_s: OTP_TTL_MS / 1000 };
  if (smsConfigured()) {
    try {
      await sendOtpSms(phone, code);
      data.channel = 'sms';
    } catch (err) {
      await repo.deleteOtp(phone);
      console.error('❌ OTP SMS failed:', err.message);
      return { status: 502, data: { error: 'Không gửi được SMS, vui lòng thử lại sau' } };
    }
  } else {
    // Dev mode or explicit OTP_SANDBOX=true (production without SMS keys and without OTP_SANDBOX returned 503 above)
    console.log(`🔐 [${otpSandbox ? 'SANDBOX' : 'DEV'} OTP] ${phone}: ${code}`);
    data.channel = otpSandbox ? 'sandbox' : 'dev';
    data.sandbox = true;
    data.dev_code = code;
  }
  return { status: 200, data };
}

function newProfile(template, id, { name, phone }) {
  return defaultProfile(id, name, phone);
}

async function createUser(repo, template, { phone = null, role = 'user', guest = false }) {
  const id = `${guest ? 'gst' : 'usr'}-${crypto.randomBytes(8).toString('hex')}`;
  const user = await repo.createUser({
    id,
    role,
    phone,
    guest,
    created_at: new Date().toISOString(),
    profile: newProfile(template, id, { name: guest ? 'Khách trải nghiệm' : 'Bạn mới', phone }),
    savedCollections: [{ id: 'col-1', name: 'Món yêu thích', dish_ids: [] }]
  });
  if (guest) await repo.pruneGuests();
  return user;
}

function issue(user) {
  return signToken({ sub: user.id, role: user.role });
}

/** POST /auth/otp/verify -> { access_token, user }. `template` = default profile for new accounts. */
export async function verifyOtp(repo, rawPhone, rawCode, template = {}) {
  const phone = normalizePhone(rawPhone);
  const code = String(rawCode ?? '').trim();
  if (!phone || !/^\d{6}$/.test(code)) return { status: 400, data: { verified: false, error: 'Thiếu số điện thoại hoặc mã 6 số' } };
  const ch = await repo.getOtp(phone);
  if (!ch || ch.expires_at < Date.now()) {
    if (ch) await repo.deleteOtp(phone);
    return { status: 401, data: { verified: false, error: 'Mã đã hết hạn hoặc chưa được gửi' } };
  }
  if (ch.attempts >= OTP_MAX_ATTEMPTS) {
    await repo.deleteOtp(phone);
    return { status: 429, data: { verified: false, error: 'Nhập sai quá nhiều lần, vui lòng yêu cầu mã mới' } };
  }
  const ok = crypto.timingSafeEqual(Buffer.from(ch.hash), Buffer.from(hashCode(phone, code)));
  if (!ok) {
    const attempts = ch.attempts + 1;
    if (attempts >= OTP_MAX_ATTEMPTS) await repo.deleteOtp(phone);
    else await repo.setOtpAttempts(phone, attempts);
    return { status: 401, data: { verified: false, error: 'Mã không đúng', attempts_left: Math.max(0, OTP_MAX_ATTEMPTS - attempts) } };
  }
  await repo.deleteOtp(phone);

  let user = await repo.findUserByPhone(phone);
  const role = roleForPhone(phone);
  if (!user) user = await createUser(repo, template, { phone, role });
  if (phoneList('ADMIN_PHONES').includes(phone)) {
    await repo.bootstrapSuperAdmin(user.id);
    user = await repo.getUser(user.id);
  }
  return { status: 200, data: { verified: true, access_token: issue(user), token_type: 'Bearer', expires_in_s: TOKEN_TTL_S, role: user.role, user: user.profile } };
}

/** POST /auth/guest -> a guest account with its own profile and a token. */
export async function createGuest(repo, template = {}) {
  const user = await createUser(repo, template, { guest: true, role: 'guest' });
  return { status: 200, data: { guest_mode: true, guest_id: user.id, access_token: issue(user), token_type: 'Bearer', expires_in_s: TOKEN_TTL_S, role: 'guest', profile: user.profile } };
}

/** Resolve the user from `Authorization: Bearer <token>`; null if absent/invalid/deleted. */
export async function authenticate(repo, headers = {}) {
  return (await authenticateWithClaims(repo, headers)).user;
}
/** Same as authenticate, plus the verified token claims (sid = device session, accountSessions.js). */
export async function authenticateWithClaims(repo, headers = {}) {
  const raw = headers.authorization || headers.Authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(String(raw));
  if (!m) return { user: null, claims: null };
  const claims = verifyToken(m[1].trim());
  if (!claims) return { user: null, claims: null };
  return { user: await userForClaims(repo, claims), claims };
}
async function userForClaims(repo, claims) {
  const user = await repo.getUser(claims.sub);
  // profile2: "Đăng xuất mọi thiết bị khác" — tokens issued before the mark are refused.
  const mark = Number(user?.profile?.sessions_valid_after); // ms
  const issued = Number.isFinite(Number(claims.iat_ms)) ? Number(claims.iat_ms) : Number(claims.iat) * 1000;
  if (user && Number.isFinite(mark) && mark > 0 && !(issued >= mark)) return null;
  return user;
}

/** POST /me/sessions/revoke-others: every token issued before now stops working; this device gets a new one. */
export async function revokeOtherSessions(repo, user, sid = null) {
  const now = Date.now();
  const profile = { ...user.profile, sessions_valid_after: now };
  await repo.saveProfile(user.id, profile);
  return { access_token: signToken({ sub: user.id, role: user.role, ...(sid ? { sid } : {}) }), token_type: 'Bearer', expires_in_s: TOKEN_TTL_S, sessions_valid_after: now, profile };
}

/** DELETE /me: remove the account and everything personal (see the repository's deleteUser). */
export async function deleteUser(repo, userId) {
  return repo.atomic(async tx => {
    const user = await tx.getUser(userId);
    if (user?.role === 'super_admin' && (await tx.listUsers()).filter(u => u.role === 'super_admin').length <= 1) {
      return false;
    }
    // deleteUser owns audit anonymization in this same transaction.
    return tx.deleteUser(userId);
  });
}

// =============================================================================
// REAL EMAIL / PHONE + PASSWORD AUTHENTICATION (scrypt + timingSafeEqual)
// =============================================================================

export function normalizeEmail(raw) {
  if (typeof raw !== 'string') return null;
  const e = raw.trim().toLowerCase();
  if (e.length < 5 || e.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return null;
  return e;
}

function emailList(envName) {
  return (process.env[envName] || '').split(',').map(s => normalizeEmail(s)).filter(Boolean);
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  try {
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length, { N: 16384, r: 8, p: 1 });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export async function getAuthConfig(repo) {
  const otpSandbox = String(process.env.OTP_SANDBOX || '').trim().toLowerCase() === 'true';
  return {
    password: true,
    otp_sms: smsConfigured(),
    otp_sandbox: otpSandbox,
    google: Boolean(process.env.GOOGLE_CLIENT_ID),
    has_super_admin: typeof repo.hasSuperAdmin === 'function' ? await repo.hasSuperAdmin() : false,
    storage: repo.kind || 'memory',
    postgres_connected: repo.kind === 'postgres'
  };
}

/** POST /auth/register — create a real persistent account with Email/Phone + Password. */
export async function registerWithPassword(repo, body = {}, currentUser = null) {
  const rawName = typeof body.name === 'string' ? body.name.replace(/[<>&"'`]/g, '').trim().slice(0, 80) : '';
  if (rawName.length < 2) {
    return { status: 400, data: { error: 'Vui lòng nhập họ tên (tối thiểu 2 ký tự)' } };
  }
  const email = body.email ? normalizeEmail(body.email) : null;
  if (body.email && !email) {
    return { status: 400, data: { error: 'Địa chỉ email không hợp lệ' } };
  }
  const phone = body.phone ? normalizePhone(body.phone) : null;
  if (body.phone && !phone) {
    return { status: 400, data: { error: 'Số điện thoại Việt Nam không hợp lệ (vd: 0912345678)' } };
  }
  if (!email && !phone) {
    return { status: 400, data: { error: 'Cần nhập Email hoặc Số điện thoại để đăng ký' } };
  }
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8 || password.length > 128) {
    return { status: 400, data: { error: 'Mật khẩu phải từ 8 đến 128 ký tự' } };
  }

  if (email && await repo.findUserByEmail(email)) {
    return { status: 409, data: { error: 'Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác.' } };
  }
  if (phone && await repo.findUserByPhone(phone)) {
    return { status: 409, data: { error: 'Số điện thoại này đã được đăng ký. Vui lòng đăng nhập hoặc dùng số khác.' } };
  }

  const intent = String(body.account_type || body.role_intent || 'user').trim().toLowerCase();
  const isEnvAdmin = (email && emailList('ADMIN_EMAILS').includes(email)) || (phone && phoneList('ADMIN_PHONES').includes(phone));
  let role = 'user';
  if (intent === 'admin' || intent === 'super_admin') {
    const alreadyHasAdmin = typeof repo.hasSuperAdmin === 'function' ? await repo.hasSuperAdmin() : false;
    if (!alreadyHasAdmin || isEnvAdmin) {
      role = 'super_admin';
    } else {
      return { status: 403, data: { error: 'Hệ thống đã có Quản trị viên cấp cao. Hãy đăng ký tài khoản thường rồi nhờ Admin hiện tại cấp quyền trong RBAC.' } };
    }
  } else if (isEnvAdmin) {
    role = 'super_admin';
  } else if (intent === 'merchant' || (phone && phoneList('MERCHANT_PHONES').includes(phone))) {
    role = 'merchant';
  }

  const id = `usr-${crypto.randomBytes(8).toString('hex')}`;
  const profile = defaultProfile(id, rawName, phone);
  const password_hash = hashPassword(password);
  const user = await repo.registerPasswordUser({
    id,
    role,
    email,
    phone,
    password_hash,
    profile,
    savedCollections: [{ id: 'col-1', name: 'Món yêu thích', dish_ids: [] }],
    guestId: currentUser?.guest ? currentUser.id : null
  });

  return {
    status: 201,
    data: {
      registered: true,
      access_token: issue(user),
      token_type: 'Bearer',
      expires_in_s: TOKEN_TTL_S,
      role: user.role,
      email: user.email,
      phone: user.phone,
      user: user.profile
    }
  };
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 10;
const loginFailures = new Map(); // key -> { count, resetAt }

export function resetLoginRateLimiter() {
  loginFailures.clear();
}

function checkLoginRateLimit(key) {
  const now = Date.now();
  const rec = loginFailures.get(key);
  if (!rec) return null;
  if (rec.resetAt <= now) {
    loginFailures.delete(key);
    return null;
  }
  if (rec.count >= LOGIN_MAX_FAILS) {
    return Math.max(1, Math.ceil((rec.resetAt - now) / 1000));
  }
  return null;
}

function recordLoginFailure(key) {
  const now = Date.now();
  const rec = loginFailures.get(key);
  if (!rec || rec.resetAt <= now) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    rec.count += 1;
  }
  if (loginFailures.size > 5000) {
    for (const [k, v] of loginFailures) if (v.resetAt <= now) loginFailures.delete(k);
  }
}

/** POST /auth/login/password (and /auth/login when password is sent). */
export async function loginWithPassword(repo, body = {}) {
  const rawIdent = String(body.identifier || body.email || body.phone || '').trim();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!rawIdent || !password) {
    return { status: 400, data: { error: 'Vui lòng nhập Email/Số điện thoại và mật khẩu' } };
  }

  let user = null;
  let rateKey = rawIdent.toLowerCase();
  if (rawIdent.includes('@')) {
    const email = normalizeEmail(rawIdent);
    if (email) {
      rateKey = `email:${email}`;
      const retryAfter = checkLoginRateLimit(rateKey);
      if (retryAfter) {
        return { status: 429, data: { authenticated: false, error: 'Nhập sai mật khẩu quá nhiều lần. Vui lòng thử lại sau ít phút.', retry_after_s: retryAfter } };
      }
      user = await repo.findUserByEmail(email);
    }
  } else {
    const phone = normalizePhone(rawIdent);
    if (phone) {
      rateKey = `phone:${phone}`;
      const retryAfter = checkLoginRateLimit(rateKey);
      if (retryAfter) {
        return { status: 429, data: { authenticated: false, error: 'Nhập sai mật khẩu quá nhiều lần. Vui lòng thử lại sau ít phút.', retry_after_s: retryAfter } };
      }
      user = await repo.findUserByPhone(phone);
    }
  }

  if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
    recordLoginFailure(rateKey);
    return { status: 401, data: { authenticated: false, error: 'Email/Số điện thoại hoặc mật khẩu không đúng' } };
  }
  if (user.locked_at) {
    return { status: 403, data: { authenticated: false, error: 'Tài khoản của bạn đang bị khóa', reason: user.locked_reason || null } };
  }
  loginFailures.delete(rateKey);

  return {
    status: 200,
    data: {
      authenticated: true,
      access_token: issue(user),
      token_type: 'Bearer',
      expires_in_s: TOKEN_TTL_S,
      role: user.role,
      email: user.email,
      phone: user.phone,
      user: user.profile
    }
  };
}

/** PATCH /auth/me — authenticated non-guest links or updates Email / VN Phone. */
export async function updateMyAccount(repo, user, body = {}) {
  if (!user || user.guest) {
    return { status: 400, data: { error: 'Tài khoản khách chưa thể liên kết — vui lòng đăng ký tài khoản thật' } };
  }
  const hasEmail = Object.hasOwn(body, 'email');
  const hasPhone = Object.hasOwn(body, 'phone');
  if (!hasEmail && !hasPhone) {
    return { status: 400, data: { error: 'Cần cung cấp email hoặc số điện thoại cần cập nhật' } };
  }
  let nextEmail = user.email || null;
  let nextPhone = user.phone || null;

  if (hasEmail) {
    const rawE = String(body.email || '').trim();
    if (!rawE) {
      nextEmail = null;
    } else {
      const normalized = normalizeEmail(rawE);
      if (!normalized) return { status: 400, data: { error: 'Địa chỉ email không hợp lệ' } };
      const existing = await repo.findUserByEmail(normalized);
      if (existing && existing.id !== user.id) {
        return { status: 409, data: { error: 'Email này đã được sử dụng bởi tài khoản khác' } };
      }
      nextEmail = normalized;
    }
  }

  if (hasPhone) {
    const rawP = String(body.phone || '').trim();
    if (!rawP) {
      nextPhone = null;
    } else {
      const normalized = normalizePhone(rawP);
      if (!normalized) return { status: 400, data: { error: 'Số điện thoại Việt Nam không hợp lệ' } };
      const existing = await repo.findUserByPhone(normalized);
      if (existing && existing.id !== user.id) {
        return { status: 409, data: { error: 'Số điện thoại này đã được sử dụng bởi tài khoản khác' } };
      }
      nextPhone = normalized;
    }
  }

  if (!nextEmail && !nextPhone) {
    return { status: 400, data: { error: 'Tài khoản phải giữ lại ít nhất Email hoặc Số điện thoại để đăng nhập' } };
  }

  const updated = await repo.updateUserContact(user.id, { email: nextEmail, phone: nextPhone });
  if (hasPhone && user.profile) {
    await repo.saveProfile(user.id, { ...user.profile, phone: nextPhone });
  }
  return {
    status: 200,
    data: {
      updated: true,
      id: updated.id,
      email: updated.email,
      phone: updated.phone,
      role: updated.role
    }
  };
}

/** POST /auth/change-password — authenticated non-guest account sets or changes password. */
export async function changeUserPassword(repo, user, body = {}) {
  if (!user || user.guest) {
    return { status: 400, data: { error: 'Tài khoản khách không thể đổi mật khẩu — vui lòng đăng ký tài khoản thật' } };
  }
  const currentPw = typeof body.current_password === 'string' ? body.current_password : '';
  const newPw = typeof body.new_password === 'string' ? body.new_password : '';
  if (newPw.length < 8 || newPw.length > 128) {
    return { status: 400, data: { error: 'Mật khẩu mới phải từ 8 đến 128 ký tự' } };
  }
  if (user.password_hash && !verifyPassword(currentPw, user.password_hash)) {
    return { status: 401, data: { error: 'Mật khẩu hiện tại không đúng' } };
  }
  await repo.setUserPassword(user.id, hashPassword(newPw));
  return { status: 200, data: { updated: true, message: 'Đã cập nhật mật khẩu thành công' } };
}

/**
 * Memory mode: a view of the store where userProfile / suggestionHistory / savedCollections
 * belong to `user`; everything else (dishes, places, campaigns...) is shared.
 * `overrides` (Postgres mode) replaces more keys, e.g. dishes/places loaded from the DB.
 */
export function scopeStoreToUser(store, user, overrides = null) {
  const own = user ? { userProfile: 'profile', suggestionHistory: 'suggestionHistory', savedCollections: 'savedCollections' } : {};
  const extra = overrides || {};
  return new Proxy(store, {
    get(target, prop, receiver) {
      if (prop in extra) return extra[prop];
      if (prop in own) return user[own[prop]];
      if (prop === 'currentUser') return user;
      return Reflect.get(target, prop, receiver);
    },
    set(target, prop, value) {
      if (prop in extra) { extra[prop] = value; return true; }
      if (prop in own) { user[own[prop]] = value; return true; }
      return Reflect.set(target, prop, value);
    }
  });
}
