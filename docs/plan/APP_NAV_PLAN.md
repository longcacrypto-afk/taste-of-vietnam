# Kế hoạch: biến 101 màn thành ứng dụng thật (owner duyệt 2026-11-29 15:51, msg e63eca49)

Owner: "ok chia nhỏ ra triển khai và commit github" + chạy tự động 2026-11-30 (credit 2026-11-29 đã 68%).
Mỗi phần: làm, test, chụp ảnh, commit, push GitHub (main + feat/live-modules), deploy Render, kiểm prod, ghi trạng thái vào mục "Trạng thái" dưới đây.

## Bối cảnh (audit 2026-11-29, docs/plan/APP_GAP_REPORT.md)
- Repo: <repo>, branch feat/live-modules (= origin/main = 6c80de8 lúc lập kế hoạch).
- 101 màn: M1 10, M2 8, M3 7, M4 6, M5 5, M6 9, M7 8, M8 4, M9 9, M10 6, M11 3, M12 3, M13–M20 mỗi module 2, W 5.
  - Khách: M1–M5, M8, M11–M16, M18–M20, W. Chủ quán: M6, M7. Quản trị: M9, M10, M17.
- /app luôn hiện UI điện thoại (app_shell.html ~4559-4571 initPwaMobileMode). / ở màn rộng hiện Live App 18 tab (giống xem UI).
- Phone chỉ bấm tới được M1–M5, M8. M3-S03 (Quay món), M11–M20, W không có nút dẫn tới (màn vẫn chạy khi mở trực tiếp).
- Quán gần M4-S01/S02: product_runtime.js:814-822 luôn gọi /places?dish_id → 1 quán thay vì 8.
- Khám phá M2-S01/S02: trang 20, không phân trang (product_runtime.js:756-766, app_shell.html:3136).
- Desktop Explore dùng safe_only=false (app_shell.html:3136) → vi phạm lọc dị ứng 100%. Phải bỏ.
- M2-S03 thiếu thẻ "Toàn quốc" (35 món toan_quoc) (product_runtime.js:726-732).

## Quy tắc owner
- Không thêm màn mới (control nhỏ trong màn có sẵn được). Giữ mọi phần tử UI gốc. Không bịa dữ liệu. Demo có pill "Dữ liệu demo". Không đụng mobile-flutter/.
- Dị ứng lọc cứng 100%. Không pkill node, chỉ dừng server theo PID. Lặp quá 2 lần thì dừng và báo.
- Không in token/key.

## Phần 1 (2026-11-30 11:45): Lối vào trên điện thoại
- Hàng icon "Tiện ích" trên Trang chủ (M3-S01 hoặc màn home thực tế của /app): Quay món M3-S03, Quán gần M4-S01, Thực đơn tuần M11-S01, Bình chọn nhóm M12-S01, Đặt bàn M13-S01, Văn hóa M14-S01, Food trail M15-S01, Dịch menu M16-S01, Tủ lạnh M18-S01, Dinh dưỡng M19-S01, Bếp cộng đồng M20-S01, Bộ sưu tập W-S01.
- Profile (M1-S09): mục theo vai — "Quản lý quán" (merchant → M6/M7), "Quản trị" (admin/super_admin → M9, M10, M17). Ẩn với khách thường.
- Test reachability (BFS onclick từ Home theo từng vai) → mọi màn của vai đó tới được. Thêm test vào tests/.

## Phần 2 (2026-11-30 13:30): Sửa dữ liệu
- Quán gần: mở không có món → /places (đủ 8); mở từ món → giữ lọc.
- "Xem thêm" phân trang ở Khám phá (mobile + desktop).
- Thẻ "Toàn quốc" ở M2-S03.
- Bỏ safe_only=false trên desktop; test dị ứng.

