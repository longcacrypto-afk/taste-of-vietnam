# Dọn lỗi còn sót sau đợt rà soát 02/12 — 2026-12-03 (nhánh `wip/cleanup` từ `wip/integ-0212` 31f5422)

Nguồn việc: mục "còn lại" / "Chuyển nhóm khác" của `SWEEP_CORE.md`, `SWEEP_PLAN.md`, `SWEEP_OPS.md`, `CRAWL_101.md`. Bỏ qua mọi mục "cần anh quyết" và ROADMAP mục 5. Không migration, không đụng màn Hồ sơ M1-S09/S10 (agent profile3 đang làm), không push/deploy.
Môi trường: server local port 4820, DB `tov_cleanup_app` (seed demo, `DB_AUTO_MIGRATE`), test:db DB `tov_cleanup`. Ảnh trước/sau: `work/cleanup/` (thư mục project, không trong repo).

## Đã sửa
| # | Lỗi (nguồn) | Trước | Sửa | Test |
|---|---|---|---|---|
| 1 | Thẻ lỗi/tải chung lộ mã module (SWEEP_OPS, CRAWL_101 "Chuyển nhóm khác") | `product_runtime.js` `stateHtml` lấy tiêu đề `ALL_SCREENS[id].module` → "M7 · Quảng bá & Chiến dịch", "M18 · Tủ Lạnh AI & IoT"… khi màn không tự dựng được tiêu đề (màn desktop M6/M7/M9/M10/M17) và API lỗi. `consumer_mode.js` chỉ lọc mã màn `Mx-Syy`, không lọc mã module trần | **Gốc:** `MODULE_NAMES` (tên tiếng Việt cho W, M1–M20, `window.TOV_MODULE_NAMES`) + `screenLabel(id)` — thẻ chung không bao giờ đọc nhãn studio/mã/ID. **Lưới an toàn mọi màn:** `consumer_mode.js` lọc thêm mã module trần: "M7 · …"/"M18: …" bỏ mã + dấu ngăn, "(M6–M7)" bỏ, "chờ M9 duyệt" → tên module; không đụng id trong code (`P2.live.M11`, "M12A"). Chữ bị lưới bắt được ghi vào `TOV_CONSUMER.caught` để crawl báo nguồn còn sót. `/studio` giữ nguyên (consumer_mode không chạy ở đó) | `tests/cleanup-0312.test.js` 1a, 1b (mọi nhãn `module:` của 99 màn qua `clean()` không còn mã) |
| 2 | `/studio` thanh đầu "93 Màn Hình & 17 Module" (SWEEP_OPS, CRAWL_101) | Số viết tay: "93 Màn Hình & 17 Module Hoàn Chỉnh (M1–M17)", "16 Expansion (M11–M17)", nút "Studio Thiết Kế (93 Màn Hình Spec)", title "93-Screen"; nơi khác "99 Màn"/"20 Modules" viết tay | `studioCounts(ALL_SCREENS)` trong `app_shell.html` đếm theo registry: "99 Màn Hình & 20 Module (M1–M20)", "40 Mobile MVP · 5 Consumer Web · 17 Merchant & Ads · 15 Admin & Analytics · 22 Expansion (M11–M20)"; mọi chỗ đếm khác (danh mục, Master Wall) dùng cùng hàm | test 2 (đếm 99/20/40/5/17/15/22, thêm màn M21 → 21 module, không còn số viết tay) |
| 3 | Nút Apple Maps dùng ký tự logo Apple U+F8FF (SWEEP_CORE "Ảnh chụp cuối") | M5-S03 hiện ô vuông trên Android/Chromium (crawl trước: `pua: U+F8FF` ở M5-S03 mọi vai) | "🧭 Apple Maps" (emoji la bàn, có trên mọi nền tảng; nút Google Maps vẫn "🗺️") | test 3 (không ký tự vùng riêng U+E000–U+F8FF trong mọi file nguồn UI và index.html); crawl kiểm `pua` |
| 4 | Bong bóng Măm chat M3-S04 chưa có pill "Dữ liệu demo" (SWEEP_CORE M3-S05 "còn lại") | Thẻ phương án trong bong bóng chat không có pill, chỉ màn M3-S05 có | `MAM_CHAT_CORE.isDemoOption`: món `is_demo` hoặc 1 trong 8 quán demo PLACE-401..408 (docs/DEMO_CATALOG.md) → `slimOption` giữ `is_demo` (cả khi khôi phục luồng từ server) → pill cạnh tên món (cạnh pill "Tài trợ" nếu có). M3-S05 dùng cùng quy tắc (trước: mọi phương án có quán đều bị gắn demo, kể cả quán thật được duyệt sau này) | test 4 |
| 5 | Crawl báo sai "thẻ lỗi" ở M4-S01, M4-S02, W-S04 (phát hiện khi chạy lại crawl) | `errorCard` khớp mọi "Chưa tải được" → bắt nhầm dòng "🗺️ Chưa tải được bản đồ · ghim là quán thật, nền chỉ minh họa" (bản đồ Leaflet không tải được trong sandbox không có mạng ngoài — chữ đúng) | `scripts/crawl-screens.cjs`: chỉ khớp thẻ lỗi chung ("Chưa tải được. Kiểm tra mạng…", "Mục này cần đăng nhập"); thêm kiểm mã module trần (`modCodes`), ký tự vùng riêng (`pua`), chữ lưới an toàn bắt được (`caught`) | crawl |
| 6 | Chữ hiển thị còn mã module trần ở màn chủ quán/quản trị (phát hiện khi chạy lại crawl) | Xem mục Crawl: 11 chuỗi ở M6-S03, M6-S06, M6-S09, M9-S01, M9-S07, M9-S08, M10-S03, M10-S04, M17-S01 | Sửa chữ tại nguồn, giữ phần tử: `live/m6.js` ("Khớp N% · món chuẩn #…", "Chưa ghép được món chuẩn"), `live/m10.js` ("câu bộ phân tích (demo)"), `screens_web_m6_m7.js`, `screens_m9_m10_expansion.js`, `src/modules/m6.js` (mô tả quyền Chủ quán) | test 5 + crawl lại 9 màn |

