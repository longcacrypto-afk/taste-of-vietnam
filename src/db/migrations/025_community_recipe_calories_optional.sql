-- sweep ops (12/2026): M20 "Đăng công thức" no longer invents a calorie figure. The core POST used
-- to fill 450 kcal (and the column defaulted to 400) when the author left it empty; the recipe now
-- keeps NULL = "chưa ghi kcal". Only relaxes the NOT NULL constraint; existing rows keep their value.
-- Idempotent: DROP NOT NULL on a nullable column is a no-op.
ALTER TABLE community_recipes ALTER COLUMN calories DROP NOT NULL;
