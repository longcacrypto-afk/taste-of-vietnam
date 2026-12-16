-- =============================================================================
-- MIGRATION 026 — REAL EMAIL/PHONE + PASSWORD AUTHENTICATION (scrypt)
-- Adds password_hash column and unique case-insensitive email index for real
-- registered accounts (non-guest). Fully additive & idempotent.
-- =============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON users (LOWER(email))
  WHERE NOT is_guest AND email IS NOT NULL;
