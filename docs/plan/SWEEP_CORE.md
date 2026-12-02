# Rà soát nhóm core (W, M1–M5) — 2026-12-02 chiều

Nhánh `wip/sw-core` (từ `wip/integ-0212` 663463b). Migration được giao: **023**. Port 4700, DB app `tov_sw_core_app`, DB test `tov_sw_core`.
41 màn: W-S01..S05, M1-S01..S10, M2-S01..S08, M3-S01..S07, M4-S01..S06, M5-S01..S05.

## Cách rà
- Trước sửa: `work/sweep-core/audit.cjs` bấm từng phần tử nhìn thấy trên từng màn (màn mở lại mỗi lần), khách, 430px + 1400px (`before_*.log`, `before/`).
- Sau sửa: cùng công cụ ở chế độ không bấm (render + lỗi console + HTTP lỗi + tràn ngang + "Sắp có") cho 3 vai: **người dùng có dị ứng** 0900000009 (tôm, cá, đậu phộng) 430px, **chủ quán** 0900000002 1400px, **quản trị** 0900000001 1400px — 41/41 màn mỗi vai (`after_*.log`, `after/<vai>/`). Bấm toàn bộ cho vai dị ứng quá chậm (≈8 phút/màn khi máy đang chạy crawl của nhóm ops, có lần OOM) nên vai này kiểm thêm bằng API (`allergy_api.py`).
- Dị ứng (API, vai 0900000009): `/suggestions/today` 3 món, `/dishes` 71 món (4 trang), tìm "tom" 0, "ca" 25, `/suggestions/spin` 13, 3 phương án `/chat` — **0 món dính tôm/cá/đậu phộng**. Thực đơn quán thì **có** (đã sửa, xem dưới).
- Măm offline (không khóa LLM, `mam.cjs`): gửi tin → 3 phương án + pill "chế độ offline"; "+ Cuộc trò chuyện mới" → luồng trống có lời chào; gửi ảnh → trả lời theo tủ lạnh demo có ghi "Tủ lạnh đang là dữ liệu demo"; giọng nói (SpeechRecognition giả lập "phở bò cho 2 người") → tự gửi và có trả lời. Không lỗi console.

## Bảng màn (chỉ màn có thay đổi hoặc còn việc; màn khác: không thấy lỗi ở cả 3 vai)
| Màn | Trước | Đã sửa | Còn lại + lý do |
|---|---|---|---|
| Thanh tab dưới / thanh bên | "Home/Explore/Saved/Profile" tiếng Anh; thông báo che thanh tab, không tự tắt | Tiếng Việt (Trang chủ/Khám phá/Đã lưu/Hồ sơ); thông báo nằm trên thanh tab và tự tắt sau 6 giây (trừ "Thử lại"/"Đang xử lý") | — |
| Nhiều màn M1–M5 | Chữ kỹ thuật/tiếng Anh ("Step by Step", "Macro & Kcal Ring", "Deep-link Siêu ứng dụng", "Ghi nhận call_click", "Khép kín vòng lặp AI"…) | Đổi chữ tại chỗ (bảng WORDING trong product_runtime.js), giữ phần tử | — |
| Ảnh món/nguyên liệu | Món không có ảnh hiện ảnh phở; ô nguyên liệu dùng ảnh món | Ô trung tính "Chưa có ảnh" / 🥬 | Nhiều món core dùng chung ảnh món khác (xem "Cần anh quyết") |
| W-S01 | Tải lần đầu chậm: /app 3,9 MB không nén | /app gửi gzip (2,2 MB, −44%), cache theo phiên bản file; local: nội dung có sau ~1,6 s | Bundle vẫn lớn do ảnh base64 nhúng; tách ảnh ra /assets là việc lớn hơn |
| W-S02 | Đếm "50 món" (số dòng đã tải) thay vì tổng; không xem được món thứ 51+ | Đếm theo `total` của API (khách 168); nút "Xem thêm (50/168 món)" tải trang tiếp | — |
| W-S03 | Nhãn "Schema.org/Recipe"; định lượng số thô; chi phí lẻ (82.500đ); các bước dính thành một đoạn; không có đường sang chế độ nấu | Pill "Công thức nấu"; định lượng `display` (600g, ½ quả); chi phí làm tròn nghìn "~83.000đ"; mỗi bước một dòng; nút "👩‍🍳 Nấu từng bước" → M2-S07 đúng món + khẩu phần; tiêu đề "Các bước nấu"; băng đỏ khi món có dị ứng của người dùng | JSON-LD vẫn giữ (ẩn, cho máy tìm kiếm) |
| M2-S02 | (kiểm) chip "🚫 Ẩn Hải sản" | Đã kiểm: gọi `exclude_seafood=true`, 71 món, 0 món tôm/cá/cua/mực | — |
| M2-S04..S07, M3-S02 | Món dính dị ứng mở trực tiếp (link, đã lưu, lịch sử) hiện như món thường | API `GET /dishes/:id` trả `allergy_conflict` / `allergy_unknown`; băng đỏ "Món này có cá, thành phần anh đã khai báo dị ứng…" | — |
| M2-S08 | Rỗng hiện "Chưa có kết quả phù hợp" | "Chưa lưu món nào" + cách lưu + nút Khám phá | — |
| M3-S02 | Luôn ghi "🚫 Đã lọc theo dị ứng đã khai báo" kể cả khi chưa khai báo | Theo `applied_allergies`: "Chưa khai báo dị ứng" / "Đã lọc: tôm/hải sản, cá…" (+ test) | — |
| M3-S05 | Phương án từ quán demo/món demo không có pill | Pill "Dữ liệu demo" cạnh tên khi món `is_demo` hoặc phương án gắn với 1 trong 8 quán demo (docs/DEMO_CATALOG.md); `is_demo` giữ khi khôi phục luồng chat | Bong bóng chat M3-S04 (mam_chat.js, nhóm ops cũng sửa) chưa có pill |
| M3-S06 | Hỏi "gợi ý hôm nay thế nào" không nói món nào | Thêm "🍲 <tên món> · <quán>" | — |
| M4-S03 | Không có giờ mở, SĐT | "🕒 06:00–22:00 (giờ mở chưa xác minh)" + "📞 số" (chỉ khi API có) | — |
| M4-S04 / M4-S05 | Không nói quán nào; **thực đơn quán hiện món dính dị ứng** (cá kho, canh chua cá lóc cho người dị ứng cá) và bấm "Chọn" đặt được | Tên quán + giờ; API `/places`, `/places/:id` bỏ món dính dị ứng của người gọi + `allergy_hidden_count`; màn ghi "🚫 Đã ẩn N món…"; `/orders/redirect` từ chối 409 món dính dị ứng (+ test) | — |
| M4-S06 | Không nói báo sai cho quán nào | "Báo sai cho quán <tên> · <địa chỉ>" | — |
| M5-S01 | Ảnh lớn là ảnh chụp app khác (652) | Ảnh quán (hoặc ô "Chưa có ảnh") | — |
| M5-S03 | Nút "Apple Maps" mở Google Maps; nền bản đồ là ảnh app khác | Đối tác `apple_maps` → `https://maps.apple.com/?daddr=lat,lng&dirflg=d` (ghi `direction`, M10 đếm vào Maps) + test; nền dự phòng làm mờ + ghi "Chưa tải được bản đồ" | — |
| M5-S04 | Thẻ luôn ghi "Phở Gia Truyền Phát Tài" (bộ chọn trúng tiêu đề) | Tên + ảnh quán thật của món đang chọn | — |
| DISH-105 (dữ liệu) | img_key 592 = ảnh giao diện app khác | Migration **023** (idempotent) đặt NULL cả món và nguyên liệu; seed.js sửa theo (+ test PG) | — |
| M1-S01 | "Zalo/Apple/Google · Sắp có" | — | Zalo/Apple chưa có đăng nhập; Google cần GOOGLE_CLIENT_ID (local không có) |
| M5-S02 | beFood/Xanh SM "Đối tác chưa được kết nối · Sắp có" | — | Server chỉ cho phép GrabFood/ShopeeFood (redirectService) |
| W-S02, M2-S02 | Nút "Tìm" với ô trống không làm gì | — | Hành vi đúng (không có gì để tìm) |
| M1-S04/S06 | Bấm lại lựa chọn đang chọn không đổi gì | — | Hành vi đúng |

