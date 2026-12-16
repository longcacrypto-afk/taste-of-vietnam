-- =============================================================================
-- MIGRATION 027 — PERSISTENT MEDIA UPLOADS & LONGER IMAGE URLS
-- Widens dishes.img_key and places.img_key from VARCHAR(32) to VARCHAR(512)
-- so Admin CMS & Merchants can attach uploaded media (/api/v1/media/MED-...)
-- or verified HTTPS image URLs directly in PostgreSQL.
-- =============================================================================

ALTER TABLE dishes ALTER COLUMN img_key TYPE VARCHAR(512);
ALTER TABLE places ALTER COLUMN img_key TYPE VARCHAR(512);
