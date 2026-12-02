# Công thức & Cooking Mode (M2 · Tự nấu tại nhà)

Màn hình (id trên UI lệch 1 so với spec):

| Spec | UI | Màn | Dữ liệu |
|---|---|---|---|
| M2-S03 | **M2-S04** | Chi tiết món | `GET /dishes/:id?servings=` (tổng thời gian `recipe_time_min`, `has_recipe`) |
| M2-S05 | **M2-S06** | Quy đổi khẩu phần (Tự nấu) | `GET /dishes/:id` + `GET /dishes/:id/recipe?servings=&start=&eat_at=` |
| M2-S06 | **M2-S07** | Cooking Mode từng bước | cùng dữ liệu; nút Hoàn thành → `POST /dishes/:id/cooked` |

Không thêm màn mới; mọi phần tử gốc giữ nguyên, chỉ thay chữ/số mẫu bằng dữ liệu API và
thêm vài control nhỏ trong màn. Từ 2026-12-02 có một ô nhỏ "💬 Hỏi Măm" (M2-S06 và M2-S07, xem mục Hỏi Măm khi nấu).

## API (src/modules/m2.js, src/services/recipeScaler.js)
- `GET /api/v1/dishes/:id/recipe?servings=1..10&start=HH:MM&eat_at=HH:MM` (khách xem được)
  - `ingredients[]`: `scaled_amount` (chính xác, như hợp đồng M2) + `kitchen_amount`,
    `kitchen_unit`, `display` đã làm tròn kiểu bếp: g/ml bước 1/5/10, ≥1000 → kg/lít bước
    0,1; quả/củ/chén… bước ½; tép/lá/miếng/giọt… số nguyên; muỗng bước ½, muỗng cà phê
    quá nhỏ → "1 nhúm"; "vừa đủ" không bao giờ nhân. `group` + `ingredient_groups[]`
    (Ướp, Nước chấm, Ăn kèm…).
  - `scaled_market_cost_vnd` = `market_cost_base × servings/base` (làm tròn nghìn) và
    `market_cost_is_estimate` (demo luôn là **ước tính**). `null` khi không có giá.
  - Món có công thức nhưng `market_cost_base` null (chưa đủ giá nguyên liệu, không tự tính để tránh giá sai): đường ngân sách (Hôm nay, chat) loại; M11 và đường tủ lạnh (`allow_unpriced_recipe`) cho qua với nhãn "chưa có giá đi chợ". Migration 016 điền giá DISH-101..112 cho DB cũ.
  - **Bảng giá chợ có nguồn (backlog-3, 12/2026)**: `docs/data/market-prices.csv` là **nguồn chính** (mỗi dòng: nguyên liệu, đơn vị kg/lít/quả/ổ/bó/miếng, giá, URL nguồn, tháng, câu trích nguyên văn; `piece_g` = khối lượng 1 quả/củ/miếng là ước tính bếp; dòng không tìm được nguồn để trống giá → không tính). `node scripts/build-market-prices.mjs` → `market-prices.json`. `scripts/research-market-prices.mjs build` (cách cũ) **không được** ghi đè bảng này (cần `--force`).
  - `node scripts/price-demo-recipes.mjs [--dry] [--migration NNN_tên]` chỉ điền món demo **chưa có giá**, khi bảng giá phủ ≥85% khối lượng nguyên liệu chính (`COVERAGE_MIN`, bỏ nước và gia vị đo bằng muỗng) **và** chi phí/người nằm trong khoảng theo vai trò mâm (`src/services/marketCostSanity.js`: món đơn 10–150k, mặn 8–150k, canh 3–100k, rau 2–60k, tráng miệng 3–60k). Ví dụ Bún bò Nam Bộ: bảng cũ ra 6.000đ/2 người → bị loại; bảng mới 169.000đ/2 người (phủ 100%). Script giữ đúng định dạng file sinh (mỗi món 1 dòng trong `demoRecipesData.js`, JSON thụt 2, CSV chỉ đổi ô giá) để diff chỉ còn dòng giá. `estimateCost` thêm: gram với giá theo miếng (`piece_g`), "bìa" = miếng, nguyên con gà/cá tính 1 kg (đùi/cánh/ức "con" không đoán).
  - Món rau/canh thêm cho M11 (D107–D116): `scripts/add-demo-dishes.mjs` (xem docs/DEMO_CATALOG.md), cùng kiểm nguồn và cùng quy tắc giá; migration `018_demo_vegetable_dishes.sql`. Lưu ý: `research-recipes.mjs build` dựng lại toàn bộ từ cache Exa/LLM (không commit) và vẫn dùng ngưỡng cũ 70% — sau build phải chạy lại `price-demo-recipes.mjs` và `add-demo-dishes.mjs add`.
  - Kết quả: 24/43 món demo trước đây chưa có giá nay có giá (86/105 món demo có công thức đã có giá; còn 19 món + 19 đồ uống "chưa có giá"). DB cũ: migration `017_demo_market_cost.sql` (idempotent, chỉ dòng `is_demo` còn NULL, quy theo `base_servings` của dòng). Test: `tests/market-prices.test.js`, `tests/postgres/demo-market-cost.test.js`.
  - `timing`: sơ chế (prep) × f^0.7, nấu (cook) × f^0.4, chờ/thụ động (ướp, ninh, hầm,
    hấp) không đổi; `critical_path_min` tính bước `parallel_ok` chạy song song;
    `active_min`, `passive_min`, `saved_by_parallel_min`, `has_estimated_durations`.
    `start` (giờ máy người dùng) → `ready_at` "xong lúc"; `eat_at` → `start_by` "bắt đầu
    lúc"; cả hai có `day_offset`.
  - `steps[]`: `title`, `instruction`, `duration_min` (đã scale), `base_duration_min`,
    `type` (prep/cook/wait/passive), `parallel_ok`, `duration_is_estimate`,
    `start_min`/`end_min` trong lịch.
  - `sources[]` (url + tiêu đề trang gốc), `allergy_conflicts` (nhãn trong
    `hard_allergies` của hồ sơ mà món có), `safe_for_user`.
  - Không có công thức: `has_recipe: false`, `message: "Chưa có công thức cho món này."`.
  - 400 khi servings ngoài 1–10 hoặc giờ sai dạng; 404 khi không có món.