## Crawl sau sửa (CRAWL_ALL=1, 4 vai × 430/1400)
Server 4820 (seed demo, không key LLM), `CRAWL_ALL=1 node scripts/crawl-screens.cjs … <430|1400> <guest|user|merchant|admin>` (vai người dùng 0900000009).
**792/792 lượt mở đạt** (99 màn × 4 vai × 2 độ rộng), 0 lỗi console/trang, 0 HTTP lỗi, 0 mã màn, 0 mã module trần, 0 ký tự vùng riêng:

| Độ rộng | Vai | Tới từ menu | Kiểm đầy đủ | Thẻ chặn | Đạt |
|---|---|---|---|---|---|
| 1400 / 430 | Khách | 61 | 65 | 34 | 99/99 · 99/99 |
| 1400 / 430 | Người dùng | 61 | 66 | 33 | 99/99 · 99/99 |
| 1400 / 430 | Chủ quán | 77 | 82 | 17 | 99/99 · 99/99 |
| 1400 / 430 | Quản trị | 77 | 99 | 0 | 99/99 · 99/99 |

Trước sửa (khách đủ 2 độ rộng, người dùng một phần): M5-S03 ký tự U+F8FF (mọi vai); M4-S01/M4-S02/W-S04 "thẻ lỗi" là báo nhầm của crawl (mục 5).

**Lỗi mới phát hiện khi chạy lại (đã sửa, mục 6):** lưới an toàn `TOV_CONSUMER.caught` bắt 11 chuỗi hiển thị còn mã module trần trên màn chủ quán/quản trị — trước đợt này chúng hiện nguyên văn ("Khớp 97% · M2 #101", "Chưa ghép được món chuẩn M2", "…chiến dịch quảng bá M7 · 090****002", "Kiểm duyệt Chiến dịch Ads M7", "Kiểm Duyệt Chiến Dịch Quảng Cáo (M7 Moderation)", "Quản lý M2 Dish Library & Duyệt M9-S05", "…bộ máy gợi ý AI M3", "…Siêu Ứng Dụng (M5)", "Du khách Quốc tế (M16)", "…câu bộ M10 (demo)"). Crawl cũ không thấy vì chỉ tìm mã `Mx-Syy`. Chạy lại 9 màn liên quan (quản trị 1400): 9/9 đạt, `caught` rỗng.
Còn trong `caught` lúc tải trang: chữ của các tab Live App trong `app_shell.html` ("M18 · AI SMART FRIDGE…", "Khám Phá Món Ăn (M2)"…) — là lưới 18 tab chỉ dùng ở `/studio`, trên route sản phẩm nằm ẩn (crawl không thấy trong phần hiển thị); giữ nguyên vì studio cố ý hiện mã.

