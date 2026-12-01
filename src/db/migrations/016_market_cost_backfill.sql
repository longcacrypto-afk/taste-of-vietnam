-- Backfill the market cost (chi phí đi chợ) of the original catalogue dishes DISH-101..112.
-- Databases seeded before 002 got base_servings = 2 (column default) and market_cost_base NULL,
-- so these dishes failed the "has a recipe" gate of buildCandidates for home cooking (e.g. prod
-- DISH-110 Canh chua cá lóc). Values are the repo's own catalogue (src/data/seed.js), not new
-- prices. Idempotent: only rows whose market_cost_base is still NULL are touched, so admin edits
-- are never overwritten. base_servings takes the seed value only while it is still the column
-- default 2; otherwise the cost is scaled to the row's own servings.
UPDATE dishes AS d SET
  market_cost_base = CASE WHEN d.base_servings = 2 OR d.base_servings = v.servings THEN v.cost
                          ELSE (ROUND(v.cost::numeric * d.base_servings / v.servings / 1000) * 1000)::INT END,
  base_servings = CASE WHEN d.base_servings = 2 THEN v.servings ELSE d.base_servings END
FROM (VALUES
  ('DISH-101', 55000, 2),
  ('DISH-102', 50000, 2),
  ('DISH-103', 65000, 2),
  ('DISH-104', 32000, 2),
  ('DISH-105', 55000, 2),
  ('DISH-106', 60000, 2),
  ('DISH-107', 40000, 2),
  ('DISH-108', 160000, 4),
  ('DISH-109', 60000, 2),
  ('DISH-110', 70000, 3),
  ('DISH-111', 55000, 2),
  ('DISH-112', 45000, 3)
) AS v(id, cost, servings)
WHERE d.id = v.id AND d.market_cost_base IS NULL;
