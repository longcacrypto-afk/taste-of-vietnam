# Bàn giao cho AI agent tiếp theo — cập nhật 2026-12-05 13:30 (+07) (bản đầu 2026-11-30 14:20)

Chủ dự án hết credit Hark tháng này; các lịch tự động của Hark (Phần 4, Tủ lạnh AI) đã **tạm dừng**. Agent mới nhận toàn bộ việc dưới đây. Đọc `AGENTS.md` trước, rồi `docs/plan/ROADMAP.md` và `docs/plan/APP_NAV_PLAN.md`.

**Hiện tại (2026-12-05):** `main` = `b64eb47`, prod https://taste-of-vietnam.onrender.com chạy `b64eb47` từ 2026-12-04 10:38 (+07) — Render tự deploy khi push (~11 phút), migration 021/023/025 tự chạy qua `DB_AUTO_MIGRATE`; `/app` gzip ~384 KB. Không còn nhánh chờ push (`wip/integ-0212` = `origin/main`); các mục ghi "merge vào `wip/integ-0212`" bên dưới đều đã lên prod. Test: `npm test` 721/721, `npm run test:db` 214/215 (1 flaky đã biết), crawl 792/792. Tổng quan: `docs/plan/PROGRESS.md`; mọi lần deploy: `docs/plan/DEPLOY_HISTORY.md`.

Baseline cũ (30/11): `main` = `feat/live-modules` (prod 6cce139); test 564/564, 187/187.

## Đợt rà soát 12/02 chiều — nhóm core (W, M1–M5) — XONG, merge 48dd1e1 vào `wip/integ-0212`, lên prod 04/12 (`b64eb47`)
41 màn × 3 vai × 430/1400; chi tiết docs/plan/SWEEP_CORE.md. Sau merge: npm test 685/685, test:db 213/213. Còn chờ anh quyết: ảnh món dùng chung (7 món), `places.is_demo`, combo 4 người gắn giá món đơn (xem ROADMAP mục Đợt rà soát 12/02 chiều). Nhỏ: icon Apple Maps (U+F8FF) hiện ô vuông trên Android/Chromium.

## Tách ảnh khỏi /app (04/12, split-img) — XONG, lên prod 04/12 (`b64eb47`)
Chi tiết + bảng đo docs/plan/PERF_IMAGES.md. Điểm cần nhớ: ảnh món nằm ở `ui-design/assets/thumbs_hq/uid_NNN.jpg` (nguồn); `node ui-design/build.js` sinh `ui-design/assets/img/uid_NNN.<hash12>.jpg` và **phải commit cả thư mục đó cùng index.html** (Render không build). `window.CHATGPT_IMAGES[k]` giờ là URL `/assets/img/…`, không phải data URI — code mới đừng giả định `data:`. Đổi ảnh = đổi file trong thumbs_hq rồi build (tên băm đổi, file cũ tự xóa). `server.js` `/assets/img/*.<hash12>.*` → `immutable`; `sw.js` `hnag-v14-split-img` + `hnag-img-v1` (Cache First; đừng đổi tên cache ảnh nếu tên file vẫn băm). Test: `tests/split-images.test.js` (build 2 lần trong thư mục tạm, so với index.html đã commit — nếu đỏ thì chạy lại build). Môi trường đợt này: sandbox mới phải cài lại `postgresql-17 postgresql-17-postgis-3` (apt) và `npx playwright install chromium` trong /workspace/tools/pw.

## Dọn lỗi còn sót 02/12 (03/12, cleanup) — nhánh `wip/cleanup` → tích hợp `wip/integ-0212`, lên prod 04/12 (`b64eb47`)
Chi tiết docs/plan/CLEANUP_0312.md. Điểm cần nhớ: tên module hiển thị lấy từ `window.TOV_MODULE_NAMES` (product_runtime.js), KHÔNG dùng `ALL_SCREENS[id].module/title` trên route sản phẩm; `consumer_mode.js` giờ lọc cả mã module trần ("M7 · …", "chờ M9 duyệt") và ghi chữ bắt được vào `TOV_CONSUMER.caught` — crawl in ra cột `caught` để sửa tận nguồn. `/studio` đếm màn bằng `studioCounts(ALL_SCREENS)`. Crawl: `errorCard` chỉ khớp thẻ lỗi chung (dòng "Chưa tải được bản đồ" là fallback đúng khi không có mạng ngoài).

