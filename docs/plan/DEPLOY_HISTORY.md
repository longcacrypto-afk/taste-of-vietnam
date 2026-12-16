# Lịch sử triển khai lên prod — Taste of Vietnam

Cập nhật: 2026-12-16 22:10 (+07). Prod: https://taste-of-vietnam.onrender.com — Render service `srv-dbur1uom7kps73d88690`, branch `main`, free plan.
Hiện tại prod chạy **`8e33247`** (từ 2026-12-16 22:10 +07).

Nguồn: `git log --first-parent origin/main`, `docs/plan/ROADMAP.md`, `docs/plan/HANDOFF.md`, `docs/plan/APP_NAV_PLAN.md` (mục Trạng thái), `docs/plan/QA_2026-12-02.md`, nhật ký làm việc của Hark.
Quy ước giờ: mọi giờ là giờ Việt Nam (+07). Giờ ghi rõ = giờ đã ghi lại lúc deploy xong (prod live). Mốc ghi "(theo ngày commit)" = không có giờ deploy chắc chắn, lấy giờ commit của sha đó trên `main` (deploy xảy ra ngay sau đó, ít phút).
"Tay qua API" = gọi `POST https://api.render.com/v1/services/srv-dbur1uom7kps73d88690/deploys` với `{"commitId": "<sha main>"}`, chờ `live`, kiểm `/health` (`healthy`, db `postgres`). "Tự deploy" = Render autoDeploy khi push `main`.

## Bảng triển khai

