# Audit "Đối tác quán" (khu Quản lý quán / chủ quán) — 2026-12-02 (agent partner, branch wip/partner)

Phạm vi: 17 màn vai chủ quán (M6-S01..S09 Cổng Quán, M7-S01..S08 Quảng bá) + phần chạm tới khách: giờ mở cửa → "Đang mở" trong gợi ý, link GrabFood/ShopeeFood → M5-S02/S05, đặt bàn M13, đánh giá M12, thẻ "Tài trợ".
Cách kiểm: đọc code (src/modules/m6.js, m7.js, m13.js, m12.js, src/api/accessPolicy.js, ui-design/src/live/m6.js, m7.js, screens_web_m6_m7.js, ui_kit.merchantShell, app_nav.js) + chụp local (PG `tov_partnerlocal`, chủ quán demo 0900000002) ở 1400px: `work/partner-shots/before/`.

Ký hiệu: **Thật** = gọi API, lưu DB, có hiệu lực · **Demo** = số/bản ghi seed `is_demo` có pill "Dữ liệu demo" · **Sandbox** = mô phỏng dịch vụ ngoài có nhãn · **Placeholder** = phần tử có hình nhưng không làm gì / nội dung cố định · **Đứt** = luồng không đi tới đích.

## 1. Trước khi sửa (baseline origin/main 26df419)

| Màn | Phần tử | Trạng thái | Ghi chú |
|---|---|---|---|
| Khung chung (merchantShell) | Thanh bên 13 mục, chọn quán | Thật | đổi tên quán/chi nhánh theo API |
| | Ô "Tìm món, chi nhánh, chiến dịch…" | **Placeholder** | là `<div>` chữ, không gõ được |
| | Badge "AI", "7x" | Placeholder (trang trí) | "7x" là số cố định |
| | Khi khách/không có quyền mở màn M6 | **Lỗi QA** | vẫn hiện toàn bộ thanh bên Merchant Portal + khung top bar, chỉ thân màn là thẻ đăng nhập (QA 02/12 mục 2). M7 thì chỉ có thẻ — đúng |
| M6-S01 Đăng nhập / nhận quán | Đăng nhập OTP | Thật (local mã dev; prod chưa cấu hình SMS) | |
| | Gửi yêu cầu nhận quán | **Đứt** | `POST /merchant/claim` bị `accessPolicy` chặn 403 với tài khoản thường (chỉ vai merchant gọi được) → người dùng mới không thể nhận quán; chỉ tài khoản merchant **chưa có quán nào** thấy form |
| | Bằng chứng | Thiếu | chỉ 1 ô ghi chú; không SĐT quán / giấy phép / link ảnh |
| | Trạng thái yêu cầu | Thiếu | chỉ hiện "Chờ xác minh"; bị từ chối/đã duyệt không hiện, không huỷ được |
| | Sau khi admin duyệt | **Đứt** | membership được tạo nhưng vai tài khoản vẫn `user` → `/merchant/*` vẫn 403, không có lối vào "Quản lý quán" |
| | Lối vào cho người chưa là chủ quán | Thiếu | Profile chỉ có mục "Quản lý quán" cho vai merchant |
| M6-S02 Tổng quan | 4 thẻ KPI, biểu đồ, donut, top món | Thật + Demo | chỉ đường/đặt món/gọi = `order_redirects` thật + bộ đếm demo; **lượt hiển thị chỉ có số demo** (lõi không ghi lượt hiển thị) |
| | Đặt bàn, đánh giá | Thiếu | chủ quán không thấy lượt đặt bàn/đánh giá |
| M6-S03 Hồ sơ & giờ | Tên, địa chỉ | Thật (chờ M9) | lưu `pending` — **không có màn admin nào đọc hàng chờ này** |
| | Giờ mở cửa | **Không có hiệu lực** | chỉ lưu `pending`; quán demo hiện "Chưa rõ" mãi, sửa giờ không đổi "Đang mở" trong gợi ý; chỉ 1 khung giờ chung cả tuần |
| | Tiện ích (máy lạnh, ghế trẻ em, đậu xe) | Thật | đậu xe chỉ lưu ở module |
| | Link GrabFood / ShopeeFood / Xanh SM | Thật | kiểm https + tên miền; **chấp nhận cả trang chủ** (`https://food.grab.com/`) → M5-S05 mở trang chủ đối tác |
| | Tạm ngưng / mở lại | Thật | |
| | Ảnh quán | Thiếu | |
| M6-S04 Chi nhánh | Danh sách, chọn cơ sở | Thật | |
| M6-S05 Thực đơn & giá | Danh sách, Còn/Tạm hết, Lưu giá | Thật | Còn/hết + giá chỉ đồng bộ sang gợi ý cho món **đã có** trong menu catalogue (`core_synced`) |
| | "+ Thêm món mới" | **Đứt một nửa** | không chọn được món trong Thư viện M2 → món mới không gắn catalogue, không bao giờ lên gợi ý; **không bắt buộc nhãn dị ứng** |
| | Ẩn / xoá món | API có (DELETE), UI không có | |
| M6-S06 OCR | Dán chữ → tách món, xuất bản | Thật | |
| | Đọc ảnh | Sandbox | kết quả mẫu có nhãn |
| M6-S07 Món đặc biệt & KM | Đặt món hôm nay, thêm/tạm dừng KM | Thật | **KM không có hạn** (không ngày bắt đầu/kết thúc) |
| M6-S08 Thống kê | Bảng theo món, 7/30 ngày | Thật + Demo | không có lượt xem quán, lượt gợi ý thật, lượt lưu, đặt bàn |
| M6-S09 Nhân viên | Thêm/đổi vai/xoá | Thật | SMS mời = sandbox (có nhãn) |
| M7-S01..S08 | KPI, danh sách, tạo chiến dịch 4 bước, preview, báo cáo, VietQR | Thật + Demo + Sandbox | gửi duyệt → `pending_review` → admin `POST /admin/ads/:id/moderate`; 1/3 slot + nhãn "Tài trợ" do lõi áp; VietQR tạo QR thật, xác nhận = Sandbox có nhãn, `money_moved:false` |
| | Tài khoản quảng cáo | **Sai chủ** | mọi tài khoản merchant đều dùng chung tài khoản demo (PLACE-401/403), không theo quán mình sở hữu → chủ quán mới nhận quán sẽ thấy chiến dịch demo của quán khác, không quảng bá được quán mình |
| Đặt bàn (M13) | Chủ quán xác nhận / từ chối | Thiếu | lượt đặt tự xác nhận, quán không thấy |
| Đánh giá (M12) | Chủ quán trả lời | Thiếu | |
| Thống kê thật | lượt xem quán, lượt gợi ý, lượt lưu, đặt bàn | Thiếu | |

