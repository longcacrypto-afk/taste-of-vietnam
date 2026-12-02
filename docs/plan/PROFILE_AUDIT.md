# Audit Hồ sơ / Profile — 2026-12-02 (agent profile, branch wip/profile)

Phạm vi: M1 (S01–S10), mục Profile trên thanh bên desktop (≥1024px), tab Profile trên điện thoại, cài đặt, dị ứng/chế độ ăn, khẩu vị, ngân sách, vị trí, số người ăn, lịch sử ăn uống, món đã lưu, quyền riêng tư (xuất/xóa dữ liệu, đồng ý cá nhân hóa AI, bộ nhớ Măm), đăng xuất/xóa tài khoản.
Cách kiểm: Playwright 430px và 1400px trên server local (PG `tov_profile_ui`, seed demo) — liệt kê mọi nút/ô trong `#stage-container` kèm `onclick`, bấm thật từng luồng; gọi API thật. Ảnh: `work/profile-shots/before/` và `work/profile-shots/after/` (thư mục project, không trong repo).

Ký hiệu: **Chạy** = gọi API thật, lưu PG · **Demo** = dữ liệu demo có nhãn · **Sắp có** = tắt có nhãn (dịch vụ ngoài chưa có) · **Chết/Lỗi** = bấm không có tác dụng hoặc lỗi.

## 1. Trước khi sửa

| Màn / phần tử | Trạng thái trước | Ghi chú |
|---|---|---|
| M1-S01 ô số điện thoại + "Nhận mã OTP" | Sắp có | SMS chưa cấu hình (giữ nguyên) |
| M1-S01 Zalo / Apple | Sắp có | Chưa có đăng nhập (giữ nguyên) |
| M1-S01 Google | Chạy khi có `GOOGLE_CLIENT_ID` | Local: "Google · Sắp có" |
| M1-S01 "Khám phá ngay (Guest Mode)" | Chạy | |
| M1-S02 OTP | Gộp vào M1-S01 | Như trước |
| M1-S03 3 vùng miền + Tiếp theo | Chạy | Nút Back về M1-S02 (= màn đăng nhập) — **sai chỗ** khi sửa từ Hồ sơ |
| M1-S04 4 mức cay | Chạy | |
| M1-S05 ô "Sữa / Lactose" | **Lỗi** | Gửi `milk`, server chỉ nhận `dairy` → 400, cả bước không lưu được |
| M1-S05 "Tôm / Hải sản" | **Thiếu** | Chỉ lưu `shrimp` (không chặn cua/mực/sò); không có ô Cá/nước mắm, Mắm tôm/ruốc dù bộ lọc có nhãn `fish`, `shellfish`, `shrimp_paste` |
| M1-S06 "Giàu Đạm", "Ít dầu mỡ" | **Lỗi** | `high_protein`/`low_fat` không có trong enum → 400 |
| M1-S06 "Eat Clean", "Low Carb" | **Lỗi nặng** | Lưu được nhưng là bộ lọc cứng `diet_flags` — không món nào có cờ này → Hôm nay/Măm/Vòng quay/M11 trả 0 món |
| M1-S07 3 mức ngân sách | Chạy | |
| M1-S08 GPS + chọn khu vực | Chạy | Không lưu tên khu vực; luôn về Trang chủ (kể cả khi mở từ Hồ sơ) |
| Sửa từng bước khi đang ở Hồ sơ | **Thiếu** | Phải đi hết S03→S08 mới lưu xong |
| M1-S09 thẻ đen (tên, ngân sách) | Chạy (một phần) | Ngân sách mặc định hiện "0đ – 1.000.000đ"; không có ảnh đại diện, không sửa tên |
| M1-S09 2 ô Dị ứng / Độ cay | **Chết** | Chỉ hiển thị, bấm không mở được bước sửa; tên nhãn dị ứng thiếu (`dairy`, `fish`… hiện mã) |
| M1-S09 ảnh đại diện | **Trống** | Không có |
| M1-S09 vùng miền / vị trí / số người ăn | **Trống** | Không hiện, không có trường "số người ăn" |
| M1-S09 thống kê cá nhân | **Trống** | Không có |
| M1-S09 lối vào Lịch sử ăn uống | **Trống** | M3-S07 chỉ mở được sau khi bấm "Đã ăn" |
| M1-S09 lối vào Món đã lưu / Thông báo | Chỉ qua tab dưới / thanh bên | |
| M1-S09 "Cài đặt…" + hàng theo vai (Đăng nhập/Quản lý quán/Quản trị) | Chạy | app_nav.js |
| Đăng xuất | **Trống** | Không có nút nào trên điện thoại/desktop sản phẩm |
| M1-S10 công tắc "Đồng ý cá nhân hóa bằng AI" | **Chết (về tác dụng)** | Lưu `pdpd_consent` nhưng không code nào đọc — bật/tắt không đổi gì |
| M1-S10 Lịch nhắc bữa → M8-S04 | Chạy | |
| M1-S10 Tải về (JSON) | Chạy | `GET /me/export` |
| M1-S10 Măm nhớ gì / Xoá trí nhớ | Chạy | mam_ui.js |
| M1-S10 Xóa tài khoản | Chạy (yếu) | Chỉ `confirm()` của trình duyệt |
| M1-S10 thông tin tài khoản | **Trống** | Không biết đang là khách hay tài khoản |
| Desktop Profile 2 cột | Chạy | Cột phải gần trống |