- `POST /api/v1/dishes/:id/cooked {servings}` (cần token, khách được): ghi lịch sử
  `action: 'eaten'` không có quán (vào chuỗi/huy hiệu M12 và cooldown 72 h) + bản ghi cá
  nhân `module_records (M2, cook_log)`; trả `home_cook` (tổng, `streak_days`). 409 khi
  món chưa có công thức, 401 không token.
- `GET /api/v1/me/cooked`: nhật ký tự nấu + chuỗi ngày (giờ Việt Nam).
- `GET /dishes/:id` thêm `display`/`kitchen_*` cho `scaled_ingredients`, `has_recipe`,
  `recipe_time_min`.

## UI (ui-design/src/recipes_cooking.js → `window.TOV_COOK`)
Nạp trước `product_runtime.js` (`ui-design/build.js` runtimeFiles). `product_runtime.js`:
loader `cook:<dish>:<servings>:<eat_at>` cho M2-S06/S07 (chi tiết + /recipe, `start` =
giờ máy), `qty()` ưu tiên `display`, M2-S04 hiện tổng thời gian và "Chưa có công thức",
M2-S06/S07 giao cho `TOV_COOK.bind`.

- **M2-S06**: stepper gốc −/+ (1–10, khoá nút ở biên), lượng đã làm tròn theo nhóm,
  "Chi phí đi chợ: ~X đ (ước tính)", khối "⏱ X phút · xong lúc HH:MM", tay làm/chờ, ô
  "Ăn lúc" → "bắt đầu lúc HH:MM", cảnh báo dị ứng theo hồ sơ, link nguồn, pill "Dữ liệu
  demo" ở tiêu đề phụ. Món chưa có công thức: thẻ "Chưa có công thức", nút sang các bước
  bị khoá.
