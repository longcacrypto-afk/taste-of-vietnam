# Roadmap & tiến độ triển khai — Taste of Vietnam

Cập nhật: 2026-12-05 13:30 (+07). Prod `main` = **`b64eb47`**, live từ 2026-12-04 10:38 (+07) (Render tự deploy khi push, ~11 phút; migration 021/023/025 tự chạy qua `DB_AUTO_MIGRATE`). Không còn nhánh chờ push: `wip/integ-0212` = `origin/main`. Tổng quan: `docs/plan/PROGRESS.md`; lịch sử deploy: `docs/plan/DEPLOY_HISTORY.md`. Quy tắc và cách chạy: `AGENTS.md`.

## 1. Đã xong và đang chạy trên prod
| Ngày | Hạng mục | Commit | Tài liệu |
|---|---|---|---|
| 2026-11-26..27 | Mở toàn bộ module ngoài core (W, M6–M8, M10–M20), live-module kit | 657c064 → 403c4b6 | docs/LIVE_MODULES.md |
| 2026-11-28 | Core filters, thời tiết thật (Open-Meteo), flags | a732ed5 | docs/CORE_FILTERS_WEATHER.md |
| 2026-11-28 | Catalogue demo 106 món + 40 đồ uống | 48f619b | docs/DEMO_CATALOG.md |
| 2026-11-28 | Măm AI (LLM qua CometAPI, gemini-2.5-flash-lite) | 3c314c0 | docs/MAM_AI.md |
| 2026-11-29 | Công thức 141/146 món, scaler, chế độ nấu nhiều hẹn giờ | 15d123f | docs/RECIPES_COOKING.md |
| 2026-11-29 | Măm small talk, trí nhớ theo user, lịch sử/bản đồ ăn uống, ẩn mã màn | 15d123f, 10735ee | docs/MAM_AI.md |
| 2026-11-29 | Chat kiểu ChatGPT + gửi ảnh (vision nguyên liệu) | ac89eb5 | docs/MAM_AI.md |
| 2026-11-29 | Nhiều cuộc trò chuyện (☰ Lịch sử, 6h tự mở mới, 30 tin/trang, 50 cuộc/90 ngày) | 6c80de8 | docs/MAM_AI.md |
| 2026-11-29 | Phần 1: lối vào đủ màn trên điện thoại (Tiện ích, vai) | 6fd9679 | docs/plan/APP_NAV_PLAN.md |
| 2026-11-29 | Phần 2: Quán gần đủ quán, Xem thêm, Toàn quốc, lọc dị ứng desktop | 584d080 | docs/plan/APP_NAV_PLAN.md |
| 2026-11-29 | Vòng quay app/web thống nhất; voice Măm (mic vi-VN + đọc trả lời) | 66baf57 | docs/MAM_AI.md |
| 2026-11-29 | Thực đơn tuần: chọn/ghim/xóa món từng bữa | 792642a | docs/LIVE_MODULES.md |
| 2026-11-30 | Phần 4: bố cục rộng desktop, crawl 99/99 màn ở 1400px + 430px | 876bd56 | docs/plan/CRAWL_101.md |
| 2026-11-30 | Phần 3: khung web-app desktop (thanh bên theo vai, /app/* + Back, lưới 18 tab chỉ ở /studio) | xem APP_NAV_PLAN | docs/plan/APP_NAV_PLAN.md |
| 2026-11-30 | Tủ lạnh M18-S01: 📸 Chụp tủ lạnh / ảnh nguyên liệu (≤4 ảnh → danh sách sửa được → lưu khi xác nhận) | 458bac0, deploy dep-dc6h40mc6qcc73c84rig | docs/MAM_AI.md |
| 2026-11-30 | Backlog-1: hết nháy chữ mẫu "Anh Long" lúc tải (khung trống bootPending) | f27aea5 | docs/plan/HANDOFF.md |
| 2026-11-30 | Backlog-1: ảnh tủ lạnh lọc thứ không phải nguyên liệu (prompt + `isNonFoodItem`), danh sách 2 cột ≥1024px | 5998c8d | docs/MAM_AI.md |
| 2026-11-30 | Backlog-1: "⏰ Sắp hết hạn – nấu ngay" trong M18-S01 (code, không LLM; cổng dị ứng/chế độ ăn/không đồ uống) + trứng ghép đúng loại | 2872d24, ff958e7, deploy dep-dc6hm04ipgvc73d0i8jg | docs/AI_FEATURES_RESEARCH.md §5.2 |
| 2026-11-30 | Backlog-2: món thiếu chi phí đi chợ — migration 016 điền `market_cost_base` DISH-101..112 từ seed.js (prod DISH-110 hết NULL); đường tủ lạnh cho món chưa có giá qua với nhãn "chưa có giá đi chợ" | 0cda42f | docs/RECIPES_COOKING.md |
| 2026-11-30 | Backlog-2: đơn vị "lon" (+ củ, trái, nhánh, lát phía server) — một danh sách `units` trong GET /fridge/inventory | b5305c9 | docs/MAM_AI.md |
| 2026-11-30 | Backlog-2: chip "🧊 Dùng đồ trong tủ" trong Măm chat (M3-S04) — tủ lạnh M18 → món catalogue, ưu tiên đồ sắp hết hạn, LLM chỉ giải thích | af7e408, deploy dep-dc6i39nf3r2c73a67thg | docs/MAM_AI.md |
| 2026-11-30 | M11 mâm cơm: trưa/tối = Món mặn + canh + rau (bật/tắt, thêm/bớt vị trí, tráng miệng), sáng = món đơn; chi phí không đoán giá; đi chợ gộp cả mâm; dữ liệu cũ migrate mềm | 6cce139 | docs/LIVE_MODULES.md |
| 2026-12-02 | Backlog-3: bảng giá chợ có nguồn `docs/data/market-prices.csv` (35 dòng có URL + câu trích) → 24/43 món demo chưa có giá nay có giá đi chợ ước tính (độ phủ ≥85%, kiểm min/max/người theo vai trò; Bún bò Nam Bộ 169.000đ/2 người); migration 017 | ba65f19, deploy dep-dc7ncoivcj2c73ft7ls0 | docs/RECIPES_COOKING.md |
| 2026-12-02 | Backlog-3: 10 món demo mới có công thức nguồn + giá — rau: Rau muống luộc, Cải thìa xào tỏi, Su su xào tỏi, Bắp cải luộc chấm trứng, Mướp xào tỏi, Gỏi ngó sen tôm thịt, Đậu que xào tỏi; canh: Canh bí đao nấu tôm, Canh mồng tơi nấu tôm, Canh rau ngót thịt băm; migration 018; tuần M11 không lặp món rau >2 lần | 483aca9, deploy dep-dc7ncoivcj2c73ft7ls0 | docs/DEMO_CATALOG.md |
| 2026-12-02 | ui-cook: M11 Thực đơn tuần ≥1024px lưới 2 cột (mỗi ngày 1 thẻ mâm cơm, khung 1180px; 430px giữ nguyên) + "💬 Hỏi Măm khi nấu" trong M2-S06/S07 (`POST /dishes/:id/recipe/ask`, hậu kiểm dị ứng/chế độ ăn bằng code, offline từ công thức, chung hạn mức chat) | a04d47d, bf685a5, 4123d33, deploy dep-dc7nk715efls7394c6dg | docs/RECIPES_COOKING.md |
| 2026-12-02 | QA prod + nợ kỹ thuật (qa-tech): giới hạn body server.js (1 MB JSON, 10 MB route ảnh, 413 tiếng Việt); crawl prod 1400/430 khách 64/65 (M5-S05 chỉ thiếu link giao hàng trên dữ liệu prod), local chủ quán/quản trị 17/17; Măm chat + đọc trả lời + chip tủ lạnh OK; xóa wip/p4-bootpending | 7fea685, 252e8f7 | docs/plan/QA_2026-12-02.md |
| 2026-12-02 | allergen-fix (AN TOÀN): DISH-105 Canh chua cá lóc thiếu nhãn cá → audit 168 món/đồ uống (`scripts/audit-allergens.mjs`), 11 món thêm nhãn (DISH-102/103/105/106/107/108/109/111, D074, D075, DR006); guard `effectiveAllergens` (nhãn khai báo ∪ suy từ nguyên liệu + tên món) ở mọi đường gợi ý + repository; migration 019 (chỉ thêm); Hỏi Măm khi nấu báo dị ứng của chính món. Prod kiểm: dị ứng cá không còn DISH-105 ở Hôm nay/vòng quay/M11/chat/tủ lạnh/Sắp hết hạn/Explore | f23426e, deploy dep-dc7nuh95efls7395i8a0 | docs/plan/ALLERGEN_AUDIT.md |
| 2026-12-02 | (lên prod 2026-12-04, `b64eb47`) Hồ sơ M1-S09/S10 đủ phần: ảnh đại diện, khẩu vị sửa được, số người ăn, thống kê từ lịch sử thật, đồng ý AI có hiệu lực (Tắt → Măm không nhớ), xác nhận XÓA; sửa 'milk'→dairy, lọc Eat Clean/Low Carb; `GET /me/stats`, `/me/avatar` | aadc4ff, 5ecbd75 | docs/plan/PROFILE_AUDIT.md |
| 2026-12-02 | (lên prod 2026-12-04, `b64eb47`) Khu Quản trị: API + UI trong màn có sẵn (M9-S01 số liệu thật, M9-S02 món ẩn/hiện + nhãn dị ứng có khóa nhãn suy ra, M9-S04 quán + claim có audit, M9-S08 người dùng đổi vai/khóa, M9-S09 dọn demo 2 bước); mọi thao tác có xác nhận + lý do + audit log; `scripts/grant-role.mjs`; migration 021; khách ở màn quản trị chỉ thấy thẻ đăng nhập | 2427b96, 22ce938, f3fe97b, 2b731a0, cca389c | src/api/adminConsole.js |
| 2026-12-02 | (lên prod 2026-12-04, `b64eb47`) Cổng Quán (đối tác): nhận quán có bằng chứng → quản trị duyệt → vai chủ quán; chỉ thao tác quán của mình (cả quảng cáo M7); món mới bắt buộc nhãn dị ứng; giờ mở cửa từng ngày có hiệu lực; link Grab/Shopee; KM có hạn; ảnh quán chờ duyệt; thống kê thật; đặt bàn xác nhận/từ chối (trả bàn) + trả lời đánh giá NGAY TRONG M6-S02 (không thêm màn); ô tìm trong khung | b3ecc64, 55dd850, ac0a2ef | docs/plan/PARTNER_AUDIT.md |

## Đợt rà soát 12/02 chiều + 03–04/12 (3 agent song song, trên `wip/integ-0212`; đã lên prod 2026-12-04 10:38 +07, `b64eb47`)
| Nhóm | Màn | Kết quả | Nhánh / commit | Tài liệu |
|---|---|---|---|---|
| plan | M8, M11–M16 (18 màn) | 15 lỗi tìm/sửa: M13 khách thấy quán xác nhận/từ chối + lý do (khớp Cổng Quán), M8 báo đặt bàn trong ứng dụng (ngoài giới hạn 2/ngày), M15 giờ mở chỉ từ giờ đã xác minh + lọc dị ứng món của trạm, M16 lọc dị ứng câu gọi món/thực đơn mẫu, màn `fresh` tải lại khi vào; không migration | wip/sw-plan → 075ad85 | docs/plan/SWEEP_PLAN.md |
| ops | M6, M7, M9, M10, M17–M20 (40 màn) + crawl toàn app 99 màn × 4 vai (khách, người dùng 0900000009, chủ quán, quản trị) × 430/1400 + /studio | 792/792 lượt mở đạt sau sửa. Sửa: ô tìm Cổng Quán bỏ dấu + chỉ lọc dòng dữ liệu, không ẩn form, báo không tìm thấy; cổng chặn M6-S04 và M7 (401/403 → thẻ Đăng nhập/Nhận quán); M6-S07 ô ngày khuyến mãi; chữ tiếng Việt + bỏ mã module/số bịa; pill demo M17-S01/M18-S01 ở đầu; tiêu đề M18-S02 đọc được; ảnh tủ lạnh: chai/lon rỗng bỏ hoặc gắn `maybe_empty` (bỏ chọn sẵn, không thêm lần gọi AI); M20 đăng công thức không bịa calo/like (migration 025, idempotent). Còn: thử LLM live ảnh chai rỗng (thiếu key); thẻ lỗi chung lộ mã module ở product_runtime.js → nhóm core | wip/sw-ops → 8cbb9d2 | docs/plan/SWEEP_OPS.md, docs/plan/CRAWL_101.md |
| core | W, M1–M5 (41 màn) | Rà 3 vai (khách, người dùng dị ứng 0900000009, chủ quán/quản trị) × 430/1400; ảnh cuối vai khách 82/82, 0 lỗi console. Sửa: **dị ứng lọc cứng thực đơn quán** (`/places`, `/places/:id` ẩn món dính dị ứng + `allergy_hidden_count`; `/orders/redirect` từ chối 409) và **món mở trực tiếp** (`/dishes/:id` `allergy_conflict`/`allergy_unknown` + băng đỏ M2-S04..S07, M3-S02, W-S03); M3-S02 pill theo dị ứng đã khai báo; ngữ cảnh tên quán/giờ/SĐT ở M3-S06, M4-S03..S06; M5 ảnh+tên quán thật, Apple Maps thật (đối tác `apple_maps`); W-S02 đếm theo total + Xem thêm; W-S03 định lượng/chi phí/bước nấu; /app gzip 3,9→2,2 MB; migration 023 (DISH-105 bỏ ảnh giao diện app khác). Test sau merge: npm test 685/685, test:db 213/213 | `wip/sw-core` 9e1f77d → merge 48dd1e1 | docs/plan/SWEEP_CORE.md |
| cleanup (03/12) | Dọn mục "còn lại"/"chuyển nhóm khác" của 3 nhóm, không cần anh quyết | Thẻ lỗi chung không lộ mã module (tên module tiếng Việt `TOV_MODULE_NAMES`; consumer_mode lọc thêm mã module trần, ghi `caught` cho crawl); `/studio` đếm màn/module động (99/20); Apple Maps 🧭 thay ký tự U+F8FF; pill "Dữ liệu demo" trong bong bóng Măm chat; 11 chữ còn mã module ở màn chủ quán/quản trị sửa tại nguồn; crawl 792/792 (4 vai × 430/1400). Không migration. Tách ảnh base64: XONG ở split-img 04/12 | `wip/cleanup` → merge vào `wip/integ-0212` | docs/plan/CLEANUP_0312.md |
| split-img (04/12) | `/app` (mọi màn) | 34 ảnh base64 nhúng (2,53 MB) → file `/assets/img/uid_NNN.<sha256-12>.jpg` (commit, tên theo nội dung, `Cache-Control: immutable` 1 năm), `loading="lazy"`, SW `hnag-v14-split-img` + cache ảnh Cache First `hnag-img-v1` (warm-up khi rảnh → offline vẫn đủ 34 ảnh). `/app` gzip 2,10 MB → 375 KB; 4G chậm DOMContentLoaded 13,5 s → 4,5 s (430 & 1400). Test `tests/split-images.test.js`; crawl đếm ảnh vỡ. Việc tiếp: gzip `/assets/*.js` (tailwind 407 KB chặn FCP) | `wip/split-img` → merge vào `wip/integ-0212` | docs/plan/PERF_IMAGES.md |

**Quyết định chờ anh (nhóm core, 12/02):**
- Ảnh món dùng chung: 7 món core đang dùng ảnh của món khác (Mì Quảng/Bò hầm dùng ảnh phở, Bánh xèo/Bún riêu dùng ảnh bún bò, Chả giò dùng ảnh cơm tấm…). Đề xuất: NULL → ô "Chưa có ảnh" như DISH-105, rồi tìm ảnh thật có giấy phép.
- `places.is_demo`: 8 quán seed là quán demo (tên/SĐT/link đối tác bịa) nhưng API không có cờ → M4/M5 chưa hiện pill "Dữ liệu demo". Đề xuất: thêm cột `places.is_demo` (migration mới) + pill ở M4-S01..S06, M5.
- Combo 4 người gắn giá món đơn: "Combo Phở & Bò hầm gia đình 4 người 240.000đ" gắn DISH-108 → Trang chủ hiện Bò hầm 240.000đ/người. Cần tách combo khỏi giá món.

- 2026-12-03 tối (profile2, nhánh `wip/profile2` → merge vào `wip/integ-0212`; lên prod 04/12 `b64eb47`): Hồ sơ đợt 2 theo research `docs/plan/PROFILE_RESEARCH.md` — Hộ ăn (dị ứng người ăn chung lọc cứng mọi đường), nguyên liệu không thích (xếp sau/ẩn), Bếp của tôi (thời gian/trình độ/dụng cụ cho đường tự nấu), địa chỉ đã lưu, mức hoàn thiện, đồng ý từng mục đích + lịch sử (GPS hỏi trước), liên kết tài khoản, đăng xuất mọi thiết bị khác. Không migration. Chi tiết + câu hỏi: PROFILE_AUDIT "Đợt 2 (03/12)".
- 2026-12-03 tối (profile3, `wip/profile3` → `wip/integ-0212`; lên prod 04/12 `b64eb47`): Hồ sơ đợt 3 (P2) — mục tiêu kcal/ngày tùy chọn (tiến độ chỉ từ món đã ăn có kcal, ưu tiên mềm ±5), chuỗi ngày + món mới thử, thiết bị đang đăng nhập + đăng xuất từng phiên, xóa tài khoản hẹn 14 ngày (hủy khi đăng nhập lại, job xóa khi hết hạn). Ngôn ngữ/đơn vị bỏ qua (không có bản dịch). Không migration. PROFILE_AUDIT "Đợt 3".
- 2026-12-03 (lượt tự động): kiểm lại nhánh `wip/integ-0212` (npm test 685/685, test:db 213/213); push vẫn 403 (token không có quyền ghi repo), Render key là workspace khác (404) → chưa lên prod. Sửa ô "Chưa có ảnh" đè chữ lên tên món ở Khám phá desktop. Đã kiểm: tab dưới M4, cổng khách ở M9, tủ lạnh độ phủ thấp — đã ổn sau đợt rà soát. Prod Măm đang chạy LLM thật (gemini-2.5-flash-lite).
- 2026-12-04 10:38 (+07): có PAT mới → push `main` = `b64eb47` (70 commit: rà soát 02/12, Hồ sơ đợt 2 + P2, cleanup, tách ảnh); Render tự deploy (~11 phút), `/health` healthy, migration 021/023/025 tự chạy. `/app` gzip ~384 KB. Test: npm test 721/721, test:db 214/215 (1 flaky đã biết), crawl 792/792.

## 2. Việc tiếp theo (lịch Hark đã TẠM DỪNG 2026-11-30 11:50 — bàn giao cho agent khác, xem docs/plan/HANDOFF.md)
| Giờ | Việc | Chi tiết |
|---|---|---|
| — | Gzip/nén `/assets/*.js` — `tailwindcss.min.js` 407 KB không gzip chặn FCP | docs/plan/PERF_IMAGES.md "Việc tiếp" |
| — | Các quyết định chờ anh (mục "Quyết định chờ anh" + mục 5) | docs/plan/PROGRESS.md mục 4 |

Agent khác muốn nhận một phần trên: ghi vào mục "Đang làm" và push trước, để lịch tự động bỏ qua.

## 3. Đang làm
(ghi: tên agent/người — phần — branch — thời điểm bắt đầu)
- Viktor (agent) — UI mới cho web app: giao diện "Tối · AI Chef" (charcoal/amber/emerald theo Flutter) là lựa chọn của người dùng trong Hồ sơ → Giao diện (mặc định vẫn là bản sáng gốc; lưu `tov_theme` trên máy + trường `ui_theme` của hồ sơ); dùng chung cho mọi giao diện: desktop 12 cột, bộ icon SVG riêng thay emoji trong nút/nhãn/tiêu đề — branch `feat/ui-moi`, PR #28 — bắt đầu 2026-12-12, chờ chủ dự án duyệt.

## 4. Backlog (chưa lên lịch)
- Tính năng AI (docs/AI_FEATURES_RESEARCH.md): ~~dùng đồ sắp hết hạn~~ (xong 30/11, cả chip M3-S04 + câu giải thích AI); ~~hỏi khi nấu/thay thế nguyên liệu~~ (xong 02/12, ui-cook); ảnh món → tên + khoảng calo; hóa đơn chợ → tủ lạnh; thực đơn tuần theo ngân sách; chụp menu → dịch; quét mã vạch; ảnh nhãn → cảnh báo dị ứng.
- M11 mâm: ~~chỉ 1 món rau~~ (xong 02/12: 8 món rau + 8 canh có giá; sau allergen-fix: dị ứng cá còn 2 rau/1 canh, cá+hải sản 2 rau/1 canh, chỉ hải sản 6 rau/5 canh — cần món rau/canh không nước mắm, xem quyết định 13); ảnh món trong bảng chọn món M11 (món demo mới dùng ảnh mặc định phở); emoji riêng cho ô vòng quay desktop.
- Pill "Dữ liệu demo" trên thẻ Explore desktop; nút lọc "Toàn quốc" trên desktop; tab dưới sáng nhầm "Saved" ở M4.
- Thử micro thật trên điện thoại (mới thử giả lập).
- Đăng nhập Phone/Zalo/Apple (cần thông tin ngoài). Flutter đóng băng.
- ~~Giới hạn kích thước body toàn server (`server.js`)~~ (xong 02/12, qa-tech).
- QA 02/12 (docs/plan/QA_2026-12-02.md): ảnh tủ lạnh — chai/lon nước ngọt đã uống hết vẫn thành "Nước ngọt · 1 chai" (model không ghi "rỗng"; cần prompt hoặc cờ `empty`); gợi ý tủ lạnh cho món độ phủ thấp (3/14 nguyên liệu) vào top 3; cổng khách ở màn quản lý/quản trị vẫn hiện thanh portal bên trong (badge 7+/AI, nút "Hàng đợi Duyệt AI"); prod chưa có cách đăng nhập vai chủ quán/quản trị để QA; quán prod chưa có link GrabFood/ShopeeFood nên M5-S05 không mở được bằng thao tác.

## 5. Quyết định còn chờ chủ dự án
11. ~~Món chưa có giá đi chợ~~ — ĐÃ LÀM (backlog-3, 12/2026): bảng giá chợ có nguồn `docs/data/market-prices.csv` (34 dòng giá mới có URL + câu trích) → 24/43 món có giá (độ phủ ≥85%, kiểm min/max/người theo vai trò; vd Bún bò Nam Bộ 169.000đ/2 người, bản cũ 6.000đ bị loại). Còn 19 món demo chưa đủ giá (vd Phở gà 77%, Bánh chưng 40%, Cơm gà xối mỡ 19%) — vẫn chỉ qua đường tủ lạnh/M11 với nhãn. Chờ anh: có muốn tìm thêm giá (lá dứa, măng, cùi bưởi, củ năng… chưa có nguồn) không?
16. Rà soát nhóm plan (docs/plan/SWEEP_PLAN.md): (a) quán mới được duyệt tự mở nhận đặt bàn hay thêm công tắc trong M6-S03?; (b) M16 dịch giữ từ điển hay dùng LLM?; (c) M14-S02 "3 Miền" cần nguồn biến tấu miền thứ 3.
13. allergen-fix (docs/plan/ALLERGEN_AUDIT.md "Cần chủ dự án quyết"): (a) biến thể "nêm muối" có nguồn cho món rau/canh chỉ vướng nước mắm (D107 Rau muống luộc, D109 Su su xào, D111 Mướp xào, D110 Bắp cải luộc, D116 Canh rau ngót, D061 Canh khổ qua) — chưa đổi công thức; (b) thêm `dairy` cho D036/D054/D055 (ngâm gan "sữa tươi hoặc nước muối")?; (c) seed DISH-101 Phở bò / 104 Bánh mì ("nước sốt") / 108 Bò hầm không ghi nước mắm/nước tương dù thực tế hay có — cần nguồn; (d) thêm mã `sesame` (7 món có mè)?
14c. Hồ sơ đợt 3 (PROFILE_AUDIT "Đợt 3"): hạn chờ xóa 14 ngày?; đăng nhập lại có tự hủy xóa?; cảnh báo khi vượt kcal?
14b. Hồ sơ đợt 2 (PROFILE_AUDIT "Đợt 2"): nút tạm "ăn một mình"?; người đã lưu GPS trước đợt 2 chưa có bản ghi đồng ý; "Chưa chọn" AI nên = tắt theo Luật 91.
14. Hồ sơ (PROFILE_AUDIT §4): (a) mặc định đồng ý AI — hiện "Chưa chọn" = Măm vẫn nhớ; theo NĐ 13 nên mặc định TẮT?; (b) thêm dữ liệu dinh dưỡng để Giàu đạm/Low Carb ưu tiên thật?; (c) ảnh đại diện lưu base64 trong Postgres (≤200 KB/người) — chuyển S3/R2 khi đông người?
15. Cổng Quán: SMS/Zalo báo khách khi quán xác nhận/từ chối đặt bàn (đang sandbox, cần nhà cung cấp + chi phí); tài khoản chủ quán/quản trị thật trên prod để QA — chạy `scripts/grant-role.mjs` với SĐT/email anh chọn.
12. Chip "🧊 Dùng đồ trong tủ": khi không có token báo cần đăng nhập/chế độ khách; khách (guest token) dùng tủ lạnh demo của mình — đúng ý?
1. Ngân sách mặc định 70.000đ/người khi khách không nói (prod đang dùng).
2. Khách vãng lai: trí nhớ Măm có mang sang cuộc trò chuyện mới không (hiện có).
3. Công tắc "Đồng ý cá nhân hóa bằng AI" cho bộ nhớ (Luật 91/2025/QH15).
4. Cooldown ăn lại 72 giờ (đang làm) hay 3 ngày (spec).
5. Tên "Măm AI" hay "Mâm AI"; ô "Hỏi Măm" trên hero trang chủ?
6. `STUDIO_PASSWORD` trên Render; `PAYMENTS_SANDBOX` trên prod.
7. Xóa lịch sử ăn uống = cut-off (dòng thô còn đến khi xóa tài khoản)?
8. Nguồn công thức content-farm (menulab.vn, eatclean.live, cook.ai.vn); thời lượng bước nấu do LLM ước.
9. ~~DISH-105 (cá lóc) chưa có tag dị ứng cá~~ (ĐÃ SỬA 02/12, allergen-fix); chip "Ẩn Hải sản" đang ẩn cả cá nước ngọt.
10. CMP-702, CMP-705 trượt tiêu chí giá nhưng vẫn chạy.

## 6. Ghi chú vận hành
- Render free plan: auto-deploy khi push đã chạy lần 2026-12-04 (~11 phút) nhưng trước đó không chắc chạy — sau push luôn kiểm deploy mới nhất + `/health`; khi cần trigger tay dùng Render API (`POST /v1/services/<id>/deploys`, bắt buộc kèm `{"commitId": "<sha main>"}`). Deploy mất 5–12 phút. Mỗi lần lên prod ghi vào `docs/plan/DEPLOY_HISTORY.md`.
- Migration chạy khi startup (`DB_AUTO_MIGRATE=true`); seed catalogue chỉ khi DB rỗng, có thể chạy `node src/db/seedCatalog.js` với DATABASE_URL prod.
- `POST /api/v1/chat` nhận trường `query` (không phải `message`), tùy chọn `conversation_id` / `new_conversation`.
- Dọn demo khi có dữ liệu thật: `DELETE FROM place_dishes WHERE is_demo; DELETE FROM dishes WHERE is_demo; DELETE FROM module_records WHERE is_demo;` + `SEED_DEMO_CATALOG=false`, `SEED_DEMO_MODULES=false`.