## Hồ sơ đợt 2 (03/12, profile2) — XONG, lên prod 04/12 (`b64eb47`)
Research `docs/plan/PROFILE_RESEARCH.md`; làm `docs/plan/PROFILE_AUDIT.md` mục "Đợt 2". Điểm cần nhớ: `hard_allergies` giờ là HỢP (`self_allergies` ∪ thành viên ăn chung) do `validateProfilePatch` tính lại — code đọc `hard_allergies` như cũ; màn sửa dị ứng của mình phải ghi `self_allergies`. `consent_log`, `sessions_valid_after`, `gps_consent_at` chỉ server ghi. Logic bếp/không thích: `src/services/kitchenPrefs.js`.

## Hồ sơ đợt 3 (03/12, profile3) — XONG, lên prod 04/12 (`b64eb47`)
P2 của PROFILE_RESEARCH: mục tiêu kcal (ưu tiên mềm), chuỗi ngày/món mới thử, danh sách phiên theo thiết bị + đăng xuất từng phiên (token có `sid`, bản ghi M1 'session'), xóa tài khoản hạn chờ 14 ngày (POST /me/deletion, job `purgeDueDeletions` lúc khởi động + mỗi giờ; DELETE /me giữ xóa ngay). Ngôn ngữ/đơn vị bỏ qua (không có chuỗi tiếng Anh). Không migration. Chi tiết: PROFILE_AUDIT "Đợt 3". Worktree `wt/profile3`, DB test `tov_profile3`.