## Phần 3 (2026-11-30 15:30): Desktop thành ứng dụng web (khung)
- / và /app ở màn rộng (≥1024px): khung web-app có thanh bên trái: Trang chủ, Khám phá, Măm, Quán gần, Đã lưu, Tiện ích, Profile (+ Quản lý quán / Quản trị theo vai). Nội dung là chính các màn hiện có, dàn rộng. Không còn lưới 18 tab module trên route sản phẩm.
- Lưới 18 tab cũ chuyển vào /studio (vẫn cần STUDIO_PASSWORD).
- Đường dẫn thật + Back trình duyệt (history API, ví dụ /app/mon/DISH-D001, /app/quan, /app/mam). Server phải trả index.html cho /app/* (kiểm servePages/server).
- Mobile (<1024px) giữ như cũ.

## Phần 4 (2026-11-30 17:30): Desktop dàn rộng + rà soát cuối
- Bố cục rộng cho màn chính: lưới món nhiều cột, bản đồ cạnh danh sách quán, Măm chat cột giữa, Profile 2 cột. Các màn còn lại hiển thị trong cột nội dung giới hạn ~960px.
- Crawl toàn bộ 101 màn ở 1400px và 430px: không lỗi trang, không mã màn hiển thị, tới được từ menu.
- Cập nhật docs/LIVE_MODULES.md (mục điều hướng) và báo owner tổng kết.

## Trạng thái
(mỗi lần chạy ghi: phần, commit, deploy id, test, vấn đề)
- **Phần 1: xong** (2026-11-29 ~17:30 +07). Commit `6fd9679` (push origin main + feat/live-modules). Deploy Render `dep-dc5v7o5g1s2s73bppgr0` → live; prod /health healthy (postgres), /app có hàng "Tiện ích" (kiểm bằng Playwright 430px: bấm Tủ lạnh mở M18-S01; Profile khách có "Đăng nhập").
  - Mới: ui-design/src/app_nav.js (nạp sau mam_ui.js, trước consumer_mode.js). Home M3-S01: hàng "Tiện ích" 12 icon (Quay món, Quán gần, Thực đơn tuần, Bình chọn nhóm, Đặt bàn, Văn hóa món, Food trail, Dịch menu, Tủ lạnh, Dinh dưỡng, Bếp cộng đồng, Bản web=W-S01) sau khối "Gợi ý Hôm nay". Profile M1-S09 theo vai từ GET /auth/me: "Quản lý quán" (merchant/merchant_owner/merchant_staff → M6-S02, M6-S01, M7-S01); "Quản trị" (content_moderator/ops_admin/super_admin → M9-S01; super_admin thêm M10-S01, M17-S01); khách (guest) có "Đăng nhập tài khoản" → M1-S01; user thường không có mục thêm. Nút "Quản trị nội dung" cũ của admin_forms.js chuyển vào app_nav.js (không trùng).
  - Thêm để khách tới đủ màn (link nhỏ trong màn có sẵn): M2-S01→M2-S03 "Món theo vùng miền", M2-S04→M3-S02 "Vì sao Măm gợi ý món này?", M3-S02→M3-S06 "Góp ý cho gợi ý này", M12-S02→M12-S03, M19-S01→M19-S02. Sidebar admin thêm M10-S05, M17-S02. Sửa nút back M18-S01/M19-S01/M20-S01 (trước gọi goScreen('Today'/'Profile'/'Explore') không chạy) và tab Profile bị sáng sai ở M11–M19.
  - Test: tests/app-nav-reachability.test.js (7 test: BFS template + bottom bar + live wiring + app_nav theo vai guest/user/merchant/super_admin, kiểm không lọt màn vai khác, kiểm không rỗng). npm test 518/518; test:db 187/187 (lần 1–2 lỗi flaky "Unable to deserialize cloned data", lần 3 xanh; gaps-live chạy riêng xanh). Sửa 2 test cũ theo yêu cầu mới (thứ tự bundle có app_nav.js; admin entry chỉ ở Profile).
  - BFS DOM thật (scripts/app-nav-bfs.cjs, Playwright, local): khách 59, merchant 76 (đủ M6/M7), super_admin 76 (đủ M9/M10/M17). Màn chỉ mở qua kết quả thao tác (không phải onclick): M3-S07, M5-S05, M8-S02, W-S04, M20-S02; M1-S02 gộp vào M1-S01.
  - Ảnh: work/app-nav-shots/p1/ (home_430_tienich, home_430_top, profile_guest/merchant/admin_430, open_M11-S01/M3-S03/W-S01/M13-S01_from_tap_430, prod_home_tienich_430, prod_open_M18-S01_430).
  - Còn lại: W-S01 là trang chủ bản web (desktop) nên nhãn là "Bản web", không phải "Bộ sưu tập" (bộ sưu tập là W-S05, mở được từ W-S01). Hàng Tiện ích nằm dưới khối Gợi ý, ở 430px phải cuộn mới thấy hết. Tiêu đề phụ một số màn M18–M20 vẫn tiếng Anh ("Smart Fridge Inventory"…) — để Phần 4.
- **Phần 2: xong** (2026-11-29 ~17:25 +07). Commit `584d080` (push origin main + feat/live-modules). Deploy Render `dep-dc5vgbqjnfac73e2i4u0` → live; prod /health healthy (postgres); Playwright prod 430px: Quán gần từ Tiện ích "Tất cả quán quanh bạn · 8 quán" (8 thẻ); Khám phá "Xem thêm" 20→40/158; Vùng miền 4 thẻ (36/33/54 + Toàn quốc 35); desktop 1400 Explore 20→40/158, URL chỉ `?page=1`, `?page=2` (không còn safe_only=false).
  - Quán gần (product_runtime.js `<places-scope>`): state.placeScope "all"|"dish", quyết khi vào M4/M5 (nextPlaceScope): từ màn món (M2-S04..S07, M3-S02..S06) hoặc P2.dish(id,'M4-…') → lọc dish_id; từ nơi khác (Tiện ích, Home, W) → GET /places; đi trong M4/M5 giữ nguyên. Cache key placesKey() ("places:all" | "places:<dish>") dùng cho bản đồ, báo sai, gọi, đặt món. Dòng nhỏ trên danh sách: "Tất cả quán quanh bạn · N quán" hoặc "Quán có bán <món> · Xem tất cả quán" (P2.allPlaces). Chế độ tất cả: dòng giá = món đầu tiên đang bán trên menu quán (giá · tên). Từ quán (chế độ tất cả) bấm "Đặt món / Maps" mà quán không bán món đang chọn → mở Thực đơn M4-S04 + thông báo "Chọn món trong thực đơn của quán để đặt món."
  - Xem thêm: M2-S01/M2-S02 nút "Xem thêm món (X/Y)" (P2.more, nối trang kế, giữ vị trí cuộn), hết thì "Đã hiện hết Y món". Desktop: #live-explore-more dưới lưới, loadLiveExplore(page).
  - M2-S03: thêm thẻ thứ 4 "Món Phổ Biến Toàn Quốc" (clone thẻ Nam, đếm /dishes?region=toan_quoc). API nhận region=toan_quoc (dishContract.js; docs/M2_API.md). Sửa ảnh thẻ Miền Bắc bị thu nhỏ thành logo 36px (data-img 034).
  - Việt hóa tiêu đề: M18-S01 "Tủ lạnh", M19-S01 "Dinh dưỡng", M20-S01 "Bếp cộng đồng".
  - Test: tests/app-nav-data.test.js (6 test: scope Quán gần, nextPlaceScope, phân trang mobile + API tới hết, Toàn quốc, desktop Explore không safe_only + phân trang + không lọt món dị ứng, lọc dị ứng mặc định). tests/helpers/ui-desktop-proof.cjs thêm 2 helper mới (vẫn 207 assertion). npm test 524/524; test:db 187/187 (lần 1 xanh).
  - Ảnh: work/app-nav-shots/p2/ (nearby_all_430, nearby_dish_430, nearby_all_order_430, explore_more_430(+_full), explore_after_more_viewport_430, regions_430, titles_M18_M19_M20_430, desktop_explore_more_1400; prod_nearby_all_430, prod_explore_after_more_430, prod_regions_430, prod_desktop_explore_more_1400). Ảnh local chạy DB riêng tov_p2shots (migrate + db:seed, 158 món/8 quán) để không đụng tov_chatui.
  - Còn lại: chỉ có 1 ảnh món thật cho toan_quoc (trùng ảnh thẻ Nam) nên thẻ Toàn quốc dùng ảnh minh họa chung 298. Desktop Explore không có pill "Dữ liệu demo" trên thẻ món demo (có từ trước). Bottom bar sáng tab "Saved" ở các màn M4 (có từ trước, Phần 4 xem). Desktop Explore chưa có nút lọc "Toàn quốc" (chỉ Tất cả/Bắc/Trung/Nam).
- **Vòng quay + Giọng nói Măm + Chọn món thực đơn: xong** (2026-11-29 ~18:00 +07). Commit `66baf57` (A vòng quay + B giọng nói, deploy `dep-dc600pd6e07s73cbesfg` live) và `792642a` (C chọn món M11 + sửa thêm vòng quay, deploy `dep-dc604mu1egvs73dh7jlg`), push origin main + feat/live-modules. npm test 539/539; test:db 187/187.
  - Vòng quay M3-S03: điện thoại trước đây báo tên món ngay lúc bấm, trước khi bánh xe dừng; "Xem quán" mở M4-S03 trống. Giờ: "Đang quay…" tới khi dừng (1,8 s), kim chỉ đúng món được báo (đã kiểm), Xem quán → quán bán món (chỉ hiện khi có quán gần), thêm Xem món / Xem công thức, nút "QUAY LẠI MÓN KHÁC". Desktop trước đây gọi /suggestions/game và các ô khác là "·": giờ dùng /suggestions/spin như điện thoại, các ô là tên món thật trong cùng danh sách, "Món của bạn" (không phải lúc nào cũng "trưa"), ẩn "Xem quán gần" khi không có quán bán món đó.
  - Giọng nói Măm (mam_chat.js): nút micro (Web Speech API vi-VN, hiện chữ đang nghe, tự gửi qua /chat, bấm lại để dừng, nhấp nháy đỏ, báo lỗi rõ), ẩn khi trình duyệt không hỗ trợ; nút loa "Đọc trả lời" (giọng vi, bỏ emoji/markdown, lưu localStorage tov_mam_speak). Không có STT/TTS phía máy chủ. docs/MAM_AI.md mục Giọng nói. tests/mam-voice.test.js.
  - M11 chọn món: Đổi món (bảng chọn: tìm, vùng miền, bữa), 🎲 Gợi ý khác, 📌 ghim (giữ khi Lên lại cả tuần), ✕ bỏ trống / + Thêm món; GET /meal-plans/weekly/options, PATCH bữa; dị ứng/đồ uống → 422. docs/LIVE_MODULES.md. tests/m11-choose.test.js.
  - Ảnh: work/voice-spin-shots/spin/, voice/, menu/ (local_* và prod_*).
  - Còn lại: chưa thử micro thật trên điện thoại (chỉ giả lập trong Playwright); biểu tượng emoji ở các ô vòng quay desktop vẫn là hình cố định; trong bảng chọn món chưa có ảnh món.
- **Phần 3: xong** (2026-11-30 ~12:30 +07). Branch feat/live-modules (wip trên `wip/p3-desktop`). ui-design/src/web_shell.js (nạp sau app_nav.js): ≥1024px trên `/`, `/app`, `/app/*` → body.web-app-mode, thanh bên trái 248px (Trang chủ, Khám phá, Măm, Quán gần → tất cả quán, Đã lưu, Tiện ích ▸ = danh sách Tiện ích của Home, Profile; + "Quản lý quán" M6-S02/M6-S01/M7-S01 cho merchant, "Quản trị" M9-S01 (+M10-S01, M17-S01 cho super_admin) theo GET /auth/me qua APP_NAV.profileEntries; khách có "Đăng nhập" dưới cùng). Nội dung = màn có sẵn trong cột 760px, ẩn bottom bar điện thoại. <1024px giữ nguyên. Đường dẫn thật mọi độ rộng: goScreen → pushState (/app, /app/mam, /app/kham-pha, /app/quan, /app/da-luu, /app/mon/<id>[/nau…], /app/quan/<id>[/thuc-don…], module khác /app/<slug>[/<n>]), popstate (Back) mở lại màn, vào thẳng URL mở đúng màn, URL lạ → /app. servePages.js trả index.html cho /app/* (không tên file), sw.js offline fallback. Lưới 18 tab chỉ còn ở /studio (STUDIO_PASSWORD; chưa đặt trên Render → 404) hoặc /?studio=1 ngoài production. Test: tests/web-shell.test.js (6) + sửa 3 test cũ (thứ tự bundle, guard route). npm test 545/545; test:db 187/187 (lần 1 flaky deserialize, lần 2 xanh). Ảnh: work/app-nav-shots/p3/ (home/mam/explore/dish_direct/quan/utilities_1400, home/mam_430, studio_1400).
  - Còn lại: nội dung vẫn là cột rộng 760px kiểu app (dàn rộng nhiều cột = Phần 4); sidebar chưa có avatar/tên người dùng; chưa kiểm sidebar merchant/admin bằng ảnh thật (chỉ test vm).
- **Phần 4: xong** (2026-11-30 ~12:50 +07). Commit 876bd56, deploy dep-dc6gqbkipgvc73ctvgp0 live, /health healthy. Bố cục ≥1024px (lưới nhiều cột, quán cạnh bản đồ, Măm 860px, Profile 2 cột, cột 960px), sửa màn chờ M3-S01, tab M4, Toàn quốc + pill demo desktop, Việt hóa PostGIS, Tiện ích vuốt 430px, đường vào W-S05 và màn con M6/M7/M9/M10/M17 trên điện thoại. Crawl 99/99 ở 1400 + 430 (docs/plan/CRAWL_101.md, scripts/crawl-screens.cjs; thực tế 99 ID). npm test 553/553, test:db 187 (flaky). Còn: chữ mẫu nháy lúc tải (wip/p4-bootpending, đỏ test #524).

- **Trạng thái Tủ lạnh ảnh AI (2026-11-30):** XONG — nút 📸 "Chụp tủ lạnh / ảnh nguyên liệu" trong M18-S01 (điện thoại + desktop), ≤4 ảnh → `POST /api/v1/fridge/photo` (chung hạn mức ảnh với chat, không lưu ảnh) → danh sách sửa được (tên từ điển, số lượng ước, đơn vị, ngăn, hạn theo loại, bỏ chọn, ⚠️ dị ứng) → lưu khi bấm xác nhận, gợi ý món tải lại. Commit 458bac0, deploy dep-dc6h40mc6qcc73c84rig.

- **Trạng thái Backlog-1 (2026-11-30 13:50):** XONG cả 3 — (1) hết nháy "Anh Long" (f27aea5, test #524 xanh, không xóa test); (2) ảnh tủ lạnh lọc thứ không phải nguyên liệu + 2 cột ≥1024px (5998c8d); (3) "⏰ Sắp hết hạn – nấu ngay" trong M18-S01, code không LLM, cổng dị ứng/chế độ ăn/không đồ uống, mở món/công thức (2872d24, ff958e7). Deploy dep-dc6hm04ipgvc73d0i8jg live; npm test 564/564, test:db 187/187.

- **Trạng thái Backlog-2 (2026-11-30 14:20):** XONG cả 3 — (1) migration 016 điền chi phí đi chợ DISH-101..112 (prod DISH-110 = 70.000đ), món demo chưa đủ giá qua đường tủ lạnh với nhãn "chưa có giá đi chợ" (0cda42f); (2) đơn vị lon (+củ, trái, nhánh, lát) trong `units` API + select M18 (b5305c9); (3) chip "🧊 Dùng đồ trong tủ" Măm chat → món từ tủ lạnh, ưu tiên sắp hết hạn, LLM chỉ giải thích (af7e408). Deploy dep-dc6i39nf3r2c73a67thg live, prod kiểm OK. npm test 575/575, test:db 188/188.

- **Trạng thái Backlog-3 (2026-12-02):** XONG việc 1–2 (việc 3 M11 desktop 2 cột chuyển cho ui-cook) — (1) bảng giá chợ có nguồn `docs/data/market-prices.csv` → 24/43 món demo có giá đi chợ ước tính (độ phủ ≥85% + min/max/người theo vai trò; Bún bò Nam Bộ 169.000đ/2), migration 017 (ba65f19); (2) 10 món rau/gỏi/luộc + canh có công thức nguồn và giá (D107–D116), migration 018, tuần M11 không lặp rau >2 lần (483aca9). Deploy dep-dc7ncoivcj2c73ft7ls0. npm test 594/594, test:db 192/192.

- **Trạng thái ui-cook (2026-12-02):** XONG — (1) M11 Thực đơn tuần ≥1024px lưới 2 cột, mỗi ngày 1 thẻ mâm cơm, khung 1180px; 430px giữ nguyên (a04d47d); (2) "💬 Hỏi Măm khi nấu" trong M2-S06/S07: chip gợi ý + ô hỏi + trả lời gọn, `POST /api/v1/dishes/:id/recipe/ask`, hậu kiểm dị ứng/chế độ ăn bằng code, offline trả lời từ công thức, chung hạn mức chat Măm (bf685a5, c66df58). Prod 4123d33, deploy dep-dc7nk715efls7394c6dg. npm test 607/607, test:db 192/192. Ảnh: work/ui-cook-shots/.

- **Trạng thái M11 mâm cơm (2026-11-30 15:10):** XONG — trưa/tối = mâm (Món mặn + Món canh + Món rau, thêm Tráng miệng/Món đơn bằng "+ Thêm món"), sáng = 1 món đơn; mỗi vị trí Đổi/🎲/📌/✕ tắt-Bật/− bớt; vai trò món theo quy tắc tên trong code (src/modules/m11_mam.js, `dish.meal_role` nếu có; không migration); API `POST /api/v1/meal-plans/weekly/days/:date/meals/:slot`; chi phí bữa/ngày/tuần chỉ cộng giá đã biết, món chưa có giá hiện "chưa có giá đi chợ"; đi chợ gộp mọi món trong mâm; plan cũ 1 món/bữa migrate mềm. Commit 6cce139 (prod). Ảnh: work/m11-mam-shots/.