Tổng phần tử chết/lỗi/trống: **17** (lỗi 4: S05 Sữa, S06 Giàu đạm/Ít dầu mỡ, S06 Eat Clean/Low Carb, S03 Back; chết 3: 2 ô S09, công tắc đồng ý AI; trống/thiếu 10: ảnh đại diện, sửa tên, vùng miền/vị trí/số người trên Hồ sơ, thống kê, lối vào lịch sử, đăng xuất, thông tin tài khoản, 3 nhãn dị ứng, sửa riêng từng bước, xác nhận xóa).

## 2. Sau khi sửa (không màn mới; mọi thứ trong M1-S03…S10 có sẵn)

| Phần | Sau | API / lưu |
|---|---|---|
| M1-S05 | 9 ô: "Tôm / Hải sản" = `shrimp`+`shellfish`, "Sữa" = `dairy`, thêm "Cua / Mực / Sò", "Cá / Nước mắm", "Mắm tôm / Mắm ruốc"; dòng "Áp dụng ngay…" | `PATCH /me/profile`; server nhận `milk` cũ → `dairy` |
| M1-S06 | 6 chế độ đều lưu được; dòng ghi rõ: Chay = lọc cứng; Eat Clean/Ít dầu mỡ = ưu tiên món ≤500 kcal (khi có số calo); Giàu đạm/Low Carb = chỉ lưu | `candidatePipeline`: chỉ `vegetarian`/`vegan` lọc |
| M1-S03…S07 | Nút "Lưu & về Hồ sơ" dưới nút Tiếp theo; Back của S03 → Hồ sơ | |
| M1-S08 | Lưu `area_name`; mở từ Hồ sơ thì chọn xong về Hồ sơ | `area_name` trong hồ sơ |
| Lưu hồ sơ | Xóa mọi cache client dựng từ hồ sơ cũ (Hôm nay, Khám phá, Quán, vòng quay, module live) — dị ứng mới có hiệu lực ngay; server đã `invalidateUser` | |
| M1-S09 ảnh đại diện | Bấm ảnh trên thẻ đen: 4 mascot có sẵn hoặc tải ảnh (thu nhỏ 256×256 JPEG trong trình duyệt, server ≤200 KB, kiểm magic bytes), xóa ảnh | `GET/PUT/DELETE /me/avatar` (module M1, `module_records` kind `avatar`) |
| M1-S09 2 ô | Bấm mở M1-S05 / M1-S06; nhãn dị ứng tiếng Việt đủ 9 loại | |
| M1-S09 "Khẩu vị & thói quen" | Tên hiển thị (sửa tại chỗ), Vùng miền → S03, Độ cay → S04, Ngân sách → S07 ("chưa đặt" khi còn mặc định), Vị trí (tên khu vực / "Chưa chọn") → S08, Số người ăn −/+ (1–20) | `PATCH /me/profile` (`name`, `party_size`) |
| Số người ăn | Măm dùng khi tin nhắn không nói số người ("4 người theo hồ sơ") | `mamAi.js` |
| M1-S09 "Thống kê của tôi" | Bữa đã ăn (+30 ngày), Chi tiêu ước tính (chỉ bữa có giá, ghi "x/y bữa có giá"), Món khác nhau, Tự nấu, Món hay ăn top 3 (bấm mở món); rỗng → câu hướng dẫn; tải/lỗi + Thử lại | `GET /me/stats` (eatingHistory: suggestion_history, order_redirects, M13, M2 cook_log, M3 meal_note; theo mốc "Xoá trí nhớ") |
| M1-S09 lối tắt | Lịch sử ăn uống → M3-S07, Món đã lưu (N món) → M2-S08, Thông báo → M8-S01 | |
| Đăng xuất | M1-S09 và M1-S10, chỉ khi đã đăng nhập (khách không có — sẽ mất dữ liệu khách) | `TOV_AUTH.logout()` |
| M1-S10 Tài khoản | Khách / số điện thoại (che giữa) / Google + vai; khách có "Đăng nhập →" | `GET /auth/me` |
| M1-S10 Đồng ý AI | Có tác dụng: **Tắt** (người dùng tự tắt) → Măm không nạp/không ghi trí nhớ, không dùng lịch sử thói quen; dị ứng/chế độ ăn vẫn áp. "Chưa chọn" khi chưa từng bấm (giữ hành vi cũ — chờ quyết định 3) | `consent_at`, `personalizationOff()`, `POST /chat` trả `personalization_off` |
| M1-S10 Xóa tài khoản | Khung xác nhận trong màn: liệt kê dữ liệu sẽ xóa, link Tải dữ liệu về trước, phải gõ **XÓA** | `DELETE /me` (xóa cả ảnh đại diện) |
| Xuất dữ liệu | JSON có thêm `modules.M1.avatar`, `party_size`, `area_name`, `consent_at` | `GET /me/export` |
| Desktop ≥1024px | Cột trái: thẻ đen, 2 ô, Khẩu vị & thói quen; cột phải: Thống kê, lối tắt, Cài đặt, hàng theo vai, Đăng xuất | web_shell: tách tại `[data-profile-side]` |

