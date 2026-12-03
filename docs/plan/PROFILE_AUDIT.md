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

## Đợt 2 (03/12) — agent profile2, branch `wip/profile2`
Research: `docs/plan/PROFILE_RESEARCH.md` (Samsung Food, Yummly, Mealime, MyFitnessPal, Lose It, Yazio, HelloFresh, Paprika, Cookpad, Grab, ShopeeFood, Swiggy, Zomato; Luật 91/2025/QH15 + NĐ 356/2025 — NĐ 13/2023 hết hiệu lực 01/01/2026). Không màn mới, không migration (trường mới trong `users.profile` JSONB). Khách: hồ sơ khách vẫn ở server (tài khoản `gst-…` như trước) — bắt buộc để dị ứng hộ ăn được lọc ở server; không để riêng localStorage.

| Phần | Màn | Tác dụng thật | API / lưu |
|---|---|---|---|
| **Hộ ăn** (P0): thành viên tên, nhóm tuổi, dị ứng riêng, "Ăn chung"; ≤10 người; dị ứng cần ô xác nhận "người này/giám hộ đồng ý" (dữ liệu sức khỏe nhạy cảm) | M1-S09 khối + hộp thoại | `hard_allergies` = dị ứng của bạn (`self_allergies`) ∪ dị ứng người **ăn chung** — tính lại ở server mỗi lần lưu ⇒ **mọi đường** (Hôm nay, vòng quay, Măm, M11, tủ lạnh, Khám phá, thực đơn quán, mở món, Hỏi Măm khi nấu) lọc cứng. Client cũ gửi `hard_allergies` chỉ sửa được phần của mình, không bỏ được dị ứng thành viên. Nút "Đặt số người ăn = N" | `PATCH /me/profile` `household`, `self_allergies` |
| M1-S05 | M1-S05 | Sửa `self_allergies`; ghi chú "dữ liệu sức khỏe (nhạy cảm)" + "Cộng thêm dị ứng của người ăn chung: …"; màu ô theo giá trị đã lưu (trước: 2 ô mẫu màu hồng trông như đã chọn) | |
| **Nguyên liệu không thích** (P0): ≤30 từ, gợi ý nhanh (rau mùi, ngò gai, hành, nội tạng…), **Xếp sau** (−25 điểm + lý do "bạn không thích") / **Ẩn hẳn**; "Bỏ ẩn tất cả" món đã bấm không thích | M1-S09 | `buildCandidates` (mọi đường dùng cổng chung) + `isDishSafeForUser` (chế độ ẩn). Khớp nguyên từ, giữ dấu ("ngò" ≠ "ngó sen", "hành" ≠ "chành") trên tên món + tên nguyên liệu | `disliked_ingredients`, `dislike_mode`, `disliked_dish_ids` |
| **Bếp của tôi** (P1): thời gian tối đa 15'–2h, trình độ (mới tập / thường ngày / thạo), dụng cụ (6 loại) | M1-S09 | Đường **tự nấu** của `buildCandidates` (Hôm nay chế độ nấu, M11, tủ lạnh, chip chat): quá thời gian (prep+cook+wait), "Khó" khi mới tập, cần dụng cụ không có (chữ trong công thức, bỏ qua câu có "hoặc") → không gợi ý tự nấu, quán vẫn được; lý do `cook_prefs`. Món chưa có thời gian không bị lọc. Người mới tập: món dễ +6, trung bình −6 | `cook_max_minutes`, `cook_skill`, `kitchen_tools` (`src/services/kitchenPrefs.js`) |
| **Địa chỉ đã lưu** (P1): Nhà / Công ty / Khác, lưu vị trí đang dùng, bấm để đổi | M1-S09 | Đổi `lat/lng` → quán gần, Hôm nay, thời tiết | `saved_places`, `location_source` |
| **Mức hoàn thiện** (P1): thanh % 8 mục, chip mục còn thiếu mở đúng chỗ sửa | M1-S09 | Chỉ hiển thị | `GET /me/completeness` |
| **Đồng ý từng mục đích** (P0): Cá nhân hóa AI (công tắc cũ), **Vị trí GPS** (mới — "Dùng vị trí hiện tại" hỏi đồng ý trước, không chọn sẵn; tắt = xóa tọa độ GPS + địa chỉ lưu từ GPS), dị ứng hộ ăn; **Lịch sử đồng ý** (thời điểm, mục đích, phiên bản thông báo 2026-12-03, kênh) — server ghi, client không sửa được; có trong Xuất dữ liệu | M1-S10, M1-S08 (hộp hỏi) | Server từ chối lưu tọa độ GPS khi chưa đồng ý | `gps_consent`, `consent_log` (chỉ server) |
| **Liên kết tài khoản** (P1): SĐT / Google (email che) / Zalo, Apple "Sắp có" | M1-S10 | Hiển thị | `GET /auth/me` `linked` |
| **Đăng xuất mọi thiết bị khác** (P1) | M1-S10 (hộp xác nhận) | Token cấp trước mốc bị từ chối ở `authenticate`; thiết bị này nhận token mới (`TOV_AUTH.adopt`) | `POST /me/sessions/revoke-others`, `sessions_valid_after` (ms, chỉ server), claim `iat_ms` |
| Sửa nhỏ | M1-S10 | Che SĐT dạng +84 (trước hiện đủ số) | |

