#!/usr/bin/env node
// =============================================================================
// GRANT ROLE — đặt vai trò cho MỘT tài khoản ĐÃ CÓ theo email hoặc số điện thoại, qua DATABASE_URL.
// Dùng để có tài khoản test chủ quán / quản trị trên prod (SMS OTP chưa cấu hình nên không có
// tài khoản demo). Không tạo tài khoản, không in token, ghi một dòng nhật ký kiểm toán
// (rbac_audit_logs, action GRANT_ROLE_SCRIPT) cùng transaction.
//
//   DATABASE_URL=postgres://… node scripts/grant-role.mjs --email ban@gmail.com --role admin --reason "QA khu Quản trị"
//   DATABASE_URL=postgres://… node scripts/grant-role.mjs --phone 0901234567 --role owner --reason "Chủ quán thử"
//   … --dry-run      chỉ in tài khoản tìm được + vai trò sẽ đặt, không ghi
//
// --role: user | owner | admin  (= consumer | merchant_owner | super_admin) hoặc mã vai trò M9
//         (consumer, merchant_owner, merchant_staff, content_moderator, ops_admin, super_admin).
// An toàn: từ chối tài khoản khách, tài khoản trùng nhiều dòng, và việc hạ quyền quản trị viên cấp cao
// cuối cùng. Máy chủ đọc vai trò từ DB ở mỗi request; người đó chỉ cần tải lại ứng dụng.
// Tài liệu: docs/plan/ADMIN_AUDIT.md mục "Tài khoản test prod".
// =============================================================================
import crypto from 'node:crypto';
import pg from 'pg';

const SIMPLE = { user: 'consumer', owner: 'merchant_owner', admin: 'super_admin' };
const ROLE_IDS = ['consumer', 'merchant_owner', 'merchant_staff', 'content_moderator', 'ops_admin', 'super_admin'];

export function parseArgs(argv) {
  const out = { dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (['--email', '--phone', '--role', '--reason'].includes(a)) out[a.slice(2)] = argv[++i];
    else if (a === '-h' || a === '--help') out.help = true;
    else throw new Error('Tham số lạ: ' + a);
  }
  return out;
}
export function normalizePhone(p) {
  let s = String(p || '').replace(/[\s.\-()]/g, '');
  if (s.startsWith('0')) s = '+84' + s.slice(1);
  else if (s.startsWith('84')) s = '+' + s;
  return /^\+84\d{9,10}$/.test(s) ? s : null;
}
export function resolveRole(r) {
  const role = SIMPLE[r] || r;
  return ROLE_IDS.includes(role) ? role : null;
}
export function validate(o) {
  if (o.help) return 'help';
  if (!o.email === !o.phone) return 'Cần đúng một trong --email hoặc --phone';
  if (o.phone && !normalizePhone(o.phone)) return 'Số điện thoại không hợp lệ (vd 0901234567)';
  if (o.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email)) return 'Email không hợp lệ';
  if (!resolveRole(o.role)) return 'Vai trò không hợp lệ: dùng user | owner | admin hoặc ' + ROLE_IDS.join(', ');
  if (!o.reason || String(o.reason).trim().length < 3) return 'Cần --reason (ít nhất 3 ký tự) để ghi nhật ký';
  return null;
}
const mask = p => (p ? p.replace(/^(\+84)(\d{2})\d+(\d{3})$/, '0$2****$3') : '—');

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const err = validate(o);
  if (err === 'help') { console.log('Dùng: DATABASE_URL=… node scripts/grant-role.mjs (--email E | --phone P) --role user|owner|admin --reason "…" [--dry-run]'); return; }
  if (err) { console.error('✖ ' + err); process.exit(2); }
  if (!process.env.DATABASE_URL) { console.error('✖ Thiếu DATABASE_URL'); process.exit(2); }
  const role = resolveRole(o.role);
  const local = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1, ssl: local ? false : { rejectUnauthorized: false } });
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT pg_advisory_xact_lock(hashtext('m9-role-grants'))"); // same lock as the admin API
    const rows = (await c.query(o.email
      ? 'SELECT id, role, phone, email, is_guest FROM users WHERE lower(email) = lower($1) FOR UPDATE'
      : 'SELECT id, role, phone, email, is_guest FROM users WHERE phone = $1 FOR UPDATE', [o.email || normalizePhone(o.phone)])).rows;
    const real = rows.filter(r => !r.is_guest);
    if (!real.length) throw new Error('Không tìm thấy tài khoản (người đó cần đăng nhập ít nhất một lần trước). Script không tạo tài khoản.');
    if (real.length > 1) throw new Error(`Có ${real.length} tài khoản trùng — xử lý tay trong khu Quản trị.`);
    const u = real[0];
    console.log(`Tài khoản: ${u.id} · ${u.email || 'không email'} · ${mask(u.phone)} · vai trò hiện tại ${u.role} → ${role}`);
    if (u.role === role) { console.log('Không đổi gì (đã đúng vai trò).'); await c.query('ROLLBACK'); return; }
    if (u.role === 'super_admin' && role !== 'super_admin') {
      const n = Number((await c.query("SELECT COUNT(*) AS n FROM users WHERE role = 'super_admin'")).rows[0].n);
      if (n <= 1) throw new Error('Không thể hạ quyền quản trị viên cấp cao cuối cùng');
    }
    if (o.dryRun) { console.log('--dry-run: không ghi.'); await c.query('ROLLBACK'); return; }
    await c.query('UPDATE users SET role = $2, updated_at = NOW() WHERE id = $1', [u.id, role]);
    await c.query(`INSERT INTO rbac_audit_logs (actor_email, actor_id, role, action, target, ip_address, before_data, after_data, reason, request_id)
      VALUES ('scripts/grant-role.mjs', NULL, 'system', 'GRANT_ROLE_SCRIPT', $1, 'cli', $2, $3, $4, $5)`,
    [u.id, JSON.stringify({ role: u.role }), JSON.stringify({ role }), String(o.reason).trim().slice(0, 1000), crypto.randomUUID()]);
    await c.query('COMMIT');
    console.log('✔ Đã đặt vai trò. Người dùng tải lại ứng dụng để thấy mục mới.');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    console.error('✖ ' + e.message);
    process.exitCode = 1;
  } finally {
    c.release();
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
