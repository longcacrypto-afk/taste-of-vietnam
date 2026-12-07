// scripts/grant-role.mjs: argument checks (the DB write is exercised by hand, see docs/plan/ADMIN_AUDIT.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, validate, resolveRole, normalizePhone } from '../scripts/grant-role.mjs';

test('grant-role: roles user/owner/admin map to M9 role ids; unknown refused', () => {
  assert.equal(resolveRole('user'), 'consumer');
  assert.equal(resolveRole('owner'), 'merchant_owner');
  assert.equal(resolveRole('admin'), 'super_admin');
  assert.equal(resolveRole('ops_admin'), 'ops_admin');
  assert.equal(resolveRole('root'), null);
});
test('grant-role: exactly one of email/phone, a reason, valid phone', () => {
  assert.match(validate(parseArgs(['--role', 'admin', '--reason', 'QA'])), /email hoặc --phone/);
  assert.match(validate(parseArgs(['--email', 'a@b.vn', '--phone', '0901234567', '--role', 'admin', '--reason', 'QA'])), /email hoặc --phone/);
  assert.match(validate(parseArgs(['--phone', '12', '--role', 'admin', '--reason', 'QA'])), /điện thoại/);
  assert.match(validate(parseArgs(['--email', 'a@b.vn', '--role', 'admin'])), /reason/);
  assert.equal(validate(parseArgs(['--email', 'a@b.vn', '--role', 'owner', '--reason', 'QA chủ quán', '--dry-run'])), null);
  assert.equal(normalizePhone('0901 234 567'), '+84901234567');
  assert.throws(() => parseArgs(['--token', 'x']), /Tham số lạ/);
});