| # | Thời điểm (+07) | Commit `main` | Nội dung | Migration mới | Cách deploy / deploy id | Ghi chú, sự cố |
|---|---|---|---|---|---|---|
| 1 | 2026-11-27 12:13 | `403c4b6` | Mở toàn bộ module ngoài core (W, M6–M8, M10–M20) bằng live-module kit (`module_records`, route registry, UI live registry); 99 màn + 12 tab desktop chạy dữ liệu thật | 012 (`module_records`) | Tay qua Render API | Dữ liệu demo module seed lên DB prod. Trước đó push bị 403 (token không đủ quyền), phải chờ token mới. Chi tiết: `docs/LIVE_MODULES.md` |
| 2 | 2026-11-28 13:20 | `48f619b` | Core filters + thời tiết thật Open-Meteo + flags (merge `a732ed5`); danh mục demo 106 món + 40 đồ uống (`is_demo`, pill "Dữ liệu demo") | 013, 014 | Deploy + seed danh mục demo lên prod **chạy tay** (`node src/db/seedCatalog.js` với DATABASE_URL prod) | Seed chỉ tự chạy khi DB rỗng nên prod phải seed tay. Push trước đó lại 403 cho tới khi chủ dự án lưu token mới. `docs/DEMO_CATALOG.md` |
| 3 | 2026-11-28 13:50 | `3c314c0` | Măm AI (M3-S04): LLM qua CometAPI (gemini-2.5-flash-lite) bóc intent JSON + giải thích, fallback offline | — | Deploy sau push `main` (cách trigger không ghi lại) | Prod chat ở chế độ offline tới khi chủ dự án đặt `LLM_API_KEY` trên Render (đã có lúc #4). `docs/MAM_AI.md` |
| 4 | 2026-11-29 12:27 | `10735ee` | Công thức M2-S06 + chế độ nấu M2-S07 (scaler, nhiều hẹn giờ); Măm small talk, trí nhớ theo user, lịch sử ăn uống | 015 | Deploy sau push `main` | Prod: Măm AI chạy LLM thật, 141 công thức được seed, thêm 14 nhãn dị ứng. `/studio` khóa tới khi đặt `STUDIO_PASSWORD`. `docs/RECIPES_COOKING.md` |
| 5 | 2026-11-29 15:24 | `6c80de8` | Măm chat kiểu ChatGPT + gửi ảnh (vision nguyên liệu, `ac89eb5`) + nhiều cuộc trò chuyện (☰ Lịch sử, 6 h tự mở mới, 30 tin/trang, 50 cuộc/90 ngày) | — | `dep-dc5u267f3r2c738984dg` | Push `main` = `feat/live-modules`. Hội thoại lưu trong `module_records` (không cần migration) |
| 6 | 2026-11-29 16:43 (theo ngày commit) | `6fd9679` | Phần 1 điều hướng: hàng "Tiện ích" trên Trang chủ, mục theo vai trong Hồ sơ | — | `dep-dc5v7o5g1s2s73bppgr0` | Xác nhận live trước 17:05. `docs/plan/APP_NAV_PLAN.md` |
| 7 | 2026-11-29 17:02 (theo ngày commit) | `584d080` | Phần 2: Quán gần đủ quán, "Xem thêm", thẻ Toàn quốc, desktop Explore lọc dị ứng | — | `dep-dc5vgbqjnfac73e2i4u0` | Xác nhận live trước 17:05 |
| 8 | 2026-11-29 17:37 (theo ngày commit) | `66baf57` | Vòng quay app/web thống nhất; giọng nói Măm (mic vi-VN + đọc trả lời) | — | `dep-dc600pd6e07s73cbesfg` | Micro mới thử giả lập, chưa thử điện thoại thật |
| 9 | 2026-11-29 17:45 (theo ngày commit) | `792642a` | M11 Thực đơn tuần: chọn/ghim/xóa món từng bữa | — | `dep-dc604mu1egvs73dh7jlg` | Docs `f508a17` (AGENTS.md, docs/plan) push sau, không cần deploy |
| 10 | 2026-11-30 11:57 (theo ngày commit) | `6da3088` | Phần 3: khung web-app desktop (thanh bên theo vai, `/app/*` + Back, lưới 18 tab chỉ ở `/studio`) | — | `dep-dc6g4hm1egvs73f16jng` | Cùng buổi lịch tự động của Hark tạm dừng (hết credit), bàn giao qua `HANDOFF.md` |
| 11 | 2026-11-30 ~12:50 | `876bd56` | Phần 4: bố cục rộng ≥1024px, crawl 99/99 màn ở 1400/430 px | — | `dep-dc6gqbkipgvc73ctvgp0` | Lỗi nháy chữ mẫu lúc tải để lại, sửa ở #13 |
| 12 | 2026-11-30 13:06 (theo ngày commit) | `0f6db45` (code `458bac0`) | Tủ lạnh M18-S01: 📸 chụp ảnh AI → danh sách nguyên liệu sửa được | — | `dep-dc6h40mc6qcc73c84rig` | Chưa thử camera điện thoại thật |
| 13 | 2026-11-30 13:46 | `ff958e7` | Backlog-1: hết nháy "Anh Long", ảnh tủ lạnh lọc thứ không phải nguyên liệu, "⏰ Sắp hết hạn – nấu ngay", trứng ghép đúng loại | — | Tay qua API, `dep-dc6hm04ipgvc73d0i8jg` | **Sự cố:** deploy không kèm `commitId` có lúc dựng lại commit cũ → từ đây luôn gửi `{"commitId": "<sha main>"}` |
| 14 | 2026-11-30 14:15 | `af7e408` | Backlog-2: điền chi phí đi chợ DISH-101..112, đơn vị "lon", chip "🧊 Dùng đồ trong tủ" trong Măm chat | 016 | Tay qua API, `dep-dc6i39nf3r2c73a67thg` | Prod kiểm DISH-110 = 70.000đ/3 người |
| 15 | 2026-11-30 14:39 | `6cce139` | M11 mâm cơm: trưa/tối = mặn + canh + rau, sáng = món đơn; chi phí không đoán giá | — | Tay qua API, `dep-dc6ifnuc6qcc73cc8jgg` | Dữ liệu plan cũ migrate mềm trong code |
| 16a | 2026-12-02 08:36 (theo ngày commit) | `483aca9` | Backlog-3: bảng giá chợ có nguồn (24/43 món demo có giá), 10 món rau/canh D107–D116 | 017, 018 | Tay qua API, `dep-dc7ncoivcj2c73ft7ls0` | 4 lần deploy trong buổi sáng 02/12 (16a–16d) |
| 16b | 2026-12-02 ~08:55 (theo ngày commit) | `9034843` (code `4123d33`) | ui-cook: M11 lưới 2 cột desktop + "💬 Hỏi Măm khi nấu" | — | Tay qua API, `dep-dc7nk715efls7394c6dg` | |
| 16c | 2026-12-02 08:58 (theo ngày commit) | `bfc3298` | QA prod + giới hạn body server (1 MB JSON, 10 MB route ảnh, 413 tiếng Việt) | — | Tay qua API, `dep-dc7nmk15efls7394kfe0` | Báo cáo `docs/plan/QA_2026-12-02.md` |
| 16d | 2026-12-02 09:18 | `26df419` (code `f23426e`) | allergen-fix: DISH-105 thiếu nhãn cá → audit toàn danh mục, guard `effectiveAllergens` mọi đường gợi ý | 019 | Tay qua API, `dep-dc7nuh95efls7395i8a0` | Prod kiểm: người dị ứng cá không còn thấy DISH-105. Sau mốc này mất quyền push GitHub và Render API key đang dùng thuộc workspace khác → **prod đứng ở `26df419` tới 04/12** |
| 17 | 2026-12-04 10:38 | `b64eb47` | 70 commit (18 commit first-parent) từ `wip/integ-0212`: Hồ sơ đợt 1–3, Khu Quản trị, Cổng Quán, rà soát 02/12 (core/plan/ops), cleanup 03/12, tách ảnh khỏi `/app` (gzip 2,10 MB → ~375–384 KB) | 021, 023, 025 | **Tự deploy** (Render autoDeploy khi push `main` bằng PAT mới), ~11 phút | Migration chạy tự động qua `DB_AUTO_MIGRATE`; `/health` healthy. 03/12 push từng 403 và Render API 404 (key của workspace khác) → đã gửi bundle thay thế |
| 18 | 2026-12-16 19:50 | `7cb752b` | Giao diện Editorial React 19 + Vite 6 + Tailwind v4 (`web/dist`, `/v2/*` & `UI_MODE=v2` cho `/`), English i18n URL slugs, `Ctrl+K` Quick Search, `VI \| EN` toggle, PWA icons (`icon-192.png`, `icon-512.png`, `/v2/manifest.json`), nối Admin CMS nhập liệu thật (`/api/v1/admin/*`) & `OTP_SANDBOX=true` theo duyệt của chủ dự án | — | **Tự deploy** (Render autoDeploy khi push `main`) | `npm test` 729/729 PASS; `web/dist` commit sẵn tránh OOM 512MB RAM. Nếu Render service cấu hình env tay, cần bật `UI_MODE=v2`, `OTP_SANDBOX=true`, `ADMIN_PHONES=0900000001` trên Render Dashboard |
| 19 | 2026-12-16 22:10 | `8e33247` | Thiết kế lại toàn bộ UI theo chuẩn app tiêu dùng hiện đại học từ Mobbin (DoorDash, CREME, sweetgreen, Swiggy, Wolt, Grubhub, Gemini, Linear): bỏ serif/nền kem, chuyển `Plus Jakarta Sans`, trắng `#FFFFFF` / than chì `#0B0B0D`, thanh tìm kiếm giữa navbar 64px, Home category strip + công tắc `Đi ăn \| Tự nấu`, Explore 4 cột toàn chiều rộng | — | **Tự deploy** (Render autoDeploy khi push `main`) | `npm test` 729/729 PASS; Chrome QA 1440px & 430px 0 lỗi console / 0 ảnh vỡ |

## Trước khi Hark tiếp nhận (2026-11-18 → 2026-11-26)
Prod đã tồn tại trên cùng service từ đội phát triển trước (Flutter + PWA). `docs/DELIVERY_TRACKER.md` ghi "live production" `8b97d99` (2026-11-21) và `78a3d62` (2026-11-22); các PR #1–#23 merge vào `main` 2026-11-25..26. Không có giờ deploy hay deploy id cho giai đoạn này — chỉ tham khảo, chưa kiểm.

## Bài học vận hành
- Luôn gửi `commitId` khi deploy bằng Render API (sự cố 30/11).
- AutoDeploy đã chạy được ở lần 04/12 (~11 phút), nhưng trước đó không chắc chạy → sau push vẫn kiểm deploy mới nhất trên Render và `/health`.
- Migration chạy lúc khởi động (`DB_AUTO_MIGRATE=true`); seed danh mục chỉ khi DB rỗng — dữ liệu demo mới phải có migration idempotent (như 017/018/019) hoặc seed tay.
- Khi thiếu quyền push (401/403) hoặc Render key sai workspace (404): commit local, gửi `git bundle`, không thử cách khác.
- Đổi tài liệu (`docs/`) không cần deploy; nếu autoDeploy chạy cũng vô hại.