## Thứ tự việc
### 1. Phần 3 — khung web-app desktop (XONG 2026-11-30, xem APP_NAV_PLAN Trạng thái)
- Màn ≥1024px: `/` và `/app` hiện khung web-app có thanh bên trái: Trang chủ, Khám phá, Măm, Quán gần, Đã lưu, Tiện ích, Profile (+ Quản lý quán / Quản trị theo vai từ `GET /auth/me`, giống `ui-design/src/app_nav.js`). Nội dung là các màn có sẵn (không tạo màn mới).
- Bỏ lưới 18 tab desktop khỏi route sản phẩm; chuyển vào `/studio` (gated bằng `STUDIO_PASSWORD`, hiện chưa đặt trên Render nên `/studio` 404 là đúng).
- Đường dẫn thật + nút Back trình duyệt: server trả `index.html` cho `/app/*` (vd `/app/mon/DISH-D001`), history.pushState theo màn.
- Mobile <1024px giữ nguyên. Test tự động cho định tuyến và thanh bên theo vai.
### 2. Phần 4 — XONG 2026-11-30 (876bd56, deploy dep-dc6gqbkipgvc73ctvgp0; 99/99 màn đạt, docs/plan/CRAWL_101.md). Chữ mẫu "Anh Long" nháy lúc tải: ĐÃ SỬA 30/11 (f27aea5) — test #524 đỏ vì nó cắt `function config(id)`…`let originalStage` trong product_runtime.js rồi chạy trong vm không có `window`, mà dòng `window.appState.bootPending = false` nằm trong đoạn đó; dời dòng ra sau `let originalStage` (vẫn trước `paint()`). Spec gốc bên dưới để tham khảo.
- Desktop: lưới món nhiều cột, bản đồ cạnh danh sách quán, Măm chat cột giữa, Profile 2 cột; màn khác trong cột ~960px.
- Crawl đủ 101 màn (ID trong `ui-design/src/screens_*.js`) ở 1400px và 430px: không lỗi trang, không hiện mã màn, tới được từ menu theo vai (dùng `scripts/app-nav-bfs.cjs` làm gốc). Lưu ý 5 màn chỉ mở sau thao tác: M3-S07, M5-S05, M8-S02, W-S04, M20-S02.
- Sửa tồn đọng: tab dưới sáng nhầm "Saved" ở M4; pill "Dữ liệu demo" + nút lọc "Toàn quốc" trên Explore desktop; subtitle M4-S02 "PostGIS Geo Search"; hàng Tiện ích phải cuộn mới thấy ở 430px.
- Cập nhật `docs/LIVE_MODULES.md` mục điều hướng.
### 3. Tủ lạnh M18-S01 — chụp ảnh AI thêm nguyên liệu — XONG 2026-11-30 (458bac0, deploy dep-dc6h40mc6qcc73c84rig, prod kiểm OK; `POST /api/v1/fridge/photo`, docs/MAM_AI.md mục Tủ lạnh, tests/fridge-photo.test.js; npm test 558/558, test:db 187/187). Còn: thử trên điện thoại thật (camera), chưa có ảnh chụp ⚠️ dị ứng trên UI (đã có unit test). Spec gốc bên dưới.
- Nút "Chụp tủ lạnh / ảnh nguyên liệu" trong M18-S01 (không màn mới), chụp/chọn vài ảnh.
- Dùng lại `src/services/mamVision.js` (`POST /api/v1/chat/ingredients`, `LLM_VISION_MODEL`=gemini-2.5-flash-lite, `MAM_IMAGE_DAILY_LIMIT`) hoặc endpoint M18 mới dùng cùng service.
- Danh sách nguyên liệu SỬA ĐƯỢC (tên, số lượng ước, đơn vị, hạn dùng mặc định theo loại, bỏ chọn) → chỉ lưu khi user bấm xác nhận (API M18 có sẵn). Không lưu ảnh lên server. Xóa xuống dòng thô trước `JSON.parse`. Map tên về từ điển/allergenLexicon, cảnh báo ⚠️ nếu chạm dị ứng. Sau khi lưu làm mới gợi ý món từ tủ lạnh. Không có key/offline: ẩn nút hoặc báo rõ.
- Test parse/map/confirm/không lưu ảnh. Chi phí ước ~4–6đ/ảnh.
### 3b. Backlog-1 — XONG 2026-11-30 13:50 (prod ff958e7, deploy dep-dc6hm04ipgvc73d0i8jg live, /health healthy, postgres)
- Ảnh tủ lạnh: prompt cấm bao bì/vật chứa rỗng/đồ dùng; server `isNonFoodItem` (mamVision.js) bỏ "Chai nước rỗng", "Hộp nhựa", "Túi nilon", "Khay", "Ngăn tủ lạnh", "Nước lọc"…, giữ "Hộp sữa", "Nước ngọt", "Khay trứng"; trả `dropped_non_food`. Danh sách 2 cột ≥1024px. Chưa thử LLM live với ảnh thật có chai rỗng (chỉ unit test mock).
- "⏰ Sắp hết hạn – nấu ngay" (M18-S01): `use_soon` trong `GET /fridge/inventory`; món qua `buildCandidates` mode cook (món thiếu `market_cost_base` như DISH-110 bị loại vì chưa đủ công thức theo cổng chung). "Nấu Ngay" ở cảnh báo mở món đầu `use_soon`. `/fridge/suggestions` bỏ đồ uống + sai chế độ ăn. Trứng ghép theo loại.
- Còn: (đã làm ở Backlog-2 bên dưới).
- Render: deploy không kèm `commitId` có lúc dựng lại commit cũ — luôn gửi `{"commitId": "<sha main>"}`.
### 3c. Backlog-2 — XONG 2026-11-30 14:20 (prod af7e408, deploy dep-dc6i39nf3r2c73a67thg live, /health healthy, postgres; npm test 575/575, test:db 188/188)
- Món thiếu `market_cost_base`: prod DISH-101..112 NULL (cột thêm ở 002, không backfill) → migration `016_market_cost_backfill.sql` (idempotent, chỉ dòng NULL, giá trị từ seed.js; base_servings mặc định 2 → giá trị seed). Prod kiểm: DISH-110 = 70.000đ/3 người. 43 món demo (D002, D004…, D106) có công thức nhưng độ phủ giá <70% (`estimateCost`, bảng docs/data/market-prices.json) → KHÔNG tính (sẽ ra giá sai, vd Bún bò Nam Bộ 6.000đ). Thay vào đó `buildCandidates(..., { allow_unpriced_recipe: true })` chỉ ở đường tủ lạnh (M18 use_soon, gợi ý từ ảnh/nguyên liệu, chip chat) cho qua với `market_cost_known:false`, `market_cost_label:'chưa có giá đi chợ'`, price null, điểm −10. Hôm nay/chat có ngân sách/M11 không đổi (cần giá để lọc ngân sách) — lý do: ít rủi ro nhất.
- Đơn vị: `UNITS` (src/modules/m18.js) có lon/chai/hộp/củ/trái/nhánh/lát, trả trong `GET /fridge/inventory` `units`; UI M18 dùng danh sách server (fallback cùng nội dung); `VISION_UNITS` thêm lon.
- Chip "🧊 Dùng đồ trong tủ" (mam_chat.js: hàng gợi ý đầu + sau mỗi trả lời) gửi "Dùng đồ trong tủ lạnh" → `isFridgeIntent` (src/services/fridgeChat.js; hoặc body.intent='use_fridge') → `fridgePicks`/`rankFridgeDishes` (m18.js, cùng logic "Sắp hết hạn") → thẻ món (kind `fridge_dishes`, `suggestions`) + 1 câu LLM giải thích (kiểm: không món khác/giá/link; lỗi → câu code). Không token/tủ trống: `fridge_empty` + chip "🧊 Mở Tủ lạnh". LLM live prod: 1 lần OK (475 token).
- Ảnh: work/backlog-2-shots/ (430 + 1400 local, prod_*_430).

