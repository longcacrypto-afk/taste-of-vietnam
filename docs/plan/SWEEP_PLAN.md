# Rà soát màn — nhóm "plan" (2026-12-02 chiều, nhánh `wip/sw-plan` từ `wip/integ-0212`)

Phạm vi: 18 màn — M8-S01..S04 (thông báo), M11-S01..S03 (thực đơn tuần / mâm cơm / đi chợ / tủ lạnh), M12-S01..S03 (vote nhóm, streak, đánh giá GPS), M13-S01..S02 (đặt bàn phía khách, ví voucher), M14-S01..S02 (câu chuyện món), M15-S01..S02 (food trail, hộ chiếu QR), M16-S01..S02 (dịch thực đơn, thẻ gọi món).

Cách kiểm: local PG `tov_sw_plan_app` (port 4710, seed demo), Playwright ở 430px và 1400px, vai **khách** (guest token) và **người dùng** đăng nhập (0900000003); chủ quán 0900000002 dùng qua API để trả lời đặt bàn (màn của chủ quán M6-S02 thuộc nhóm khác). Script: `work/sweep-plan/audit.cjs` (mọi nút/link/ô nhập nhìn thấy, chữ "Sắp có"/undefined/NaN/null, pill demo, lỗi console, tràn ngang, HTTP ≥400) và `work/sweep-plan/flow.cjs` (đặt bàn → quán xác nhận/từ chối → khách thấy + hộp thư; dị ứng trứng+tôm → M15/M16; tạo phòng vote). Ảnh: `work/sweep-plan/{before2,after2,after}/` (thư mục project, không trong repo).

Kết quả máy quét trước và sau: 18 màn × 2 độ rộng × 2 vai = 72 lần mở, **0 nút chết, 0 lỗi trang/console (trừ ảnh ngoài bị proxy sandbox chặn 407), 0 tràn ngang, 0 chữ "Sắp có"/undefined**. Lỗi tìm được nằm ở hành vi và dữ liệu, không ở khung.

## Bảng