Đã nối: **17/17** phần tử chết/lỗi/trống ở bảng 1. Còn "Sắp có" có nhãn (không đổi): đăng nhập SMS/Zalo/Apple; Google tùy cấu hình.

## 3. Không đổi / cố ý
- Không migration (ảnh trong `module_records`, trường mới trong `users.profile` JSONB). Không màn mới.
- Không sửa file khu quản trị/chủ quán. app_nav.js không sửa (hàng theo vai vẫn chèn sau nút Cài đặt).
- Chi tiêu là ước tính từ giá món lúc chọn × số người (không có hóa đơn thật).

## 4. Cần chủ dự án quyết
1. Mặc định đồng ý AI (ROADMAP quyết định 3): hiện "Chưa chọn" = vẫn dùng trí nhớ như trước. Theo Nghị định 13 nên mặc định TẮT cho đến khi người dùng bật — đổi một dòng (`personalizationOff`) nhưng Măm sẽ hết nhớ với mọi người chưa bật.
2. Giàu đạm / Low Carb chỉ lưu (catalogue không có số đạm/tinh bột từng món). Có muốn thêm dữ liệu dinh dưỡng để ưu tiên thật không?
3. Ảnh tải lên lưu base64 trong Postgres (≤200 KB/người). Nếu nhiều người dùng nên chuyển sang lưu trữ object (S3/R2).
