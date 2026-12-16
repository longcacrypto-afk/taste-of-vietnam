# Tiến trình dự án — Taste of Vietnam ("Hôm nay ăn gì")

Cập nhật: 2026-12-16 19:50 (+07). Prod `main` = **`7cb752b`** — https://taste-of-vietnam.onrender.com (Editorial React v2 tại `/` khi `UI_MODE=v2` và luôn sẵn tại `/v2`).
Tài liệu liên quan: [ROADMAP](ROADMAP.md) (chi tiết từng hạng mục + quyết định chờ) · [DEPLOY_HISTORY](DEPLOY_HISTORY.md) (mỗi lần lên prod) · [HANDOFF](HANDOFF.md) (bàn giao cho agent) · [APP_NAV_PLAN](APP_NAV_PLAN.md) · quy tắc chung: [`AGENTS.md`](../../AGENTS.md).

## 1. Mục tiêu
App gợi ý món/quán Việt (Biên Hòa trước) chạy thật trên web/PWA: 99 màn thiết kế gốc + 12 tab desktop đều dùng dữ liệu thật (không bịa), dị ứng lọc cứng 100%, Măm AI chỉ giải thích dữ liệu từ DB, dịch vụ ngoài chưa có thì mô phỏng có nhãn sandbox, dữ liệu demo có cờ `is_demo` và xóa được. Không thêm màn mới; mọi chữ hiển thị tiếng Việt. Flutter (`mobile-flutter/`) đóng băng.

## 2. Trạng thái hiện tại (prod `b64eb47`)
- **99 màn + 12 tab desktop live** (W + M1–M20). Desktop ≥1024px là khung web-app (thanh bên theo vai), `/app/*` có đường dẫn thật; `/studio` cần `STUDIO_PASSWORD` (chưa đặt → 404 là đúng).
- Crawl 99 màn × 4 vai (khách, người dùng, chủ quán, quản trị) × 430/1400 px: **792/792** lượt mở đạt, 0 ảnh vỡ ([CRAWL_101](CRAWL_101.md), [CLEANUP_0312](CLEANUP_0312.md), [PERF_IMAGES](PERF_IMAGES.md)).
- Test trên `b64eb47`: `npm test` **721/721**; `npm run test:db` **214/215** (1 test flaky đã biết — lỗi runner "Unable to deserialize cloned data", chạy lại thì qua); crawl **792/792**.
- `/app` gzip ~384 KB (trước tách ảnh 2,10 MB). Migration mới nhất trên prod: 025.

| Nhóm | Module | Trạng thái | Tài liệu |
|---|---|---|---|
| Web | W-S01..S05 | Live; đếm theo total + Xem thêm, W-S03 định lượng/chi phí/bước nấu | [SWEEP_CORE](SWEEP_CORE.md) |
| Core | M1 Hồ sơ khẩu vị | Live, đủ 3 đợt: ảnh đại diện, khẩu vị, hộ ăn (dị ứng người ăn chung lọc cứng), không thích, Bếp của tôi, địa chỉ, đồng ý từng mục đích, phiên theo thiết bị, mục tiêu kcal, xóa tài khoản hẹn 14 ngày | [PROFILE_AUDIT](PROFILE_AUDIT.md), [PROFILE_RESEARCH](PROFILE_RESEARCH.md) |
| Core | M2 Khám phá món ngon | Live; công thức 141/146 + 10 món rau/canh mới, chế độ nấu, "💬 Hỏi Măm khi nấu"; món mở trực tiếp báo xung đột dị ứng | `docs/RECIPES_COOKING.md` |
| Core | M3 Gợi ý bữa ăn / Măm AI | Live, LLM thật (gemini-2.5-flash-lite qua CometAPI): chat kiểu ChatGPT, ảnh, nhiều hội thoại, giọng nói, chip tủ lạnh; vòng quay thống nhất | `docs/MAM_AI.md` |
| Core | M4 Quán quanh bạn, M5 Thưởng thức | Live; thực đơn quán lọc cứng dị ứng, Apple Maps thật, bản đồ Leaflet | [SWEEP_CORE](SWEEP_CORE.md) |
| Ops | M6 Cổng Quán, M7 Quảng bá | Live: nhận quán có bằng chứng → quản trị duyệt; chỉ thao tác quán của mình; đặt bàn/đánh giá trong M6-S02 | [PARTNER_AUDIT](PARTNER_AUDIT.md), [SWEEP_OPS](SWEEP_OPS.md) |
| Ops | M9 Quản trị nội dung, M10 Phân tích, M17 Du lịch & thương hiệu | Live: số liệu thật, món/quán/người dùng, claim có audit, dọn demo 2 bước (migration 021) | [SWEEP_OPS](SWEEP_OPS.md) |
| Plan | M8 Thông báo, M11 Thực đơn & đi chợ, M12 Ăn nhóm, M13 Đặt bàn, M14 Câu chuyện món, M15 Hành trình, M16 Dịch thực đơn | Live; M11 mâm cơm (mặn + canh + rau), lưới 2 cột desktop; M13/M8 khớp Cổng Quán | [SWEEP_PLAN](SWEEP_PLAN.md) |
| Mở rộng | M18 Tủ lạnh, M19 Dinh dưỡng, M20 Bếp cộng đồng | Live; M18 chụp ảnh AI, "Sắp hết hạn – nấu ngay"; M20 không bịa calo/like (migration 025) | `docs/MAM_AI.md`, [SWEEP_OPS](SWEEP_OPS.md) |
| An toàn | Dị ứng toàn app | Audit 168 món/đồ uống, guard `effectiveAllergens` mọi đường gợi ý + repository | [ALLERGEN_AUDIT](ALLERGEN_AUDIT.md) |