## Còn lại (không làm trong đợt này) + lý do
| Mục | Nguồn | Lý do |
|---|---|---|
| Bundle /app lớn do 34 ảnh base64 nhúng (~2,5 MB trong 3,75 MB) | SWEEP_CORE W-S01 | Không cần anh quyết nhưng là việc kiến trúc: tách ảnh ra file riêng có cache phải sửa `build.js`, `servePages.js`, service worker `sw.js` (offline) và các test đọc `index.html` (file chung của mọi nhóm, đang có 2 nhánh khác tích hợp). Đề xuất làm riêng một đợt: `ui-images.js?v=<hash>` cache 1 năm, giữ `window.CHATGPT_IMAGES` đồng bộ |
| M6-S07 ô ngày khuyến mãi hiện mm/dd/yyyy ở trình duyệt tiếng Anh | SWEEP_OPS | Định dạng do ngôn ngữ trình duyệt quyết định (thuộc tính `lang` không đổi được); máy tiếng Việt hiện dd/mm/yyyy. Giữ ô gốc theo quy tắc "giữ phần tử UI gốc" |
| Thử LLM live ảnh chai/lon rỗng | SWEEP_OPS M18-S01 | Key LLM trong sandbox không hợp lệ; cần key thật (không thử lại để tránh tốn lượt) |
| M1-S01 Zalo/Apple "Sắp có", M5-S02 beFood/Xanh SM "Sắp có" | SWEEP_CORE | Cần tài khoản/đối tác ngoài |
| M15-S02 / M18-S02 chưa mở camera (nhập mã) | SWEEP_PLAN, SWEEP_OPS | Tính năng mới, màn đã ghi rõ cách nhập tay |
| Các mục "cần anh quyết" (ảnh món dùng chung, `places.is_demo`, combo 4 người, M13 bật đặt bàn quán mới, M16 LLM, M14 miền thứ 3) | SWEEP_CORE/PLAN, ROADMAP mục 5 | Theo yêu cầu: bỏ qua |

## File đã sửa
`ui-design/src/product_runtime.js` (MODULE_NAMES, screenLabel, stateHtml, M3-S05 dùng isDemoOption), `ui-design/src/consumer_mode.js` (mã module trần + `caught`), `ui-design/src/app_shell.html` (studioCounts, chỉ phần studio), `ui-design/src/screens_m3_m4_m5_m8.js` (1 ký tự nút Apple Maps), `ui-design/src/mam_chat.js` (isDemoOption, pill), `scripts/crawl-screens.cjs`, `ui-design/index.html` (build), `tests/cleanup-0312.test.js` (mới, 6 test), `ui-design/src/live/m6.js`, `ui-design/src/live/m10.js`, `ui-design/src/screens_web_m6_m7.js`, `ui-design/src/screens_m9_m10_expansion.js`, `src/modules/m6.js` (chỉ chữ).

## Ảnh (work/cleanup/)
- `shots/before_errcard_M7-S01_430.png` → `shots/after_errcard_M7-S01_430.png` (API 500, tiêu đề "M7 · Quảng bá & Chiến dịch" → "Quảng bá & chiến dịch").
- `shots/before_studio_header.png` → `shots/after_studio_header.png`.
- `before/guest/430/M5-S03.png` → `after/guest/430/M5-S03.png` (Apple Maps).
- `shots/after_mam_demo_pill_430.png` (pill "Dữ liệu demo" trong bong bóng Măm).
- Crawl: `before/` (khách đủ, người dùng một phần — dừng sớm để tiết kiệm thời gian), `after/<vai>/<độ rộng>/<ID>.png`, JSON `after/json/`.

## Test
`npm test` 704/704 (worktree) · sau tích hợp `wip/integ-0212` 715/715 (lần 1) · `test:db` (DB `tov_cleanup`) 214/214. `node ui-design/build.js` sạch.
