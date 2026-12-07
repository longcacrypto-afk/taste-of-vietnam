-- allergen-fix (12/2026): add the allergen flags these dishes were missing (scripts/audit-allergens.mjs).
-- Safety bug: DISH-105 Canh chua cá lóc had no 'fish' flag, so fish-allergic users were shown it.
-- Same values as src/data/seed.js / src/data/demoCatalogData.js (a fresh database already gets them
-- from the seed, where this is a no-op). ONLY ADDS (AGENTS.md rule 4: a flag is never removed):
-- existing flags keep their order, missing ones are appended. Idempotent: a row that already has
-- every flag is not touched. (allergen_flags is NOT NULL; the IS NOT NULL test is only defensive.)
-- Demo rows (DISH-D…) only exist where the demo catalogue was seeded; absent ids are skipped.
UPDATE dishes AS d SET
  allergen_flags = d.allergen_flags || ARRAY(
    SELECT x FROM unnest(v.add) WITH ORDINALITY AS u(x, n) WHERE NOT (x = ANY (d.allergen_flags)) ORDER BY n),
  updated_at = NOW()
FROM (VALUES
  ('DISH-102', ARRAY['fish']::text[]),                                  -- Cơm tấm: nước mắm
  ('DISH-103', ARRAY['shrimp_paste', 'shrimp', 'shellfish']::text[]),   -- Bún bò Huế: mắm ruốc, chả cua
  ('DISH-105', ARRAY['fish']::text[]),                                  -- Canh chua cá lóc: cá lóc
  ('DISH-106', ARRAY['shellfish', 'soy']::text[]),                      -- Bún riêu: tôm/cua, đậu hũ
  ('DISH-107', ARRAY['shellfish']::text[]),                             -- Gỏi cuốn tôm
  ('DISH-108', ARRAY['gluten']::text[]),                                -- Bò hầm & bánh mì
  ('DISH-109', ARRAY['shellfish', 'fish']::text[]),                     -- Bánh xèo: tôm, nước mắm chấm
  ('DISH-111', ARRAY['peanut']::text[]),                                -- Mì Quảng: đậu phộng rang
  ('DISH-D074', ARRAY['peanut']::text[]),                               -- Cháo lòng: dồi có đậu phộng
  ('DISH-D075', ARRAY['shrimp_paste']::text[]),                         -- Xôi mặn: ruốc/tôm khô
  ('DISH-DR006', ARRAY['peanut']::text[])                               -- Cà phê cốt dừa: vụn đậu phộng
) AS v(id, add)
WHERE d.id = v.id AND d.allergen_flags IS NOT NULL AND NOT (d.allergen_flags @> v.add);
