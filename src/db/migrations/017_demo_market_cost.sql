-- Chi phí đi chợ (market_cost_base, ƯỚC TÍNH) cho món DEMO chưa có giá, tính từ bảng giá chợ có nguồn
-- docs/data/market-prices.csv (scripts/price-demo-recipes.mjs): chỉ món có độ phủ giá ≥85% nguyên liệu chính
-- và chi phí/người nằm trong khoảng hợp lý theo vai trò mâm (src/services/marketCostSanity.js).
-- Idempotent: chỉ dòng is_demo còn market_cost_base NULL; giá quy theo base_servings của chính dòng đó.
UPDATE dishes AS d SET
  market_cost_base = CASE WHEN d.base_servings = v.servings THEN v.cost
                          ELSE (ROUND(v.cost::numeric * d.base_servings / v.servings / 1000) * 1000)::INT END
FROM (VALUES
  ('DISH-D004', 445000, 10),
  ('DISH-D005', 189000, 5),
  ('DISH-D010', 212000, 4),
  ('DISH-D011', 613000, 10),
  ('DISH-D015', 86000, 2),
  ('DISH-D025', 169000, 2),
  ('DISH-D029', 157000, 4),
  ('DISH-D032', 127000, 5),
  ('DISH-D034', 165000, 4),
  ('DISH-D042', 190000, 2),
  ('DISH-D044', 123000, 4),
  ('DISH-D046', 150000, 4),
  ('DISH-D054', 284000, 4),
  ('DISH-D055', 283000, 4),
  ('DISH-D066', 542000, 10),
  ('DISH-D067', 116000, 2),
  ('DISH-D069', 121000, 2),
  ('DISH-D074', 136000, 4),
  ('DISH-D077', 179000, 4),
  ('DISH-D078', 61000, 2),
  ('DISH-D085', 58000, 4),
  ('DISH-D093', 115000, 2),
  ('DISH-D096', 33000, 2),
  ('DISH-D098', 40000, 4)
) AS v(id, cost, servings)
WHERE d.id = v.id AND d.is_demo = TRUE AND d.market_cost_base IS NULL AND d.base_servings > 0;
