> **Chạy lại 2026-12-03 (cleanup, docs/plan/CLEANUP_0312.md):** 792/792 đạt sau sửa. Crawl giờ kiểm thêm mã module trần ("M7 · …"), ký tự vùng riêng (U+F8FF) và in `caught` (chữ lưới an toàn consumer_mode bắt được); `errorCard` chỉ khớp thẻ lỗi chung. Hai mục "Chuyển nhóm khác" dưới đây (thẻ lỗi chung lộ mã module, đầu `/studio` 93/17) ĐÃ SỬA.

# Crawl toàn bộ màn — bản 2026-12-02 (đợt rà soát chiều, nhánh wip/sw-ops)

Thay bản 2026-11-30. Kết quả: **99/99 màn × 4 vai × 2 độ rộng = 792 lượt mở, 792 đạt** (18 lượt đạt sau khi sửa M6-S04 / M7 trong đợt này, đã chạy lại). `/studio` (mật khẩu `STUDIO_PASSWORD` local): 99/99 `goScreen` không lỗi ở 1400 và 430.

Số màn: `ALL_SCREENS` có 99 ID (kế hoạch ghi "101"): M1 10, M2 8, M3 7, M4 6, M5 5, M6 9, M7 8, M8 4, M9 9, M10 6, M11 3, M12 3, M13–M20 mỗi module 2, W 5.

## Cách chạy
- Server local: `PORT=4720 DATABASE_URL=…/tov_sw_ops_app DB_AUTO_MIGRATE=true ADMIN_PHONES=0900000001 MERCHANT_PHONES=0900000002 STUDIO_PASSWORD=<local> node server.js` (không key LLM).
- `CRAWL_ALL=1 node scripts/crawl-screens.cjs http://127.0.0.1:4720 <1400|430> <guest|user|merchant|admin>` (Playwright, `NODE_PATH` trỏ tới bản Playwright có sẵn). **Vai "user" giờ dùng 0900000009** (`CRAWL_USER_PHONE` để đổi) — 0900000003 là thu ngân của một quán demo nên không phải người dùng thường.
- CRAWL_ALL: mỗi vai mở cả 99 màn. Màn của vai (hoặc mở cho mọi người) kiểm đầy đủ: lỗi trang/console, HTTP ≥400 tới server, mã màn `Mx-Syy` trong chữ hiển thị, còn "Đang tải…", tràn ngang, tới được từ menu (BFS qua phần tử đang hiện). Màn không thuộc vai phải hiện **thẻ chặn** (đăng nhập / chưa có quyền / nhận quán) — không lỗi, không khung Cổng Quán/Quản trị rỗng.
- 5 màn chỉ mở bằng thao tác thật: M3-S07, M5-S05, M8-S02, W-S04, M20-S02.
- `/studio`: `work/sweep-ops/studio.cjs` (Basic auth), gọi `goScreen` cho cả 99 ID, ghi lỗi trang/console. Lưu ý: trang studio mở ở tab "Ứng dụng Web Trực Tiếp" nên lần này chỉ kiểm không lỗi JS, không kiểm hình từng màn trong studio.

## Tóm tắt theo vai
| Độ rộng | Vai | Tới được từ menu (BFS) | Kiểm đầy đủ | Kiểm thẻ chặn | Đạt |
|---|---|---|---|---|---|
| 1400px | Khách | 61/99 | 65 | 34 | 99/99 |
| 1400px | Người dùng thường (0900000009) | 61/99 | 66 | 33 | 99/99 |
| 1400px | Chủ quán (0900000002) | 77/99 | 82 | 17 | 99/99 |
| 1400px | Quản trị (0900000001) | 77/99 | 99 | 0 | 99/99 |
| 430px | Khách | 61/99 | 65 | 34 | 99/99 |
| 430px | Người dùng thường (0900000009) | 61/99 | 66 | 33 | 99/99 |
| 430px | Chủ quán (0900000002) | 77/99 | 82 | 17 | 99/99 |
| 430px | Quản trị (0900000001) | 77/99 | 99 | 0 | 99/99 |

Khách / người dùng thường tới 61 màn từ menu (màn khách + M6-S01 "Nhận quán của tôi" từ menu); chủ quán / quản trị tới 77 (thêm màn của vai). Quản trị (super_admin) mở được cả M6/M7 bằng URL (đóng vai chủ của mọi quán) nên không có màn chặn.

## Lỗi crawl tìm thấy và xử lý
| Lỗi | Vai / độ rộng | Nhóm | Xử lý |
|---|---|---|---|
| M6-S04 Chi nhánh: khách và người dùng chưa có quán thấy khung Cổng Quán rỗng "0 Cơ sở" thay vì thẻ chặn | khách, người dùng · 1400+430 | ops | ĐÃ SỬA (bff9250): tải `/merchant/branches`, 401/403 → thẻ Đăng nhập / Nhận quán |
| M7-S01…S08: thẻ lỗi chung "Mục này cần đăng nhập bằng tài khoản được cấp quyền" + nút "Thử lại" (người dùng đã đăng nhập vẫn thấy), tiêu đề hiện "M7 · Quảng bá & Chiến dịch" | khách, người dùng · 1400+430 | ops | ĐÃ SỬA (f032f73): 401/403 → thẻ "Quảng bá & chiến dịch" với Đăng nhập / Nhận quán của tôi |
| M18-S02 tiêu đề màu navy trên nền đen (không đọc được) | mọi vai · 1400+430 | ops | ĐÃ SỬA (8b27396) |
| M18-S01 tủ mẫu (`is_demo`) chỉ có pill "Dữ liệu demo" ở cuối trang, dưới màn hình đầu | mọi vai | ops | ĐÃ SỬA (8b27396): pill + câu giải thích ngay trên danh sách |
| M17-S01 KPI/biểu đồ gồm ô demo nhưng pill chỉ ở bản đồ nhiệt bên dưới | quản trị | ops | ĐÃ SỬA (8b27396): pill đầu dãy KPI |
| Mã module trong chữ hiển thị: "Đang chạy M7" (M6-S05), "Thay đổi chờ M9 duyệt" (M6-S03), "…dùng M16 Menu AI" (M17-S01) | chủ quán, quản trị | ops | ĐÃ SỬA (f70a9cf) |

