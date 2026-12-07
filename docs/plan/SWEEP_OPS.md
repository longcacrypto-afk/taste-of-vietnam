# Rà soát màn — nhóm "ops" (2026-12-02 chiều, nhánh `wip/sw-ops` từ `wip/integ-0212`)

Phạm vi: 40 màn — M6-S01..S09 (Cổng Quán), M7-S01..S08 (quảng bá & chiến dịch), M9-S01..S09 (quản trị nội dung), M10-S01..S06 (phân tích), M17-S01..S02 (B2G / thương hiệu), M18-S01..S02 (tủ lạnh, mã vạch), M19-S01..S02 (dinh dưỡng), M20-S01..S02 (bếp cộng đồng, tip). Thêm: `src/services/mamVision.js` (ảnh tủ lạnh/nguyên liệu).

Cách kiểm: local PG `tov_sw_ops_app` (port 4720, seed demo, không key LLM), Playwright `scripts/crawl-screens.cjs` với `CRAWL_ALL=1` ở 430px và 1400px cho 4 vai: khách, người dùng thường **0900000009** (0900000003 là thu ngân của một quán demo), chủ quán 0900000002, quản trị 0900000001; cộng `/studio` (Basic auth, `STUDIO_PASSWORD` local). Kết quả toàn app: **792/792 lượt mở đạt** sau sửa (bảng đầy đủ: `docs/plan/CRAWL_101.md`). Ô tìm Cổng Quán kiểm riêng bằng `work/sweep-ops/search.cjs`.

Test: `npm test` 675/675, `test:db` (DB `tov_sw_ops`) 210/210 (89 + 121, chạy 2 nửa nối tiếp vì giới hạn thời gian lệnh); migration 025 chạy 2 lần trên cùng DB không lỗi (`ALTER TABLE … DROP NOT NULL` idempotent, cột `calories` nullable).

## Bảng