Chưa làm (P2, lý do trong research): mục tiêu calo/ngày, ngôn ngữ/đơn vị, danh sách phiên chi tiết, xóa có hạn chờ, thành tích/streak. Giờ ăn: đã có ở M8-S04.
Test: `tests/profile2.test.js` (7), `tests/ui-profile2.test.js` (6), `tests/postgres/profile2-live.test.js` (1). Ảnh: `work/profile2/{before,after}/` (thư mục project), luồng Playwright `work/profile2/flow.cjs`.

### Cần chủ dự án quyết (đợt 2)
1. Hộ ăn: dị ứng người **ăn chung** luôn lọc cứng mọi gợi ý (kể cả khi ăn một mình). Có cần nút "Hôm nay ăn một mình" tạm tắt không? (Hiện: bấm "Ăn chung" từng người.)
2. GPS: người dùng cũ đã lưu tọa độ GPS trước đợt này (area_name "Vị trí GPS") chưa có bản ghi đồng ý — giữ nguyên hay hỏi lại lần tới?
3. Mặc định đồng ý AI (quyết định 14a cũ) vẫn chờ: Luật 91 nói im lặng không phải đồng ý → nên chuyển "Chưa chọn" = tắt.

## Đợt 3 (03/12) — agent profile3, branch `wip/profile3`
Làm các mục P2 của `PROFILE_RESEARCH.md` §4. Không màn mới (khối trong M1-S09/S10), **không migration**: phiên và yêu cầu xóa là bản ghi M1 trong `module_records` (migration 012) ⇒ có trong Xuất dữ liệu, bị xóa cùng tài khoản; `kcal_goal` trong `users.profile`.