### 3d. M11 mâm cơm — XONG 2026-11-30 15:10 (prod 6cce139, deploy dep-dc6ifnuc6qcc73cc8jgg; npm test 583/583, test:db 188/188)
- Plan lưu `day.trays[slot] = [{ pos, role, meal|null, off? }]`; `day.meals[slot]` (món đầu mâm) + `day.skipped` giữ cho code cũ (`syncDay`). Plan cũ không có trays → `legacyTray` khi đọc (món một tô giữ nguyên 1 món, món mặn/canh vào đúng vị trí, bữa đã bỏ trống giữ tắt).
- Vai trò: `roleOf` (src/modules/m11_mam.js) — `dish.meal_role` nếu có, không thì quy tắc tên (chè/flan → tráng miệng; canh/súp → canh; phở/bún/mì/hủ tiếu/bánh*/xôi/cơm/cháo/miến → món đơn; rau/gỏi/nộm/dưa → rau; kho/chiên/nướng/rim/xào/chả/nem + thịt/cá/tôm/trứng/đậu → mặn; còn lại món đơn). Không migration (không cần cột).
- Gợi ý: cùng cổng an toàn (dị ứng/chế độ ăn/không đồ uống), giờ `allow_unpriced_recipe` (món chưa có giá chỉ khi không còn món có giá, hoặc user chọn); không trùng món trong bữa, tránh trùng trong ngày, ít dùng trong tuần trước; một bữa tối đa 1 canh/1 món đơn, ≤6 món.
- Còn: chỉ 1 món rau nấu được trong catalogue → Rau muống xào tỏi lặp; desktop vẫn là cột ~960px của web-app (thẻ ngày nhiều dòng), tab Live App cũ 'mealplan' đã đổi sang lưới 2–3 cột.

### 3e. Backlog-3 — XONG 2026-12-02 (prod 483aca9, deploy dep-dc7ncoivcj2c73ft7ls0; npm test 594/594, test:db 192/192)
- Giá: `docs/data/market-prices.csv` là NGUỒN CHÍNH (URL + câu trích + tháng mỗi dòng) → `node scripts/build-market-prices.mjs` → `.json`. `research-market-prices.mjs build` cần `--force` (sẽ ghi đè). `node scripts/price-demo-recipes.mjs [--dry] [--migration NNN]` chỉ điền món demo chưa có giá (độ phủ ≥85% + `marketCostSanity.js`), giữ định dạng file sinh. 24/43 món có giá; còn 19 món + 19 đồ uống "chưa có giá đi chợ". Migration 017.
- Món mới D107–D116 (7 rau + 3 canh): spec duyệt `docs/data/demo-dishes-added.json`, `node scripts/add-demo-dishes.mjs add --cache <dir Exa>` kiểm với trang nguồn (cache Exa ở work/b3/recipes/cache, không commit) rồi `migration 018_…`. 018 chỉ chèn khi DB đã có dòng demo (DB mới nhận từ seed).
- `research-recipes.mjs build` dựng lại từ cache (không có trong repo) với ngưỡng giá cũ 70% → sau build phải chạy lại hai script trên.
- Còn: món demo mới dùng ảnh mặc định (phở); dị ứng cá+hải sản → chỉ 2 rau/1 canh hợp lệ (lặp). DISH-105 lọt lọc dị ứng cá: ĐÃ SỬA (3h).