- **M2-S07**: thẻ bước gốc (bước đang làm viền vàng), mỗi bước: đồng hồ đếm ngược ▶ Bắt
  đầu / ⏸ Tạm dừng / ▶ Tiếp tục / ↺, ✓ Xong bước (↩ Chưa xong); nhiều đồng hồ chạy cùng
  lúc; thanh tiến độ "Đã xong n/N bước" + "Nấu lại từ đầu". Hết giờ: tiếng bíp
  (WebAudio) + rung (`navigator.vibrate`) + thông báo; thiếu API nào thì bỏ qua êm. Giữ
  màn hình sáng bằng Wake Lock khi có. Tiến độ lưu `localStorage["tov_cook_<dishId>"]`
  (`{v:1, servings, done[], timers{step:{running, ends, left, fin}}}`) → tải lại trang vẫn
  tiếp tục, và lần nấu dở mở lại đúng số người đã bắt đầu. Nút gốc "Hoàn thành nấu & Lưu
  vào Đã ăn hôm nay" → `POST /cooked`, xoá tiến độ, chuyển M3-S07 (lịch sử).

## 💬 Hỏi Măm khi nấu (2026-12-02, không màn mới)
- `POST /api/v1/dishes/:id/recipe/ask` (alias `POST /api/v1/recipes/:id/ask`) `{question ≤300, step?, servings? 1–10, quick? substitute|heat|time|done}` — mở như `POST /chat` (khách vãng lai dùng chung xô LLM ẩn danh của chat). 400 sai dạng, 404 không có món, 409 món chưa có công thức.
- Server (`src/services/cookAsk.js`, route trong `src/modules/m2.js`): LLM (llmClient/CometAPI, `json`, ≤260 token) nhận JSON dữ liệu: món, khẩu phần, nguyên liệu (đã quy đổi), bước hiện tại + bước trước/sau, tổng phút, dị ứng (nhãn tiếng Việt), chế độ ăn, câu hỏi (đã `redactPii`). System prompt cố định: ≤3 câu, không gợi ý nguyên liệu thuộc nhóm dị ứng, tôn trọng chay, không quán/giá/link.
- **Hậu kiểm bằng code** (`sanitizeAnswer`): tách câu; bỏ câu có link, số tiền, quán/cửa hàng/siêu thị/app giao hàng, câu chạm nhóm dị ứng của user (`allergenLexicon`, vd nước mắm→cá, nước tương→đậu nành, dầu hào→hải sản) hoặc phạm chế độ chay (`dietConflict`); thêm một câu ⚠️ cảnh báo; tối đa 3 câu/420 ký tự. Mọi câu bị bỏ → trả lời bằng code (nhãn "Dữ liệu công thức").
- **Offline** (không key / LLM tắt / breaker / lỗi provider / hết hạn mức giờ): trả lời bằng code từ dữ liệu công thức — thời lượng bước (ước tính hay không, song song được), câu ghi độ lửa/dấu hiệu chín trong hướng dẫn (hoặc "mẹo chung" theo loại bước: sơ chế/xào/kho/luộc/hấp), bảng thay thế nhỏ cố định đã lọc dị ứng/chế độ ăn — và ghi rõ "(Chế độ offline: Măm trả lời từ dữ liệu công thức.)".
- Hạn mức: chung `LLM_RATE_PER_HOUR` với Măm chat (1 lượt gọi/câu, đếm trong hàng M3 chat_session; `m3.js mamLlmLeft/chargeMamLlm`).
- Trả `{kind:'cook_answer', reply, answer, warnings[], question_kind, step{step,title}|null, target_ingredients[], removed_for_safety, allergy_tags[], applied_allergies[], ai_source llm|local, ai_label, offline, offline_reason, quick_asks[], llm{calls, usage, model|error, rate_limit}}`.
- UI (`recipes_cooking.js`): ô `[data-cook-ask]` dưới khối thời gian (M2-S06, mặc định "Cả món") và trên danh sách bước (M2-S07, mặc định bước đang làm; nút 💬 ở từng bước chọn bước đó). Bấm "💬 Hỏi Măm" mở: chọn bước, 4 chip ("Thay nguyên liệu này bằng gì?", "Lửa to hay nhỏ?", "Bước này mất bao lâu?", "Làm sao biết đã chín/xong?"), ô hỏi + Gửi, câu trả lời gọn + nhãn Măm AI/chế độ offline. Trạng thái giữ khi đồng hồ vẽ lại màn.
- Test: `tests/cook-ask.test.js`.