Không phát hiện nút `<button>` không có hành động trên 17 màn (crawl `work/partner/shots.cjs`, 0 lỗi console).

## 2. Sau khi sửa
- Nhận quán: `POST /merchant/claim` mở cho tài khoản thường, bắt buộc bằng chứng (họ tên + ít nhất SĐT quán / số giấy phép / link ảnh); quản trị duyệt ở M9-S04 (có audit) → membership owner + vai merchant; rút yêu cầu được.
- Phân quyền: mọi API chủ quán 403 ngoài quán mình; quảng cáo M7 chỉ cho chiến dịch của quán mình (chủ quán demo Tài giữ tài khoản quảng cáo demo).
- Thực đơn: món mới bắt buộc nhãn dị ứng (nháp catalogue chờ M9 duyệt); món thư viện lên thực đơn gợi ý.
- Giờ mở cửa từng ngày (2 ca, nghỉ) có hiệu lực cho "Đang mở"; link Grab/Shopee kiểm đúng trang quán; KM có hạn; ảnh quán chờ duyệt; thống kê thật (xem/gợi ý/lưu/đặt bàn, đếm từ 02/12/2026).
- Đặt bàn + đánh giá: xử lý ngay trong M6-S02 Tổng quan (xác nhận / từ chối có lý do, trả bàn; trả lời / gỡ phản hồi) — không thêm màn mới (quy tắc chủ dự án). Báo khách qua SMS/Zalo: sandbox.
- Kiểm: npm test + test:db xanh trên nhánh wip/integ-0212; ảnh chụp M6-S02 1400px với chủ quán demo, xác nhận đặt bàn qua UI.