## 3. Đã xong theo đợt
(Chi tiết commit/deploy: [DEPLOY_HISTORY](DEPLOY_HISTORY.md); chi tiết tính năng: [ROADMAP](ROADMAP.md) mục 1.)
- **26–27/11** — Mở toàn bộ module ngoài core bằng live-module kit (prod `403c4b6`).
- **28/11** — Core filters + thời tiết thật; danh mục demo 106 món + 40 đồ uống; Măm AI.
- **29/11** — Công thức + chế độ nấu; Măm small talk/trí nhớ; chat kiểu ChatGPT + ảnh + nhiều hội thoại; Phần 1–2 điều hướng; giọng nói Măm; M11 chọn món.
- **30/11** — Phần 3 khung web-app desktop; Phần 4 bố cục rộng + crawl 99/99; Tủ lạnh ảnh AI; Backlog-1, Backlog-2 (migration 016); M11 mâm cơm.
- **02/12 sáng** — Backlog-3 giá chợ có nguồn + 10 món rau/canh (017/018); ui-cook; QA prod + giới hạn body; allergen-fix (019).
- **02/12 chiều – 04/12** (lên prod cùng `b64eb47`) — Hồ sơ đợt 1–3, Khu Quản trị (021), Cổng Quán; rà soát 3 nhóm core/plan/ops (023, 025); cleanup 03/12; tách ảnh khỏi `/app`.
- **2026-12-16 (`7cb752b`)** — Hoàn thiện giao diện Editorial React v2 (`web/dist`), 147 màn Figma 1:1, đường dẫn tiếng Anh `/v2/*` & `UI_MODE=v2`, `Ctrl+K`, `VI | EN`, PWA icons/manifest, nối Admin CMS nhập liệu thật (`/partner` → Admin CMS: thêm món/quán, nhập CSV dry-run, duyệt claim/báo cáo, RBAC, xóa demo 2 bước, Audit Log) và `OTP_SANDBOX=true` để test online (`npm test` 729/729 PASS).

## 4. Việc tiếp theo
1. **Gzip/nén `/assets/*.js`** — `tailwindcss.min.js` 407 KB không gzip đang chặn FCP (sau tách ảnh, DOMContentLoaded 4G chậm 4,5 s nhưng FCP gần như không đổi). Xem [PERF_IMAGES](PERF_IMAGES.md) "Việc tiếp".
2. Backlog trong [ROADMAP](ROADMAP.md) mục 4: tính năng AI còn lại (ảnh món → calo, hóa đơn chợ → tủ lạnh, thực đơn theo ngân sách, chụp menu → dịch, mã vạch, nhãn → dị ứng); ảnh món trong bảng chọn M11; thử micro/camera trên điện thoại thật; thử LLM live với ảnh chai rỗng; đăng nhập Phone/Zalo/Apple (cần thông tin ngoài).
3. **Quyết định còn chờ chủ dự án** (đầy đủ ở [ROADMAP](ROADMAP.md) mục "Quyết định chờ anh" và mục 5):
   - Ảnh món dùng chung (7 món core dùng ảnh món khác) → NULL "Chưa có ảnh" rồi tìm ảnh có giấy phép?
   - `places.is_demo` + pill "Dữ liệu demo" cho 8 quán seed?
   - Combo 4 người đang gắn giá món đơn (Bò hầm 240.000đ/người) — tách combo khỏi giá món?
   - Dị ứng (QĐ 13): biến thể "nêm muối" cho rau/canh chỉ vướng nước mắm; `dairy` cho D036/D054/D055; nguồn cho seed 101/104/108; thêm mã `sesame`.
   - Hồ sơ (QĐ 14/14b/14c): mặc định đồng ý AI = tắt theo Luật 91/2025?; dữ liệu dinh dưỡng; nơi lưu ảnh đại diện; hạn chờ xóa 14 ngày, đăng nhập lại có hủy xóa, cảnh báo vượt kcal.
   - Cổng Quán (QĐ 15): nhà cung cấp SMS/Zalo; SĐT/email cho tài khoản chủ quán/quản trị thật trên prod (`scripts/grant-role.mjs`).
   - Rà soát nhóm plan (QĐ 16): quán mới duyệt tự nhận đặt bàn?; M16 dịch bằng từ điển hay LLM?; nguồn biến tấu miền thứ 3 cho M14-S02.
   - Giá chợ (QĐ 11): tìm thêm giá cho 19 món demo còn thiếu?
   - Cũ (QĐ 1–10, 12): ngân sách mặc định 70.000đ/người, cooldown 72 giờ hay 3 ngày, tên "Măm AI", `STUDIO_PASSWORD` / `PAYMENTS_SANDBOX` trên Render, v.v.

## 5. Blocker
- **Render API key** hiện có thuộc workspace Render khác (gọi service Taste of Vietnam trả 404) → không trigger deploy/kiểm deploy bằng API được; hiện dựa vào autoDeploy khi push `main`. Cần chủ dự án lưu lại key của workspace chứa `srv-dbur1uom7kps73d88690`.
- **LLM key trong sandbox không hợp lệ** → test LLM live (vd ảnh chai rỗng, câu trả lời Hỏi Măm) chỉ chạy được trên prod; local dùng mock/offline.
- Quyền push GitHub phụ thuộc token chủ dự án cấp; khi 401/403 thì commit local + gửi `git bundle`.
- Prod chưa có tài khoản chủ quán/quản trị thật → QA các vai đó chạy local.