## Chuyển nhóm khác
| Việc | Nhóm | Ghi chú |
|---|---|---|
| Thẻ lỗi chung của `product_runtime.js` (dòng ~1000) lấy tiêu đề từ `ALL_SCREENS[id].module` → hiện "M7 · …", "M18 · …" khi một màn lỗi/không quyền mà module không tự xử lý | core (`product_runtime.js`) | Nhóm ops đã tự chặn trước ở M6/M7 nên không còn hiện trong crawl; cần sửa gốc để màn khác không lộ mã module |
| Thanh đầu `/studio` còn ghi "93 Màn Hình & 17 Module", "17 Merchant & Ads (M6–M7)" (thực tế 99 màn, 20 module) | core (studio/`app_shell`) | Chỉ team thấy, không ảnh hưởng người dùng |
| Không có lỗi crawl nào ở M8, M11–M16 (plan) và W, M1–M5 (core) trong lượt này | — | 4 vai × 2 độ rộng đều đạt |

## Bảng màn × kết quả
✔ = tới được từ menu, mở không lỗi · ✔ thao tác = mở bằng thao tác thật · ✔ URL = mở bằng đường dẫn, không lỗi (vai được phép nhưng không có ở menu) · 🔒 = thẻ chặn đúng · 🔒 (đã sửa) = trước sửa là khung rỗng/thẻ lỗi chung, chạy lại sau sửa đạt.

| Màn | Nhóm | 1400 khách | 1400 người dùng | 1400 chủ quán | 1400 quản trị | 430 khách | 430 người dùng | 430 chủ quán | 430 quản trị |
|---|---|---|---|---|---|---|---|---|---|
| W-S01 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| W-S02 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| W-S03 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| W-S04 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| W-S05 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M1-S01 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M1-S02 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M1-S03 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M1-S04 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M1-S05 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M1-S06 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M1-S07 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M1-S08 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M1-S09 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M1-S10 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M2-S01 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M2-S02 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M2-S03 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M2-S04 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M2-S05 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M2-S06 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M2-S07 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M2-S08 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M3-S01 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M3-S02 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M3-S03 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M3-S04 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M3-S05 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M3-S06 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M3-S07 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M4-S01 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M4-S02 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M4-S03 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M4-S04 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M4-S05 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M4-S06 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M5-S01 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M5-S02 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M5-S03 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M5-S04 | core | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M5-S05 | core | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác |
| M6-S01 | ops | 🔒 | ✔ | ✔ | ✔ | 🔒 | ✔ | ✔ | ✔ |
| M6-S02 | ops | 🔒 | 🔒 | ✔ | ✔ | 🔒 | 🔒 | ✔ | ✔ |
| M6-S03 | ops | 🔒 | 🔒 | ✔ | ✔ | 🔒 | 🔒 | ✔ | ✔ |
| M6-S04 | ops | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ |
| M6-S05 | ops | 🔒 | 🔒 | ✔ | ✔ | 🔒 | 🔒 | ✔ | ✔ |
| M6-S06 | ops | 🔒 | 🔒 | ✔ | ✔ | 🔒 | 🔒 | ✔ | ✔ |
| M6-S07 | ops | 🔒 | 🔒 | ✔ | ✔ | 🔒 | 🔒 | ✔ | ✔ |
| M6-S08 | ops | 🔒 | 🔒 | ✔ | ✔ | 🔒 | 🔒 | ✔ | ✔ |
| M6-S09 | ops | 🔒 | 🔒 | ✔ | ✔ | 🔒 | 🔒 | ✔ | ✔ |
| M7-S01 | ops | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ |
| M7-S02 | ops | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ |
| M7-S03 | ops | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ |
| M7-S04 | ops | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ |
| M7-S05 | ops | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ |
| M7-S06 | ops | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ |
| M7-S07 | ops | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ |
| M7-S08 | ops | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ | 🔒 (đã sửa) | 🔒 (đã sửa) | ✔ | ✔ |
| M8-S01 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M8-S02 | plan | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác |
| M8-S03 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M8-S04 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M9-S01 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M9-S02 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M9-S03 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M9-S04 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M9-S05 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M9-S06 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M9-S07 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M9-S08 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M9-S09 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M10-S01 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M10-S02 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M10-S03 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M10-S04 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M10-S05 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M10-S06 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M11-S01 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M11-S02 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M11-S03 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M12-S01 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M12-S02 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M12-S03 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M13-S01 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M13-S02 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M14-S01 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M14-S02 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M15-S01 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M15-S02 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M16-S01 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M16-S02 | plan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M17-S01 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M17-S02 | ops | 🔒 | 🔒 | 🔒 | ✔ | 🔒 | 🔒 | 🔒 | ✔ |
| M18-S01 | ops | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M18-S02 | ops | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M19-S01 | ops | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M19-S02 | ops | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M20-S01 | ops | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| M20-S02 | ops | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác | ✔ thao tác |

Ảnh: `work/sweep-ops/crawl/<độ rộng>_<vai>/<ID>.png` (trước sửa), `work/sweep-ops/after/` (sau sửa), `work/sweep-ops/studio/`. JSON: `work/sweep-ops/crawl/json/`.
