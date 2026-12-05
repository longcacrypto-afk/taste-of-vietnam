# AGENTS.md — hướng dẫn cho AI agent làm việc trên Taste of Vietnam

Đọc file này trước khi sửa code. Kế hoạch và tiến độ chi tiết: `docs/plan/` — tổng quan `docs/plan/PROGRESS.md`, chi tiết `docs/plan/ROADMAP.md`, lịch sử lên prod `docs/plan/DEPLOY_HISTORY.md`, bàn giao `docs/plan/HANDOFF.md`.

## Sản phẩm
"Hôm nay ăn gì" — app gợi ý món/quán Việt (Biên Hòa trước), có Măm AI (chat), công thức + chế độ nấu, tủ lạnh, thực đơn tuần, đặt bàn, v.v.
- Prod: https://taste-of-vietnam.onrender.com (Render, branch `main`, free plan).
- `/app` = UI điện thoại (mọi độ rộng). `/` ở màn rộng = Live App desktop (đang chuyển sang khung web-app, xem Phần 3). `/studio` = xem UI cho team (cần env `STUDIO_PASSWORD`).
- Spec gốc: `docs/PRODUCT_SPEC_v0.1.md`, `docs/UI_UX_DESIGN_SPEC.md`, `docs/TECHNICAL_HANDOFF_SPEC.md`.

## Cấu trúc
- `server.js`, `src/` — backend Node 20 (không framework). `src/modules/m<NN>.js`, `w.js` tự được nạp (xem `docs/LIVE_MODULES.md`). `src/services/` — mamAi, mamTalk, mamMemory, mamConversations, mamVision, recipeScaler, allergenLexicon, eatingHistory, llmClient.
- `src/db/migrations/` — SQL Postgres (PostGIS bắt buộc, pgvector tùy chọn). `module_records` cho dữ liệu module (memory store + PG).
- `ui-design/src/*.js|*.html` — nguồn UI; `node ui-design/build.js` sinh `ui-design/index.html` (**được commit**, Render phục vụ file này). Luôn build và commit index.html cùng thay đổi UI.
- `mobile-flutter/` — **đóng băng, không sửa**.
- `docs/` — tài liệu từng phần (MAM_AI, RECIPES_COOKING, DEMO_CATALOG, LIVE_MODULES, CORE_FILTERS_WEATHER, M*_*.md).

## Chạy và test
```bash
npm ci
npm test                                   # unit/UI tests (~539)
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/tov_test npm run test:db   # Postgres tests (~187)
node ui-design/build.js                    # build UI
PORT=4000 node server.js                   # server local (DB_AUTO_MIGRATE, DATABASE_URL tùy chọn)
npm run db:migrate && npm run db:seed      # khi có migration/seed mới
```
- Lỗi runner "Unable to deserialize cloned data" trong test:db là flaky đã biết: chạy lại một lần.
- Biến môi trường: xem `render.yaml` và `docs/MAM_AI.md` (LLM_*, LLM_VISION_MODEL, MAM_IMAGE_DAILY_LIMIT, MAM_CONVERSATION_IDLE_HOURS, SEED_DEMO_CATALOG, SEED_DEMO_MODULES, PAYMENTS_SANDBOX, REQUIRE_SAFETY_APPROVAL, STUDIO_PASSWORD...). Không bao giờ commit key/token.

## Quy tắc của chủ dự án (bắt buộc)
1. Không thêm màn mới. Control nhỏ (nút, drawer, sheet) trong màn có sẵn thì được. Giữ mọi phần tử UI gốc.
2. Không bịa dữ liệu trong UI. Dữ liệu demo chỉ ở seed, có `is_demo: true`, hiện pill "Dữ liệu demo", xóa được bằng lệnh.
3. Dịch vụ ngoài chưa có (VietQR/PayOS, SMS, push, MoMo/ZaloPay, Health...) phải mô phỏng có nhãn sandbox; không bao giờ nói tiền đã chuyển.
4. Dị ứng lọc cứng 100% (thêm flag được, bỏ flag không được). Đồ uống không bao giờ là gợi ý bữa ăn.
5. Tối đa 1/3 slot tài trợ, có nhãn "Tài trợ". Chỉ gợi ý quán đã xác minh, không tạm dừng, đang mở.
6. Măm AI: LLM chỉ bóc intent (JSON) và giải thích 3 phương án lấy từ DB; không bịa tên quán, địa chỉ, giá, món. Món nhận diện từ ảnh phải được người dùng xác nhận trước khi lưu; ảnh không lưu lên server.
7. Không hiện mã màn (M3-S04...) trên route sản phẩm (`consumer_mode.js`).
8. Không merge/push/deploy phần lớn khi chủ dự án chưa duyệt. Tiếng Việt cho mọi chữ hiển thị.

## Quy trình làm việc
- Làm trên branch `feat/<tên>` từ `main`, PR/merge vào `main` khi test xanh. Commit message rõ ràng (vd `feat(m11): ...`, `fix(mam): ...`).
- Mỗi thay đổi: test mới cho hành vi mới, `npm test` + `test:db` xanh, build index.html, chụp ảnh 430px và 1400px để tự kiểm.
- Cập nhật tài liệu liên quan và mục "Trạng thái" trong `docs/plan/APP_NAV_PLAN.md` hoặc `docs/plan/ROADMAP.md`.
- Mỗi lần lên prod: thêm một dòng vào `docs/plan/DEPLOY_HISTORY.md` (giờ +07, sha `main`, nội dung, migration, cách deploy, sự cố) và cập nhật `docs/plan/PROGRESS.md`.
- **Phối hợp:** Hark (agent chính của chủ dự án) có lịch chạy tự động ngày 2026-11-30 (xem ROADMAP). Trước khi bắt đầu, `git pull` và đọc mục Trạng thái để tránh làm trùng; ghi tên phần bạn nhận vào ROADMAP (mục "Đang làm") và push sớm.