| Màn | Trước | Đã sửa | Còn lại + lý do |
|---|---|---|---|
| M8-S01 Hộp thư | Chủ quán xác nhận/từ chối đặt bàn nhưng khách không có thông báo nào; dữ liệu cũ khi quay lại màn | Mỗi câu trả lời của quán → 1 thông báo trong ứng dụng (id cố định `M8-BK-<mã>-<trạng thái>`, ghi 1 lần, **không tính** vào giới hạn 2 nhắc bữa/ngày vì là giao dịch của chính khách), nhãn "Đặt bàn"; màn tải lại mỗi lần vào (`fresh`) | Web Push vẫn sandbox (chỉ trong ứng dụng). Pill "Dữ liệu demo" là của mẫu câu nhắc bữa (seed) — đúng quy tắc |
| M8-S02 Chi tiết | Phụ đề cố định "Ngữ cảnh Thời tiết"; thông báo không thời tiết vẫn ghi "Không có dữ liệu thời tiết" | Phụ đề theo loại (Trạng thái đặt bàn / Ngữ cảnh thời tiết / Nhắc bữa); thông báo đặt bàn có nút "Mở Đặt bàn →" (M13-S01), không nói thời tiết | — |
| M8-S03 Tuỳ chỉnh | Bật/tắt 3 công tắc lưu PG, ghi chú theo trạng thái — đạt | — | — |
| M8-S04 Lịch nhắc | Đổi giờ, bật/tắt từng bữa, "Lần nhắc tới" — đạt | — | — |
| M11-S01 Thực đơn 7 ngày | Mâm cơm, Đổi/🎲/📌/✕, Cả ngày, Lên lại cả tuần, số người — đạt (lưới 2 cột ≥1024px) | — | Backlog cũ: món rau/canh không nước mắm cho người dị ứng cá (quyết định 13) |
| M11-S02 Giỏ đi chợ | Đánh dấu đã mua, thêm/xoá món tự thêm, trừ tủ lạnh — đạt | — | — |
| M11-S03 Tủ lạnh có gì | Nhập nhanh nguyên liệu, gợi ý qua cổng dị ứng — đạt | — | — |
| M12-S01 Vote nhóm | Tạo/tham gia phòng, lọc dị ứng gộp cả nhóm — đạt; số phiếu cũ khi quay lại màn | Tải lại mỗi lần vào (`fresh`) để thấy phiếu người khác | Ảnh hero là ảnh thiết kế gốc (giữ phần tử gốc) |
| M12-S02 Streak & huy hiệu | Từ lịch sử bữa đã ghi — đạt | — | — |
| M12-S03 Đánh giá GPS | Gửi bằng vị trí thật thiết bị (≤500 m), mẫu demo có pill — đạt; danh sách cũ khi quay lại | `fresh` | — |
| M13-S01 Đặt bàn (khách) | **Không khớp Cổng Quán**: báo "Xác nhận tức thì" trong khi quán phải xác nhận/từ chối ở M6-S02; khách không thấy trạng thái quán; lượt bị từ chối **biến mất** khỏi danh sách (không lý do); bấm Huỷ không hỏi lại; nút quay lại mở chi tiết quán cũ (không phải quán đang chọn); tab desktop ghi "Instant Confirmed" | API `GET /bookings` thêm `active` (lượt còn giờ hẹn: đang giữ/đã xác nhận/bị từ chối); mỗi lượt có pill "Chờ quán xác nhận / Quán đã xác nhận / Quán đã từ chối" + "Lý do quán: … bàn đã được trả lại"; sau khi đặt: "Đã giữ bàn · Trạng thái: Chờ quán xác nhận"; Huỷ có hộp xác nhận, chỉ hiện với lượt còn hiệu lực; quay lại → chi tiết đúng quán đang chọn; desktop dùng cùng trạng thái; `fresh` | Chỉ 6 quán demo có cấu hình nhận đặt bàn (`M13-CFG-*`); quán mới được duyệt **chưa có cách bật nhận đặt bàn** (công tắc phải nằm trong M6-S03 — file nhóm Cổng Quán) → cần anh quyết. Zalo/SMS báo khách: sandbox (quyết định 15) |
| M13-S02 Ví voucher | Lưu ví, QR ký HMAC, áp dụng MoMo/ZaloPay sandbox `money_moved:false` — đạt | — | Voucher là demo (pill) |
| M14-S01 Câu chuyện món | Nút quay lại mở món đang mở trước đó, không phải món của câu chuyện | Quay lại → đúng món của câu chuyện (`P2.dish`) | Nội dung câu chuyện là demo (pill) |
| M14-S02 So sánh vùng miền | Phụ đề cố định "Phở Bắc vs Phở Nam" kể cả khi đang xem Cơm tấm / Bún bò | Phụ đề = tên câu chuyện đang xem | Mỗi câu chuyện chỉ có 2 biến tấu trong seed dù tiêu đề gốc "3 Miền" — cần nội dung có nguồn cho miền thứ 3, không tự viết |
| M15-S01 Food trail | "Đang mở · 6h–22h" lấy từ giờ demo **chưa xác minh** (trái quy tắc "không bao giờ nói đang mở khi chưa chắc"); món của trạm gợi ý cả khi người dùng dị ứng (chỉ có chip "Có trứng"); nhãn dị ứng chưa gộp nhãn suy ra | Mở/đóng chỉ từ `getPlaceOpenStatus` (giờ đã xác minh, theo từng ngày — cùng logic Cổng Quán); chưa xác minh → "Giờ chưa xác minh · tham khảo 6h–21h"; dị ứng lọc cứng: món của trạm không hợp hồ sơ bị thay bằng **món an toàn có thật trong thực đơn quán** (còn bán, không phải đồ uống) hoặc "Chọn món an toàn tại quán — hãy hỏi quán"; giá món bị loại không hiện; `effectiveAllergens` | Quán demo chưa có giờ xác minh nên mọi trạm hiện "Giờ chưa xác minh" tới khi chủ quán nhập giờ |
| M15-S02 Hộ chiếu | Đóng dấu bằng mã QR + GPS tuỳ chọn, mỗi trạm 1 lần — đạt | — | Chưa mở camera quét QR (nhập mã) — có ghi rõ trên màn |
| M16-S01 Dịch thực đơn | Thực đơn mẫu (từ thư viện món) có cả món chứa dị ứng của người dùng; thực đơn dán vào chỉ cảnh báo chung "Contains…", không nói "không hợp dị ứng của anh" | Thực đơn mẫu **bỏ** món không hợp dị ứng ("Đã ẩn N món mẫu…"); thực đơn dán vào: dòng chạm dị ứng của hồ sơ có thẻ đỏ "⛔ Không hợp dị ứng của anh (tôm) — đừng gọi món này nếu quán không bỏ được" + đếm | Dịch bằng từ điển (không LLM): ~156/168 dòng mẫu "chưa dịch được" — muốn dùng LLM cần anh quyết (chi phí) |
| M16-S02 Thẻ gọi món | 4 câu "Cho tôi một…" lấy 4 món đầu thư viện bất kể dị ứng; câu mẫu cố định "Tôi bị dị ứng tôm và đậu phộng" hiện cả khi hồ sơ khác | Câu gọi món chỉ từ món không chạm dị ứng, không phải đồ uống; có dị ứng trong hồ sơ → câu "Tôi bị dị ứng …" theo hồ sơ thay câu mẫu | — |
| Chung (mọi màn dùng `mobileHeader`) | Nút quay lại có nhãn trợ năng "Mở tùy chọn" | `aria-label="Quay lại"`, nút mũ đầu bếp "Hỏi Măm" (ui_kit.js, 2 thuộc tính) | — |
| Chung (product_runtime.js) | Màn live giữ dữ liệu cũ mãi tới khi tự bấm (vd quán đã từ chối mà khách vẫn thấy "Chờ") | Cờ `fresh: true` trên màn live → tải lại ngầm khi vào màn, giữ bản cũ trên màn tới khi có bản mới (không nháy "đang tải"); dùng cho M13-S01, M8-S01, M12-S01, M12-S03 | — |

