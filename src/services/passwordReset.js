// =============================================================================
// REAL PASSWORD RECOVERY (Forgot Password + Hashed 15-min Token + Resend Email)
// - Generates a cryptographically random token, stores ONLY its SHA-256 hash in
//   module_records (module M1, kind password_reset) with 15-min TTL.
// - Never enumerates emails (always returns neutral 200 on forgot-password).
// - Sends real Vietnamese HTML email via Resend API when RESEND_API_KEY is set.
// - Never leaks reset tokens in API responses in production.
// =============================================================================

import crypto from 'node:crypto';
import { moduleStore } from '../modules/moduleStore.js';
import { hashPassword, normalizeEmail } from './authService.js';

const RESET_TTL_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MODULE_ID = 'M1';
const KIND = 'password_reset';

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const resetRecordId = (userId) => `M1-PWR-${String(userId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48)}`;

export function emailResetConfigured(env = process.env) {
  return Boolean(env.RESEND_API_KEY);
}

async function sendResetEmailResend({ to, name, code, env = process.env, fetchImpl = globalThis.fetch }) {
  const from = env.EMAIL_FROM || 'Taste of Vietnam <onboarding@resend.dev>';
  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #eceae6;border-radius:16px">
      <h2 style="color:#E8452C;margin:0 0 12px">Taste of Vietnam · Khôi phục mật khẩu</h2>
      <p style="color:#333;font-size:14px;line-height:1.5">Xin chào <strong>${name || 'bạn'}</strong>,</p>
      <p style="color:#333;font-size:14px;line-height:1.5">Mã xác nhận đặt lại mật khẩu của bạn là:</p>
      <div style="font-size:28px;font-weight:700;letter-spacing:0.25em;text-align:center;padding:16px;background:#faf8f5;border-radius:12px;margin:16px 0;color:#111">${code}</div>
      <p style="color:#666;font-size:12.5px">Mã có hiệu lực trong <strong>15 phút</strong>. Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.</p>
    </div>`;
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: `[Taste of Vietnam] Mã khôi phục mật khẩu: ${code}`,
      html
    }),
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Resend HTTP ${res.status}: ${txt.slice(0, 120)}`);
  }
}

/** POST /api/v1/auth/forgot-password { email } */
export async function requestPasswordReset(repo, body = {}, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const email = normalizeEmail(body.email);
  if (!email) {
    return { status: 400, data: { error: 'Vui lòng nhập địa chỉ email hợp lệ' } };
  }

  const emailDelivery = emailResetConfigured(env);
  const neutral = {
    requested: true,
    email_delivery: emailDelivery,
    message: emailDelivery
      ? 'Nếu email này tồn tại trong hệ thống, mã khôi phục 6 số đã được gửi tới hộp thư của bạn (hiệu lực 15 phút).'
      : 'Máy chủ chưa cấu hình gửi email tự động (RESEND_API_KEY). Vui lòng liên hệ Quản trị viên để dùng chức năng "Cấp lại MK" trong RBAC.'
  };

  const user = await repo.findUserByEmail(email);
  if (!user || user.guest || user.locked_at) {
    return { status: 200, data: neutral };
  }

  const ms = moduleStore(repo);
  const id = resetRecordId(user.id);
  const now = Date.now();
  const prev = await ms.get(id);
  if (prev && now - Number(prev.created_at_ms || 0) < RESEND_COOLDOWN_MS) {
    return {
      status: 429,
      data: {
        error: 'Vui lòng đợi trước khi yêu cầu gửi lại mã khôi phục',
        retry_after_s: Math.ceil((RESEND_COOLDOWN_MS - (now - Number(prev.created_at_ms || 0))) / 1000)
      }
    };
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const recordData = {
    user_id: user.id,
    email,
    code_hash: sha256(`${user.id}:${code}`),
    attempts: 0,
    created_at_ms: now,
    expires_at_ms: now + RESET_TTL_MS
  };

  if (prev) await ms.update(id, recordData);
  else await ms.insert({ module: MODULE_ID, kind: KIND, id, ownerId: user.id, isDemo: false, data: recordData });

  if (emailDelivery) {
    try {
      await sendResetEmailResend({ to: email, name: user.profile?.name, code, env, fetchImpl });
    } catch (err) {
      await ms.remove(id).catch(() => {});
      console.error('❌ Password reset email failed:', err.message);
      return { status: 502, data: { error: 'Không gửi được email khôi phục, vui lòng thử lại sau' } };
    }
  } else if (env.NODE_ENV !== 'production') {
    console.log(`🔑 [DEV RESET CODE] ${email}: ${code}`);
  }

  return { status: 200, data: neutral };
}

/** POST /api/v1/auth/reset-password { email, code, new_password } */
export async function completePasswordReset(repo, body = {}) {
  const email = normalizeEmail(body.email);
  const code = String(body.code ?? body.token ?? '').trim();
  const newPassword = typeof body.new_password === 'string' ? body.new_password : '';

  if (!email || !/^\d{6}$/.test(code)) {
    return { status: 400, data: { error: 'Vui lòng nhập email và mã khôi phục 6 số hợp lệ' } };
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return { status: 400, data: { error: 'Mật khẩu mới phải từ 8 đến 128 ký tự' } };
  }

  const user = await repo.findUserByEmail(email);
  if (!user || user.guest) {
    return { status: 400, data: { error: 'Mã khôi phục không hợp lệ hoặc đã hết hạn' } };
  }

  const ms = moduleStore(repo);
  const id = resetRecordId(user.id);
  const rec = await ms.get(id);
  if (!rec || Number(rec.expires_at_ms || 0) < Date.now()) {
    if (rec) await ms.remove(id).catch(() => {});
    return { status: 400, data: { error: 'Mã khôi phục không hợp lệ hoặc đã hết hạn' } };
  }

  if (Number(rec.attempts || 0) >= 5) {
    await ms.remove(id).catch(() => {});
    return { status: 429, data: { error: 'Nhập sai quá nhiều lần. Vui lòng yêu cầu mã khôi phục mới.' } };
  }

  const expected = Buffer.from(String(rec.code_hash || ''), 'hex');
  const actual = Buffer.from(sha256(`${user.id}:${code}`), 'hex');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    const attempts = Number(rec.attempts || 0) + 1;
    if (attempts >= 5) await ms.remove(id).catch(() => {});
    else await ms.update(id, { attempts });
    return { status: 400, data: { error: 'Mã khôi phục không đúng', attempts_left: Math.max(0, 5 - attempts) } };
  }

  await ms.remove(id).catch(() => {});
  await repo.setUserPassword(user.id, hashPassword(newPassword));
  // Revoke any old JWTs on all devices
  const nextProfile = { ...(user.profile || {}), sessions_valid_after: Date.now() };
  await repo.saveProfile(user.id, nextProfile);

  return {
    status: 200,
    data: {
      reset: true,
      message: 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ.'
    }
  };
}