## Dữ liệu demo (docs/DEMO_CATALOG.md)
- `scripts/research-recipes.mjs fetch|build` (chạy offline, app không gọi Exa/LLM lúc
  chạy): mỗi món 1 tìm kiếm Exa, LLM chỉ **cấu trúc hoá** công thức trong văn bản tìm
  được; `build` loại công thức có nguyên liệu/định lượng/bước không khớp trang nguồn,
  chuẩn hoá đơn vị, ước tính giá đi chợ từ `docs/data/market-prices.json`
  (từ 12/2026 sinh từ `docs/data/market-prices.csv`, xem trên), chỉ **thêm** nhãn dị ứng.
- Kết quả: 141/146 dòng demo có công thức (105/106 món, 36/40 đồ uống). Bỏ qua 5:
  DISH-D043, DISH-DR007, DR008, DR016, DR017 (bước không khớp nguồn / nguồn thiếu định
  lượng) → hiện "Chưa có công thức". 51 công thức có khẩu phần gốc ước tính; 369/697 bước
  có thời gian ước tính (`duration_is_estimate`); 62 công thức không đủ giá để ước tính
  chi phí (hiện "chưa có giá") — sau backlog-3 còn 38 (19 món, 19 đồ uống).
- 14 món được thêm nhãn dị ứng do công thức có nguyên liệu (`docs/data/demo-recipes-allergen-changes.csv`, vd. dầu hào → shellfish).
- File: `docs/data/demo-recipes.json` (đầy đủ, kể cả dòng bị loại), `docs/data/demo-recipes.csv`
  (tóm tắt), `src/data/demoRecipesData.js` (bản cho app, sinh tự động),
  migration `015_recipe_meta.sql` (`dishes.recipe_meta` JSONB: prep/cook/wait, cờ ước tính,
  `source_urls`).
- Seed: `npm run db:seed` trên DB đã có demo chỉ **bổ sung** công thức cho dòng demo chưa
  có bước nấu và hợp nhất nhãn dị ứng (không bao giờ xoá nhãn, không đụng dòng admin đã
  sửa/không còn `is_demo`). `--update` làm mới toàn bộ dòng demo.
- Gỡ: xoá dòng demo (`DELETE FROM dishes WHERE is_demo`) là gỡ luôn công thức demo (nằm
  trong cùng dòng). Nhật ký "đã nấu" của người dùng với món demo vẫn còn trong
  `module_records`; muốn xoá: `DELETE FROM module_records WHERE module = 'M2' AND kind =
  'cook_log' AND (data->>'is_demo_dish')::boolean;`.

## Test
- `tests/recipes-cooking.test.js` (scaler, thời gian, API, đã nấu, dữ liệu demo),
  `tests/ui-recipes-cooking.test.js` (đồng hồ, lưu/tiếp tục, wiring UI),
  `tests/postgres/recipes-cooking.test.js` (migration, seed bổ sung, API, gỡ).