| Màn | Trước | Đã sửa | Còn lại + lý do |
|---|---|---|---|
| M6-S01 Đăng nhập / nhận quán | Người dùng thường không có đường vào "Nhận quán" trên menu; khung ghi "Merchant Portal", "(Verified)" | Menu vai người dùng có "Nhận quán của tôi (chủ quán)" → M6-S01; chữ tiếng Việt (99cba2c) | — |
| M6-S02 Tổng quan quán | Số liệu khung bịa ("7x", "trong 5 giây!") | Bỏ số bịa trong khung Cổng Quán; chữ tiếng Việt (99cba2c) | — |
| M6-S03 Hồ sơ & giờ mở | Pill "Thay đổi chờ M9 duyệt" lộ mã module | "Thay đổi chờ quản trị duyệt" (f70a9cf) | — |
| M6-S04 Chi nhánh | Khách / người dùng chưa có quán mở bằng URL thấy khung Cổng Quán rỗng "0 Cơ sở" (không cổng chặn) | Tải `/merchant/branches`, 401/403 → thẻ Đăng nhập / Nhận quán (bff9250); ô tìm lọc thẻ chi nhánh | — |
| M6-S05 Thực đơn & giá | Ô tìm: phân biệt dấu ("pho" không ra "Phở"), không lọc thẻ món (lọc nhầm khối khác), có thể ẩn form; nhãn dị ứng mã tiếng Anh ("shrimp_paste"); pill "Đang chạy M7" | Ô tìm bỏ dấu 2 phía, lọc đúng thẻ món (`data-m6-row`), form "Thêm món mới" không bao giờ ẩn (`data-m6-keep`), báo "Không tìm thấy…" (82a697b); dị ứng tiếng Việt (99cba2c); "Đang chạy quảng cáo" (f70a9cf) | — |
| M6-S06 AI Menu OCR | Câu "Chụp ảnh… trong 5 giây!" hứa quá khả năng | "Dán chữ trên bảng giá…; đọc ảnh đang ở chế độ thử" (99cba2c) | Đọc ảnh bảng giá vẫn là sandbox có nhãn |
| M6-S07 Món đặc biệt & KM | Không có ô ngày khuyến mãi (khuyến mãi không hạn) | Ô Từ ngày / Đến ngày (bắt buộc, ≤180 ngày, theo giờ VN) + trạng thái/kỳ hạn mỗi khuyến mãi, Tạm dừng/Bật lại (99cba2c); ô tìm lọc thẻ khuyến mãi (82a697b) | Ô ngày hiện định dạng theo ngôn ngữ trình duyệt (mm/dd/yyyy ở Chromium tiếng Anh) — ô ngày gốc của trình duyệt |
| M6-S08 Thống kê quán | — đạt | — | — |
| M6-S09 Nhân viên & quyền | Xoá nhân viên không hỏi lại; vai "Owner/Manager/Staff" tiếng Anh; ô tìm có thể ẩn form "Thêm nhân viên" | Hỏi xác nhận trước khi xoá; nhãn Chủ quán/Quản lý/Nhân viên (99cba2c); dòng nhân viên là `data-m6-row`, form `data-m6-keep` (82a697b) | Mời nhân viên bằng SMS: sandbox có nhãn |
| M7-S01..S08 Quảng bá & chiến dịch | Thu ngân / chủ quán chưa duyệt thấy khung quảng cáo KPI rỗng; khách / người dùng thường thấy thẻ lỗi chung "cần đăng nhập… Thử lại" (đã đăng nhập vẫn bảo đăng nhập), tiêu đề "M7 · Quảng bá & Chiến dịch" | Cổng chặn "Quảng bá & chiến dịch" cho tài khoản không có quán (99cba2c) và cho 401/403: "Đăng nhập / Nhận quán" hoặc "Nhận quán của tôi" (f032f73); menu "Quảng bá (ROAS)" bỏ badge "7x" bịa | VietQR quảng cáo: sandbox, "chưa nhận tiền thật" |
| M9-S01..S09 Quản trị nội dung | Nhãn menu "Kiểm duyệt Ads M7", "Live Events (14)"; M9-S02 cột vector ghi tiếng Anh | Tiếng Việt, bỏ số bịa (99cba2c) | Pill "p95 gợi ý" đọc từ sự kiện thật (chưa có thì "chưa có dữ liệu") — giữ |
| M10-S01..S06 Phân tích | — đạt (pill "Dữ liệu demo" khi có ô demo) | — | — |
| M17-S01 B2G Dashboard | KPI/biểu đồ/donut gồm ô demo nhưng pill demo chỉ ở bản đồ nhiệt cuối trang; tiêu đề "…dùng M16 Menu AI" | Pill "Dữ liệu demo" + câu giải thích ngay trên dãy KPI (8b27396); "…dùng Dịch menu AI" (f70a9cf) | — |
| M17-S02 | — đạt | — | — |
| M18-S01 Tủ lạnh | Xoá / Đã dùng hết không hỏi lại; tủ mẫu chỉ có pill demo dưới màn hình đầu; ảnh AI có thể nhận chai/lon rỗng là đồ uống còn dùng được | Xác nhận Xoá/Đã dùng hết, món độ phủ thấp xếp sau (f099bb3); pill demo đầu danh sách (8b27396); **chai/lon rỗng**: prompt bỏ vật chứa rỗng rõ ràng (lon khui/bóp méo, chai trong không thấy chất lỏng, vỏ trong túi rác), chưa chắc → `maybe_empty:true` → dòng bỏ chọn sẵn + ghi chú "Có thể là chai/lon/hộp đã hết — xem lại rồi mới chọn"; bộ lọc server thêm "bóp méo/bẹp/vỏ lọ"; không thêm lần gọi AI (2221781) | Chưa thử LLM live với ảnh chai rỗng: key LLM trong sandbox không hợp lệ (`invalid_api_key`, đã gọi 1/2 lần cho phép). Ảnh thử: `work/sweep-ops/empty_cans.jpg` |
| M18-S02 Quét mã vạch | Mã EAN không kiểm số; tiêu đề navy trên nền đen không đọc được | Kiểm EAN-13 trên máy (f099bb3); tiêu đề trắng (8b27396) | Camera web chưa nối — nhập 13 số (đã ghi rõ) |
| M19-S01 Dinh dưỡng | Hiện mã màn; calo nạp không nói từ món nào | Bỏ mã màn, calo nạp ghi món / "chưa có calo", lịch sử vận động (f099bb3) | Đồng bộ Health/wearable: sandbox |
| M19-S02 | — đạt | — | — |
| M20-S01 Bếp cộng đồng | Bảng tin không lọc dị ứng/chế độ ăn; đăng công thức bịa 450 kcal/thời gian, tự thích bài; tên tác giả lấy từ body | Lọc dị ứng cứng + chế độ chay; đăng công thức bắt buộc ≥1 nguyên liệu + thời gian, calo để trống được (migration 025), không tự thích, tác giả từ hồ sơ; tài khoản nhận tip (f099bb3); test cũ cập nhật theo luật mới (99cba2c) | Công thức mẫu có pill demo ở cuối danh sách |
| M20-S02 Tip VietQR | Báo đã chuyển khoản không hỏi | Hỏi xác nhận trước khi ghi "đã chuyển" (f099bb3) | Không bao giờ nói tiền đã tới tác giả (sandbox) |

## Số liệu
- Màn rà: 40 màn nhóm ops × 4 vai × 2 độ rộng; toàn app crawl 99 màn × 4 vai × 2 độ rộng + `/studio` 99 × 2.
- Lỗi tìm / sửa: phiên 1 (f099bb3 + phần chưa commit → 99cba2c) ~18 mục theo bảng; phiên 2 (82a697b…f70a9cf) 10 lỗi tìm, 10 sửa (ô tìm, M6-S04 cổng, M7 thẻ 401/403, tiêu đề M18-S02, pill demo M18-S01 + M17-S01, 3 chỗ lộ mã module, chai/lon rỗng) + 8 test cũ đỏ do luật đăng công thức mới (cập nhật test). Còn 2 việc chưa xong: LLM live ảnh chai rỗng (thiếu key hợp lệ), ô ngày theo ngôn ngữ trình duyệt (giữ ô gốc).
- File chung đã chạm tối thiểu: `ui-design/src/app_nav.js` (mục Nhận quán), `ui_kit.js` (khung Cổng Quán), `admin_console.js` (nhãn), `src/services/mamVision.js` + `mamConversations.js` + `ui-design/src/mam_chat.js` (cờ `maybe_empty` đi tới chip chat: "(có thể đã hết?)").

## Chuyển nhóm khác (ĐÃ SỬA 03/12 — docs/plan/CLEANUP_0312.md)
- core: thẻ lỗi chung `product_runtime.js` lấy tiêu đề `ALL_SCREENS[id].module` → lộ "M7 · …" khi module không tự xử lý 401/403.
- core/studio: thanh đầu `/studio` ghi "93 Màn Hình & 17 Module" (thực tế 99 màn, 20 module).