### 3f. ui-cook — XONG 2026-12-02 (prod 4123d33, deploy dep-dc7nk715efls7394c6dg live, /health healthy, postgres; npm test 607/607, test:db 192/192)
- M11-S01 ≥1024px: `layoutFor('M11-S01') = 'week'` (web_shell.js) → CSS `body.web-app-mode[data-web-layout="week"]` (app_shell.html): khung 1180px, `[data-m11-week]` lưới 2 cột, mỗi ngày một `[data-m11-daycard]` (thẻ ngày + mâm). live/m11.js chỉ bọc mỗi ngày trong một div `space-y-2` — 430px giống cũ, logic M11 không đổi. Test: tests/ui-m11-week-grid.test.js.
- "💬 Hỏi Măm khi nấu" (M2-S06 dưới khối thời gian, M2-S07 trên danh sách bước + nút 💬 từng bước): `POST /api/v1/dishes/:id/recipe/ask` (alias `/api/v1/recipes/:id/ask`, mở như /chat), `src/services/cookAsk.js`. LLM nhận công thức + bước + dị ứng/chế độ ăn; `sanitizeAnswer` bỏ câu chạm dị ứng (allergenLexicon; "Thay <dị ứng> bằng <an toàn>" thì chỉ kiểm vế thay) / phạm chay / link / giá / quán, thêm ⚠️; bỏ hết → câu code. Offline/LLM tắt/hết hạn mức → code từ dữ liệu công thức + "(Chế độ offline…)". Hạn mức chung `LLM_RATE_PER_HOUR` (m3.js `mamLlmLeft/chargeMamLlm`). Không migration. Test: tests/cook-ask.test.js. LLM live: 2 lần local + 1 lần prod OK (~780 token/câu, 1,3–1,5 s), 1 lần timeout (đã rơi về offline đúng).
- Còn: lửa/dấu hiệu chín offline chỉ có khi hướng dẫn ghi chữ (nhiều công thức không ghi → "mẹo chung"); bảng thay thế offline nhỏ (~40 dòng) cố định trong code; câu LLM nói thời gian có thể lệch nhẹ với công thức (prompt yêu cầu dùng đúng `phut`, chưa có kiểm code cho số phút).

### 3g. QA + nợ kỹ thuật (qa-tech) — XONG 2026-12-02 (prod bfc3298, deploy dep-dc7nmk15efls7394kfe0 live; npm test 610/610, test:db 192/192; báo cáo `docs/plan/QA_2026-12-02.md`)
- `server.js`: giới hạn body 1 MB cho `/api/v1/*`, 10 MB cho `/api/v1/chat` (chat kèm ảnh), `/chat/ingredients`, `/fridge/photo`; quá → 413 `payload_too_large` tiếng Việt (tests/body-limit.test.js).
- Prod không có tài khoản demo chủ quán/quản trị (SMS OTP chưa cấu hình) → QA vai đó chạy local (`ADMIN_PHONES=0900000001 MERCHANT_PHONES=0900000002`); prod chỉ kiểm cổng chặn khách (403 + thẻ đăng nhập).
- `scripts/crawl-screens.cjs`: BFS nhận `P2.saveProfile('M1-S04')`, chờ thêm `CRAWL_SLOW_MS` (3500) khi chạy với URL prod. Playwright không có trong package.json: cài riêng (`npm i playwright` ở thư mục tạm + `npx playwright install chromium` + `sudo npx playwright install-deps chromium`), chạy với `NODE_PATH=<tạm>/node_modules`.
- Đã xóa remote `wip/p4-bootpending`.