## Commit (wip/sw-core)
006f0fa · 37d209d · d1f5be1 · 7f6bda4 · 266189f (+ commit tài liệu). Chi tiết: `git log 663463b..wip/sw-core`.

## Test
Kết quả cuối (266189f, 2026-12-02 ~14:45): `npm test` **664/664 xanh**; `test:db` (tov_sw_core) **212/212 xanh** (lần đầu 209/1 trước khi cập nhật danh sách migration → đã thêm 023 vào `tests/postgres/repository.test.js` + test migration 023). Test mới: `tests/sweep-core-allergy.test.js`, Apple Maps trong `tests/helpers/m5Contract.js` (memory + PG), gzip trong `tests/ui-pages.test.js`, M3-S02 trong `tests/ui-m2-real-data.test.js`.

## Ảnh chụp cuối (vai khách)
41 màn × 430/1400 = 82 ảnh trong `work/sweep-core/after/*_{430,1400}.png`, 0 lỗi console. Ghi nhận khi xem: M5-S03 nút Apple Maps dùng ký tự logo Apple (U+F8FF) hiện ô vuông trên Chromium/Android (thiết bị Apple hiện đúng) — để nguyên, cân nhắc thay bằng SVG; M4-S04 các món chưa có ảnh riêng dùng ảnh chung (xem mục Cần anh quyết 1); quán demo chưa có pill (mục 2).

## Cần anh quyết
1. **Ảnh món dùng chung**: 7 món core dùng ảnh món khác (Mì Quảng và Bò hầm dùng ảnh phở, Bánh xèo/Bún riêu dùng ảnh bún bò, Chả giò dùng ảnh cơm tấm…). Cách đã làm cho DISH-105 (NULL → ô "Chưa có ảnh") áp cho cả 7 thì app trông trống hơn nhưng không sai. Đề xuất: NULL + tìm ảnh thật có giấy phép.
2. **8 quán seed là quán demo** (tên, SĐT, link đối tác bịa — docs/DEMO_CATALOG.md) nhưng API không có cờ `is_demo` cho quán, nên M4/M5 không hiện pill "Dữ liệu demo". Đề xuất: thêm cột `places.is_demo` + pill ở M4-S01..S06, M5.
3. **Combo 4 người gắn vào món đơn**: "Combo Phở & Bò hầm gia đình 4 người 240.000đ" gắn DISH-108 → Trang chủ hiện Bò hầm 240.000đ/người. Cần tách combo khỏi giá món.
