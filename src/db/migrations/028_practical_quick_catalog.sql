-- Migration 028: Practical quick-cook dishes (<= 20 min) & Biên Hòa vegetarian / mixed-group / cafe places.
-- Idempotent (ON CONFLICT DO NOTHING) so admin edits and existing data are never overwritten.

INSERT INTO dishes (
  id, name, unaccented_name, region, meal_slots, diet_flags, allergen_flags, spice_level, calories,
  prep_time_minutes, estimated_price_vnd, ingredients, recipe_steps, description, tags, weather_fit,
  img_key, macros, difficulty, base_servings, market_cost_base, is_soup, category, safety_status
) VALUES
  (
    'DISH-Q01', 'Trứng Chiên Thịt Bằm', 'trung chien thit bam', 'nam',
    ARRAY['breakfast', 'lunch', 'dinner']::text[], ARRAY[]::text[], ARRAY['egg', 'fish']::text[],
    0, 380, 15, 35000,
    $j$[{"name":"Thịt heo bằm nhỏ","amount":150,"unit":"g","img_key":"298"},{"name":"Trứng gà ta","amount":3,"unit":"quả","img_key":"304"},{"name":"Hành tím băm & Hành lá","amount":20,"unit":"g","img_key":"034"},{"name":"Nước mắm ngon & Tiêu xay","amount":1,"unit":"muỗng","img_key":"310"}]$j$::jsonb,
    $j$[{"step":1,"title":"Xào sơ thịt bằm & đánh trứng","duration_min":5,"text":"Phi thơm hành tím, xào chín thịt heo bằm với chút nước mắm rồi trộn vào tô trứng gà đánh đều."},{"step":2,"title":"Chiên trứng vàng đều hai mặt","duration_min":8,"text":"Đổ hỗn hợp vào chảo chống dính lửa nhỏ, đậy nắp 4 phút rồi trở mặt chiên vàng xốp."}]$j$::jsonb,
    'Trứng gà đánh bông cùng thịt heo bằm và hành lá, chiên vàng xốp thơm lừng, cực nhanh cho bữa cơm nhà và bé nhỏ.',
    ARRAY['Nhanh gọn', 'Trẻ nhỏ thích', 'Cơm nhà']::text[], ARRAY['any']::text[],
    '298', '{"carbs":8,"protein":26,"fat":26}'::jsonb, 'Dễ nấu', 2, 42000, false, 'dish', 'approved'
  ),
  (
    'DISH-Q02', 'Canh Cải Ngọt Thịt Bằm', 'canh cai ngot thit bam', 'nam',
    ARRAY['lunch', 'dinner']::text[], ARRAY[]::text[], ARRAY[]::text[],
    0, 190, 15, 30000,
    $j$[{"name":"Rau cải ngọt tươi","amount":300,"unit":"g","img_key":"034"},{"name":"Thịt heo nạc bằm","amount":150,"unit":"g","img_key":"298"},{"name":"Gừng tươi thái sợi","amount":10,"unit":"g","img_key":"304"},{"name":"Muối hạt & Hạt nêm nhẹ","amount":1,"unit":"muỗng","img_key":"310"}]$j$::jsonb,
    $j$[{"step":1,"title":"Nấu nước dùng thịt bằm","duration_min":7,"text":"Đun sôi 1 lít nước với vài lát gừng, vo viên nhỏ thịt heo bằm thả vào hớt bọt cho nước trong."},{"step":2,"title":"Thả cải ngọt chín tới","duration_min":5,"text":"Cho cải ngọt cắt khúc vào nấu sôi lại 2 phút, nêm muối nhẹ vừa ăn rồi tắt bếp."}]$j$::jsonb,
    'Canh cải ngọt xanh mướt nấu thịt heo bằm ngọt thanh, ít dầu mỡ, không cay, rất hợp mẹ bỉm có bé nhỏ và người lớn tuổi.',
    ARRAY['Thanh đạm', 'Nhanh gọn', 'Cơm nhà']::text[], ARRAY['rain_cool', 'hot_sunny', 'any']::text[],
    '034', '{"carbs":10,"protein":18,"fat":8}'::jsonb, 'Dễ nấu', 3, 45000, true, 'dish', 'approved'
  ),
  (
    'DISH-Q03', 'Rau Luộc Kho Quẹt Tóp Mỡ', 'rau luoc kho quet top mo', 'nam',
    ARRAY['lunch', 'dinner']::text[], ARRAY[]::text[], ARRAY['fish', 'shrimp', 'shellfish']::text[],
    1, 310, 20, 45000,
    $j$[{"name":"Đậu bắp, bầu & cà rốt luộc","amount":400,"unit":"g","img_key":"034"},{"name":"Thịt ba chỉ heo thái hạt lựu","amount":150,"unit":"g","img_key":"298"},{"name":"Tôm khô ngâm mềm","amount":40,"unit":"g","img_key":"304"},{"name":"Nước mắm, đường & tiêu xanh","amount":3,"unit":"muỗng","img_key":"310"}]$j$::jsonb,
    $j$[{"step":1,"title":"Thắng tóp mỡ & kho quẹt","duration_min":12,"text":"Thắng ba chỉ ra mỡ giòn, phi hành tỏi cùng tôm khô rồi cho nước mắm đường rim lửa nhỏ đến khi sánh."},{"step":2,"title":"Luộc rau củ xanh giòn","duration_min":8,"text":"Luộc cà rốt, bầu và đậu bắp với chút muối rồi vớt ra đĩa ăn nóng cùng nồi kho quẹt."}]$j$::jsonb,
    'Rau củ luộc giòn ngọt chấm kho quẹt tóp mỡ tôm khô sánh đậm tiêu xanh, đưa cơm đặc trưng Nam Bộ.',
    ARRAY['Cơm nhà', 'Giàu xơ', 'Miền Nam']::text[], ARRAY['rain_cool', 'any']::text[],
    '310', '{"carbs":24,"protein":16,"fat":15}'::jsonb, 'Dễ nấu', 3, 60000, false, 'dish', 'approved'
  ),
  (
    'DISH-Q04', 'Đậu Hũ Sốt Cà Chua Chay', 'dau hu sot ca chua chay', 'toan_quoc',
    ARRAY['lunch', 'dinner']::text[], ARRAY['vegetarian', 'vegan']::text[], ARRAY['soy', 'gluten']::text[],
    0, 260, 15, 32000,
    $j$[{"name":"Đậu hũ trắng tươi","amount":300,"unit":"g","img_key":"304"},{"name":"Cà chua chín đỏ","amount":250,"unit":"g","img_key":"034"},{"name":"Nước tương đậu nành & đường","amount":2,"unit":"muỗng","img_key":"310"},{"name":"Hành boa-rô băm nhỏ","amount":15,"unit":"g","img_key":"298"}]$j$::jsonb,
    $j$[{"step":1,"title":"Áp chảo đậu hũ & xào cà chua","duration_min":8,"text":"Cắt miếng đậu hũ áp chảo vàng nhẹ hai mặt; xào nhuyễn cà chua cùng hành boa-rô tạo sốt sánh."},{"step":2,"title":"Om đậu hũ thấm sốt","duration_min":7,"text":"Thả đậu hũ vào chảo sốt cà chua, nêm nước tương nhẹ, rim nhỏ lửa 5 phút cho thấm đều."}]$j$::jsonb,
    'Đậu hũ chiên vàng mềm om sốt cà chua chín mọng thanh vị, giàu đạm thực vật, dễ làm chỉ 15 phút.',
    ARRAY['Ăn chay', 'Nhanh gọn', 'Thanh đạm']::text[], ARRAY['any']::text[],
    '304', '{"carbs":18,"protein":16,"fat":12}'::jsonb, 'Dễ nấu', 2, 32000, false, 'dish', 'approved'
  ),
  (
    'DISH-Q05', 'Canh Nấm Rong Biển Đậu Hũ Chay', 'canh nam rong bien dau hu chay', 'toan_quoc',
    ARRAY['lunch', 'dinner']::text[], ARRAY['vegan', 'vegetarian']::text[], ARRAY['soy']::text[],
    0, 165, 15, 35000,
    $j$[{"name":"Rong biển khô nấu canh","amount":15,"unit":"g","img_key":"034"},{"name":"Đậu hũ non cắt khối","amount":200,"unit":"g","img_key":"304"},{"name":"Nấm kim châm & Nấm hương","amount":150,"unit":"g","img_key":"298"},{"name":"Gừng thái chỉ & Hạt nêm chay","amount":1,"unit":"muỗng","img_key":"310"}]$j$::jsonb,
    $j$[{"step":1,"title":"Ngâm rong biển & nấu nấm","duration_min":8,"text":"Ngâm nở rong biển rửa sạch, nấu sôi nước dùng với nấm hương và gừng sợi cho thơm."},{"step":2,"title":"Thả đậu hũ non & hoàn tất","duration_min":5,"text":"Cho rong biển, nấm kim châm và đậu hũ non vào đun sôi nhẹ 2 phút, nêm thanh vừa miệng."}]$j$::jsonb,
    'Canh rong biển nấu nấm hương và đậu hũ non thanh mát, ít calo, không cay, lý tưởng cho bữa ăn chay hoặc eat clean.',
    ARRAY['Ăn chay', 'Món nước', 'Thanh đạm', 'Ít calo']::text[], ARRAY['rain_cool', 'hot_sunny', 'any']::text[],
    '034', '{"carbs":14,"protein":12,"fat":6}'::jsonb, 'Dễ nấu', 2, 38000, true, 'dish', 'approved'
  ),
  (
    'DISH-Q06', 'Cá Hồi Áp Chảo Măng Tây', 'ca hoi ap chao mang tay', 'toan_quoc',
    ARRAY['lunch', 'dinner']::text[], ARRAY[]::text[], ARRAY['fish']::text[],
    0, 410, 20, 85000,
    $j$[{"name":"Phi lê cá hồi tươi","amount":280,"unit":"g","img_key":"298"},{"name":"Măng tây xanh tươi","amount":200,"unit":"g","img_key":"034"},{"name":"Tỏi đập dập & Chanh vàng","amount":20,"unit":"g","img_key":"304"},{"name":"Dầu ô liu, muối biển & tiêu","amount":1,"unit":"muỗng","img_key":"310"}]$j$::jsonb,
    $j$[{"step":1,"title":"Áp chảo cá hồi giòn da","duration_min":10,"text":"Thấm khô phi lê cá hồi, rắc muối tiêu rồi áp chảo mặt da 4 phút và trở mặt 3 phút đến khi vừa chín mọng."},{"step":2,"title":"Áp chảo măng tây & vắt chanh","duration_min":6,"text":"Dùng chảo đó đảo nhanh măng tây với tỏi 3 phút cho xanh giòn, bày ra đĩa cùng cá hồi."}]$j$::jsonb,
    'Phi lê cá hồi áp chảo da giòn thịt mềm mọng kèm măng tây xanh giòn, giàu omega-3 và đạm cho người tập gym hoặc eat clean.',
    ARRAY['Giàu Đạm', 'Eat Clean', 'Nhanh gọn']::text[], ARRAY['any']::text[],
    '298', '{"carbs":12,"protein":38,"fat":22}'::jsonb, 'Dễ nấu', 2, 140000, false, 'dish', 'approved'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO places (
  id, name, address, geom, open_time, close_time, rating, review_count, report_count, is_paused,
  is_verified, phone, img_key, links, has_ac, has_kids_seat
) VALUES
  (
    'PLACE-409', 'Quán Chay Bồ Đề Biên Hòa', '88 Phan Trung, P. Tân Mai, Biên Hòa',
    ST_SetSRID(ST_MakePoint(106.8465, 10.9582), 4326)::geography, '07:00', '21:00', 4.8, 118, 0, false,
    true, '02513889112', '034', '{"maps":"https://maps.google.com/?q=10.9582,106.8465"}'::jsonb, true, true
  ),
  (
    'PLACE-410', 'Quán Cơm Nhà Cô Tư Biên Hòa', '54 Hà Huy Giáp, P. Quyết Thắng, Biên Hòa',
    ST_SetSRID(ST_MakePoint(106.8415, 10.9555), 4326)::geography, '09:00', '21:00', 4.7, 164, 0, false,
    true, '02513889223', '298', '{"maps":"https://maps.google.com/?q=10.9555,106.8415"}'::jsonb, true, true
  ),
  (
    'PLACE-411', 'Tiệm Trà & Cà Phê Phố Cổ Biên Hòa', '102 Đường 30 Tháng 4, P. Thanh Bình, Biên Hòa',
    ST_SetSRID(ST_MakePoint(106.8432, 10.9568), 4326)::geography, '06:00', '22:00', 4.8, 132, 0, false,
    true, '02513889334', '304', '{"maps":"https://maps.google.com/?q=10.9568,106.8432"}'::jsonb, true, false
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO place_dishes (place_id, dish_id, price_vnd, is_available, menu_name)
SELECT v.place_id, v.dish_id, v.price_vnd, true, v.menu_name
FROM (VALUES
  ('PLACE-409', 'DISH-Q04', 32000, 'Đậu Hũ Sốt Cà Chua Chay'),
  ('PLACE-409', 'DISH-Q05', 35000, 'Canh Nấm Rong Biển Đậu Hũ Chay'),
  ('PLACE-409', 'DISH-112', 35000, 'Chả Giò Nấm Hạt Sen Chay'),
  ('PLACE-410', 'DISH-Q01', 35000, 'Trứng Chiên Thịt Bằm'),
  ('PLACE-410', 'DISH-Q02', 30000, 'Canh Cải Ngọt Thịt Bằm'),
  ('PLACE-410', 'DISH-Q03', 45000, 'Rau Luộc Kho Quẹt Tóp Mỡ'),
  ('PLACE-410', 'DISH-Q04', 32000, 'Đậu Hũ Sốt Cà Chua Chay'),
  ('PLACE-410', 'DISH-Q05', 35000, 'Canh Nấm Rong Biển Đậu Hũ Chay'),
  ('PLACE-411', 'MCP-N018', 28000, 'Cà phê muối'),
  ('PLACE-411', 'MCP-N004', 22000, 'Trà chanh giã tay'),
  ('PLACE-411', 'MCP-N006', 32000, 'Trà vải'),
  ('PLACE-411', 'MCP-N099', 25000, 'Nước ép dưa hấu'),
  ('PLACE-411', 'DISH-DR001', 25000, 'Cà phê sữa đá'),
  ('PLACE-411', 'DISH-DR002', 20000, 'Cà phê đen đá'),
  ('PLACE-411', 'DISH-DR005', 30000, 'Cà phê muối'),
  ('PLACE-411', 'DISH-DR009', 18000, 'Trà chanh')
) AS v(place_id, dish_id, price_vnd, menu_name)
WHERE EXISTS (SELECT 1 FROM places p WHERE p.id = v.place_id)
  AND EXISTS (SELECT 1 FROM dishes d WHERE d.id = v.dish_id)
ON CONFLICT (place_id, dish_id) DO NOTHING;