### 3h. allergen-fix — XONG 2026-12-02 (prod f23426e, deploy dep-dc7nuh95efls7395i8a0 live, /health healthy, postgres; npm test 614/614, test:db xanh theo lô ~196, gaps-live/m13 "deserialize" flaky chạy lại pass)
- `node scripts/audit-allergens.mjs` — so nhãn mọi món với tên nguyên liệu công thức + nguyên liệu chính catalogue + tên món (`allergenLexicon.js`). Mô tả/bước chỉ "xem lại" (danh sách `REVIEWED` trong script, có lý do); gợi ý mới chưa duyệt → exit 1. `tests/allergen-safety.test.js` giữ 0 thiếu nhãn.
- Guard: `effectiveAllergens(dish)` / `withEffectiveAllergens` / `inferredDishAllergens` trong `src/services/allergenLexicon.js` (chỉ thêm; `allergen_tags` không phải mảng = chưa khai báo, giữ nguyên). Dùng ở `buildCandidates`, `isDishSafeForUser`, M12 poll (snapshot + tên món), mamVision, M2 `allergy_conflicts` + `dish_allergy_conflicts` trong `/recipe/ask`, M10, M16, expansionServices, dishContract. `postgresRepository.dishFromRow` và `memoryRepository.listDishes/getDish` trả nhãn đã hợp (memory: sửa tại chỗ). Hệ quả: admin bỏ một nhãn mà nguyên liệu/tên món vẫn suy ra → đọc lại vẫn thấy (đúng quy tắc 4).
- Migration `019_allergen_backfill.sql`: 11 món, nối thêm nhãn thiếu (giữ thứ tự cũ), idempotent (tests/postgres/allergen-backfill.test.js).
- Test cũ đổi theo dữ liệu đúng: api.test QA-10 dùng hồ sơ ẩn danh (dị ứng tôm+đậu phộng thật), m7-live pause/resume dùng hồ sơ không dị ứng (CMP-701 = Bún bò Huế có mắm ruốc), w-live ẩn 3 món, ui-m2-real-data nạp catalogue demo.
- Còn/cần quyết: ROADMAP quyết định 13 (biến thể nêm muối, dairy D036/D054/D055, nguồn cho seed 101/104/108, mã sesame).

### 4. Việc tiếp theo: gzip/nén `/assets/*.js` (`tailwindcss.min.js` 407 KB không gzip chặn FCP — docs/plan/PERF_IMAGES.md).
### 5. Backlog và quyết định chờ chủ dự án: `docs/plan/ROADMAP.md` mục 4–5, tóm tắt ở `docs/plan/PROGRESS.md` mục 4. Blocker: Render API key sai workspace; LLM key sandbox không hợp lệ (test LLM live chỉ trên prod).

## Cần xác nhận với chủ dự án (từ 2026-11-29, chưa trả lời)
- Thử micro Măm trên điện thoại thật (mới thử giả lập Playwright). Đọc to trên prod chưa kiểm.
- Nhãn nút cũ M11 "🔄 Đổi món" đã đổi thành "🔄 Cả ngày" — đồng ý không?
- Vòng quay web đã đổi từ `/suggestions/game` sang `/suggestions/spin` — đồng ý không?
- "Thực đơn" anh nói là Thực đơn tuần (M11) hay Quay món (M3-S03)? Đã làm cả hai.
- Desktop Phần 3: thanh bên trái (mặc định) hay giống app nhưng rộng hơn? Đặt `STUDIO_PASSWORD`?
- Voice: giữ Web Speech API trình duyệt (miễn phí) hay STT phía server?

## Deploy
- Render service `srv-dbur1uom7kps73d88690`, branch `main`. Auto-deploy khi push đã chạy lần 2026-12-04 (~11 phút) — sau push vẫn kiểm deploy mới nhất. Trigger tay: `POST https://api.render.com/v1/services/srv-dbur1uom7kps73d88690/deploys` với `{"commitId": "<sha main>"}` bằng Render API key của chủ dự án (key hiện có thuộc workspace khác → 404, cần key mới), chờ `live`, kiểm `/health` (phải `healthy`, db `postgres`). Ghi mỗi lần lên prod vào `docs/plan/DEPLOY_HISTORY.md`.
- Prod env có: JWT_SECRET, DATABASE_URL, DB_AUTO_MIGRATE, NODE_ENV, LLM_* (CometAPI), LLM_VISION_MODEL. Không commit key.

## Lịch sử
Bảng đầy đủ: `docs/plan/ROADMAP.md` mục 1, `docs/plan/DEPLOY_HISTORY.md` (mỗi lần deploy) và `git log`. Chi tiết từng phần: mục "Trạng thái" trong `docs/plan/APP_NAV_PLAN.md`.
