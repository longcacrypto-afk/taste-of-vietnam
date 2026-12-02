-- admin (12/2026): khu Quản trị — ẩn/hiện quán & món, khóa/mở tài khoản (docs/plan/ADMIN_AUDIT.md).
-- Idempotent: only ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS; no data is changed.
--   dishes.admin_hidden / places.admin_hidden: an admin hid the row from every consumer read
--     (publicRepository in src/services/dataEntry.js). Separate from places.is_paused (closure reports)
--     and from the CMS lifecycle (cms.status), so "Hiện lại" restores exactly what was there.
--   users.locked_at / locked_reason / locked_by: a locked account gets 403 on every API call.
-- Who did what and why is in rbac_audit_logs (same transaction as the change).
ALTER TABLE dishes ADD COLUMN IF NOT EXISTS admin_hidden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE places ADD COLUMN IF NOT EXISTS admin_hidden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_reason TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_by VARCHAR(40);
CREATE INDEX IF NOT EXISTS idx_users_locked ON users (locked_at) WHERE locked_at IS NOT NULL;
