-- sweep-core (02/12/2026): picture 592 is a screenshot of another app's interface, not a photo of
-- DISH-105 Canh chua cá lóc. The dish has no real photo, so img_key becomes NULL (the app then shows
-- the neutral "Chưa có ảnh" tile) and the ingredient entry loses the same key. Same values as
-- src/data/seed.js. Idempotent: only touches rows that still carry '592'.
UPDATE dishes SET img_key = NULL, updated_at = NOW()
WHERE id = 'DISH-105' AND img_key = '592';

UPDATE dishes SET
  ingredients = (
    SELECT COALESCE(jsonb_agg(CASE WHEN e ? 'img_key' AND e->>'img_key' = '592' THEN e - 'img_key' ELSE e END ORDER BY n), '[]'::jsonb)
    FROM jsonb_array_elements(ingredients) WITH ORDINALITY AS t(e, n)
  ),
  updated_at = NOW()
WHERE id = 'DISH-105' AND jsonb_typeof(ingredients) = 'array'
  AND EXISTS (SELECT 1 FROM jsonb_array_elements(ingredients) e WHERE e->>'img_key' = '592');