| Phần | Màn | Tác dụng thật | API / lưu |
|---|---|---|---|
| **Mục tiêu năng lượng** (#9): tùy chọn 1000–4000 kcal/ngày (chip 1500–2500 + ô nhập), "Bỏ mục tiêu"; ghi rõ **không phải tư vấn y khoa/dinh dưỡng** | M1-S09 | Tiến độ hôm nay **chỉ** từ món đã ghi "Đã ăn"/tự nấu hôm nay có kcal trong dữ liệu món: "620 / 1.800 kcal · x/y món có kcal" + chú thích khi có món thiếu kcal. Gợi ý: mục tiêu một bữa = phần còn lại trong ngày (kẹp 15–40% mục tiêu); món có kcal ≤ mức đó +5 điểm, > 125% −5; **món không có kcal không bị đụng, không lọc món nào** (`kcal_fit` trên ứng viên) | `kcal_goal`; `GET /me/stats` → `kcal_today`; `mealKcalTarget` (`candidatePipeline.js`) |
| **Chuỗi ngày & món mới thử** (#13) | M1-S09 (thẻ Thống kê) | Chuỗi = ngày liên tiếp (giờ VN) có bữa đã ghi, còn sống nếu hôm qua có; dài nhất; món lần đầu ghi trong 30 ngày. Rỗng: "Chưa có chuỗi — ghi Đã ăn…". Huy hiệu không lặp lại: nút sang M12-S02 | `GET /me/stats` `streak_days`, `best_streak_days`, `logged_today`, `new_dishes_30d` (theo mốc xóa lịch sử của Măm) |
| **Thiết bị đang đăng nhập** (#11) | M1-S10 | Mỗi lần đăng nhập OTP/Google tạo phiên (nhãn "Chrome · Windows" từ User-Agent; **không lưu UA thô, không IP**), token mang `sid`; phiên bị xóa ⇒ token bị từ chối ngay (cả instance khác). Danh sách: thiết bị, "vừa dùng/x giờ trước" (ghi tối đa 5 phút/lần), giờ đăng nhập, "Đang dùng"; **Đăng xuất từng phiên** (không xóa được phiên hiện tại); "Đăng xuất mọi thiết bị khác" giữ phiên này, xóa phiên khác. Token cũ (trước đợt 3) không có tên — ghi chú hướng dẫn. Giữ 20 phiên mới nhất. Khách: không có danh sách | `GET /me/sessions`, `DELETE /me/sessions/:id`; `src/services/accountSessions.js` |
| **Xóa có hạn chờ** (#12): gõ XÓA → "Hẹn xóa sau 14 ngày" | M1-S10 (hộp cũ) + banner M1-S09/S10 | Tài khoản: ghi yêu cầu, **đăng xuất mọi thiết bị**; đăng nhập lại → thông báo + banner "Hủy yêu cầu xóa, giữ tài khoản". Hết hạn: job `purgeDueDeletions` (chạy lúc khởi động + mỗi giờ, `server.js`) xóa tài khoản + dữ liệu module như DELETE /me. Khách: xóa ngay. Quản trị viên cấp cao cuối cùng: 409. **`DELETE /me` (xóa ngay) giữ nguyên** cho client cũ | `POST/GET/DELETE /me/deletion`; `/auth/me` + phản hồi đăng nhập có `deletion_pending` |
| Ngôn ngữ & đơn vị (#10) | — | **Bỏ qua**: app không có chuỗi tiếng Anh/i18n nào (chỉ tiếng Việt; mã có `vi-VN` cho giọng nói). Thêm công tắc khi chưa có bản dịch là bịa | — |

Test: `tests/profile3.test.js` (7), `tests/ui-profile3.test.js` (5), `tests/postgres/profile3-live.test.js` (1); sửa 2 test cũ theo hành vi mới (`ui-profile` xóa → POST /me/deletion; `ui-profile2` thứ tự khối). Ảnh + luồng Playwright: `work/profile3/` (thư mục project): `M1-S09_{empty,kcal}_{430,1400}.png`, `M1-S10_{sessions,delete,pending}_{430,1400}.png`, `flow.cjs` (2 thiết bị → đăng xuất một → thiết bị kia bị từ chối; gõ XÓA → về M1-S01; đăng nhập lại → thông báo → hủy).

### Cần chủ dự án quyết (đợt 3)
1. Hạn chờ xóa: đang **14 ngày** (NĐ 356 cho tối đa 20 ngày xử lý yêu cầu xóa — 14 ngày nằm trong hạn). Muốn 7 hay 30?
2. Trong hạn chờ, đăng nhập lại **không tự hủy** — phải bấm "Hủy yêu cầu xóa". Có muốn đăng nhập = tự hủy không?
3. Mục tiêu kcal: hiện chỉ +5/−5 điểm, catalogue chỉ một phần món có kcal. Có cần cảnh báo khi vượt mục tiêu không (hiện chỉ đổi màu thanh)?