Tổng: **18 màn đã rà, 15 lỗi tìm thấy, 15 đã sửa**; 0 màn mới, 0 migration (không cần 024).

## Thay đổi code
- `src/modules/m13.js`: `GET /bookings` trả `active`; `confirmation.mode = 'hold_then_place_confirms'` + ghi chú đúng; `is_future`.
- `src/modules/m8.js`: `syncBookingNotes` (đọc bản ghi M13, ghi thông báo `slot:'booking'` id cố định, ngoài giới hạn); `pubNote.booking`.
- `src/modules/m15.js`: giờ mở qua `placeHours.getPlaceOpenStatus`; `effectiveAllergens`; `allergy_conflict`, `allergy_conflict_tags`, `safe_alternative` theo hồ sơ (`hard_allergies`, món chưa khai báo nhãn = không an toàn).
- `src/modules/m16.js`: lọc dị ứng câu gọi món + thực đơn mẫu; `user_allergy_conflict` cho dòng dán vào; `hidden_for_allergies`, `user_conflicts`.
- UI: `ui-design/src/live/{m8,m12,m13,m14,m15,m16}.js`; chung tối thiểu: `ui_kit.js` (2 aria-label), `product_runtime.js` (`revalidate` + 1 dòng trong `goScreen`).
- Test: `tests/sweep-plan.test.js` (5), `tests/postgres/sweep-plan.test.js` (1).

## Cần anh quyết
1. Quán mới được duyệt có tự **mở nhận đặt bàn** không (mặc định số bàn/khung giờ), hay thêm công tắc "Nhận đặt bàn qua app" trong M6-S03 (nhóm Cổng Quán làm)?
2. M16 dịch: giữ từ điển (miễn phí, nhiều dòng "chưa dịch được") hay dùng LLM có hậu kiểm dị ứng?
3. M14-S02 "So sánh Vị 3 Miền": cần nguồn cho biến tấu miền thứ 3 của từng món, hay đổi chữ hiển thị theo số biến tấu thật?
