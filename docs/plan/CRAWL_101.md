# Crawl toàn bộ màn — Phần 4 (2026-11-30)

Kết quả: **1400px 99/99 đạt · 430px 99/99 đạt** (M1-S02 tính đạt: màn nhập OTP đã gộp vào M1-S01 từ trước vì đăng nhập SMS chưa mở; `goScreen("M1-S02")` mở M1-S01).

Số màn: kế hoạch ghi "101", nhưng `ui-design/src/screens_*.js` (= `ALL_SCREENS`) có **99 ID**: M1 10, M2 8, M3 7, M4 6, M5 5, M6 9, M7 8, M8 4, M9 9, M10 6, M11 3, M12 3, M13–M20 mỗi module 2, W 5. Bảng dưới đủ cả 99.

## Cách chạy
- Local: `PORT=4400 DATABASE_URL=…/tov_p3 ADMIN_PHONES=0900000001 MERCHANT_PHONES=0900000002 node server.js` (DB có 158 món, 8 quán; user 0900000002 đặt `role=merchant` trong DB, 0900000001 thành super_admin khi đăng nhập).
- `node scripts/crawl-screens.cjs http://localhost:4400 <1400|430> <guest|merchant|admin>` (Playwright). Mỗi vai mở các màn của vai đó: Khách M1–M5, M8, M11–M16, M18–M20, W; Chủ quán M6, M7; Quản trị (super_admin) M9, M10, M17.
- Mỗi màn: chờ hết "Đang tải…", kiểm `pageerror` + `console.error` (bỏ qua lỗi tải tài nguyên ngoài bị proxy chặn trong sandbox: ô bản đồ OSM, font Google), HTTP ≥400 tới server, mã màn dạng `M3-S04`/`W-S01` trong chữ hiển thị (nội dung + thanh bên), màn đang hiện đúng ID, tràn ngang, chụp ảnh `work/app-nav-shots/p4/crawl/<width>/<ID>.png`.
- "Tới được từ menu": BFS chỉ qua phần tử **đang hiển thị** có onclick (goScreen / WEB_SHELL.go / P2.dish / P2.allPlaces / P2.place / P2.live.*), xuất phát từ Trang chủ + thanh bên (≥1024px) hoặc Trang chủ + thanh tab dưới (<1024px), sau khi đăng nhập đúng vai.
- 5 màn chỉ mở sau thao tác, mở bằng bấm thật: M3-S07 (M3-S06 → "Đã ăn" `P2.feedback`), M5-S05 (M5-S02 → GrabFood `P2.order`, tạo bản ghi chuyển hướng), M8-S02 (M8-S01 → bấm một thông báo `P2.live.M8.open`), W-S04 (W-S01 → món → quán `P2.live.W.place`, cũng là một đường bấm từ menu), M20-S02 (M20-S01 → "Tip" `P2.live.M20.openTip`).

## Tóm tắt theo vai
| Độ rộng | Vai (server) | Màn tới được từ menu (BFS) | Màn của vai đạt |
|---|---|---|---|
| 1400px | Khách (guest) | 60/99 | 65/65 |
| 1400px | Chủ quán (merchant) | 77/99 | 17/17 |
| 1400px | Quản trị (super_admin) | 77/99 | 17/17 |
| 430px | Khách (guest) | 60/99 | 65/65 |
| 430px | Chủ quán (merchant) | 77/99 | 17/17 |
| 430px | Quản trị (super_admin) | 77/99 | 17/17 |

BFS của Khách tới 60 màn = toàn bộ màn khách trừ M1-S02 (gộp) và 4 màn chỉ mở bằng thao tác (W-S04 tới được bằng bấm quán trong W-S03). Chủ quán / Quản trị tới 77 = màn khách + màn của vai.

## Bảng màn × kết quả
"✔ menu" = tới được bằng bấm từ menu theo vai, mở không lỗi, không mã màn; "✔ thao tác" = mở bằng thao tác thật. Bố cục = bố cục rộng ≥1024px (grid / split / chat / profile / default).

| Màn | Vai | 1400px | Bố cục 1400 | Khung (px) | 430px |
|---|---|---|---|---|---|
| M1-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M1-S02 | Khách | gộp vào M1-S01 ✔ | default | 960 | gộp vào M1-S01 ✔ |
| M1-S03 | Khách | ✔ menu | default | 960 | ✔ menu |
| M1-S04 | Khách | ✔ menu | default | 960 | ✔ menu |
| M1-S05 | Khách | ✔ menu | default | 960 | ✔ menu |
| M1-S06 | Khách | ✔ menu | default | 960 | ✔ menu |
| M1-S07 | Khách | ✔ menu | default | 960 | ✔ menu |
| M1-S08 | Khách | ✔ menu | default | 960 | ✔ menu |
| M1-S09 | Khách | ✔ menu | profile | 1152 | ✔ menu |
| M1-S10 | Khách | ✔ menu | default | 960 | ✔ menu |
| M2-S01 | Khách | ✔ menu | grid | 1152 | ✔ menu |
| M2-S02 | Khách | ✔ menu | grid | 1152 | ✔ menu |
| M2-S03 | Khách | ✔ menu | grid | 1152 | ✔ menu |
| M2-S04 | Khách | ✔ menu | default | 960 | ✔ menu |
| M2-S05 | Khách | ✔ menu | default | 960 | ✔ menu |
| M2-S06 | Khách | ✔ menu | default | 960 | ✔ menu |
| M2-S07 | Khách | ✔ menu | default | 960 | ✔ menu |
| M2-S08 | Khách | ✔ menu | grid | 1152 | ✔ menu |
| M3-S01 | Khách | ✔ menu | grid | 1152 | ✔ menu |
| M3-S02 | Khách | ✔ menu | default | 960 | ✔ menu |
| M3-S03 | Khách | ✔ menu | default | 960 | ✔ menu |
| M3-S04 | Khách | ✔ menu | chat | 1120 | ✔ menu |
| M3-S05 | Khách | ✔ menu | default | 960 | ✔ menu |
| M3-S06 | Khách | ✔ menu | default | 960 | ✔ menu |
| M3-S07 | Khách | ✔ thao tác | default | 960 | ✔ thao tác |
| M4-S01 | Khách | ✔ menu | split | 1152 | ✔ menu |
| M4-S02 | Khách | ✔ menu | split | 1152 | ✔ menu |
| M4-S03 | Khách | ✔ menu | default | 960 | ✔ menu |
| M4-S04 | Khách | ✔ menu | default | 960 | ✔ menu |
| M4-S05 | Khách | ✔ menu | default | 960 | ✔ menu |
| M4-S06 | Khách | ✔ menu | default | 960 | ✔ menu |
| M5-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M5-S02 | Khách | ✔ menu | default | 960 | ✔ menu |
| M5-S03 | Khách | ✔ menu | default | 960 | ✔ menu |
| M5-S04 | Khách | ✔ menu | default | 960 | ✔ menu |
| M5-S05 | Khách | ✔ thao tác | default | 960 | ✔ thao tác |
| M6-S01 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M6-S02 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M6-S03 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M6-S04 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M6-S05 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M6-S06 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M6-S07 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M6-S08 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M6-S09 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M7-S01 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M7-S02 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M7-S03 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M7-S04 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M7-S05 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M7-S06 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M7-S07 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M7-S08 | Chủ quán | ✔ menu | default | 1152 | ✔ menu |
| M8-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M8-S02 | Khách | ✔ thao tác | default | 960 | ✔ thao tác |
| M8-S03 | Khách | ✔ menu | default | 960 | ✔ menu |
| M8-S04 | Khách | ✔ menu | default | 960 | ✔ menu |
| M9-S01 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M9-S02 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M9-S03 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M9-S04 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M9-S05 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M9-S06 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M9-S07 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M9-S08 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M9-S09 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M10-S01 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M10-S02 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M10-S03 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M10-S04 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M10-S05 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M10-S06 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M11-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M11-S02 | Khách | ✔ menu | default | 960 | ✔ menu |
| M11-S03 | Khách | ✔ menu | default | 960 | ✔ menu |
| M12-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M12-S02 | Khách | ✔ menu | default | 960 | ✔ menu |
| M12-S03 | Khách | ✔ menu | default | 960 | ✔ menu |
| M13-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M13-S02 | Khách | ✔ menu | default | 960 | ✔ menu |
| M14-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M14-S02 | Khách | ✔ menu | default | 960 | ✔ menu |
| M15-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M15-S02 | Khách | ✔ menu | default | 960 | ✔ menu |
| M16-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M16-S02 | Khách | ✔ menu | default | 960 | ✔ menu |
| M17-S01 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M17-S02 | Quản trị | ✔ menu | default | 1152 | ✔ menu |
| M18-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M18-S02 | Khách | ✔ menu | default | 960 | ✔ menu |
| M19-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M19-S02 | Khách | ✔ menu | default | 960 | ✔ menu |
| M20-S01 | Khách | ✔ menu | default | 960 | ✔ menu |
| M20-S02 | Khách | ✔ thao tác | default | 960 | ✔ thao tác |
| W-S01 | Khách | ✔ menu | default | 1152 | ✔ menu |
| W-S02 | Khách | ✔ menu | default | 1152 | ✔ menu |
| W-S03 | Khách | ✔ menu | default | 1152 | ✔ menu |
| W-S04 | Khách | ✔ menu | default | 1152 | ✔ menu |
| W-S05 | Khách | ✔ menu | default | 1152 | ✔ menu |

## Lỗi / ghi chú
- Không màn nào có lỗi trang, lỗi console của ứng dụng, HTTP lỗi tới server, mã màn hiển thị hay kẹt "Đang tải…" ở lần crawl cuối.
- Sửa trong lúc crawl (Phần 4): (1) W-S01 thanh trên (Tìm Món & Quán, Công thức, Bộ sưu tập 3 Miền) bị ẩn ở mọi độ rộng vì CSS dự phòng `.hidden{display:none!important}` thắng `md:flex` → W-S05 không có đường vào; giờ hiện trên route sản phẩm (điện thoại: một hàng vuốt dưới logo). (2) Điện thoại: các màn thiết kế desktop của Chủ quán / Quản trị (M6, M7, M9, M10, M17) ẩn cả thanh bên → M6-S03…, M9-S02…, M10-S02… không tới được trên điện thoại; giờ giữ nav của chính màn đó thành hàng nút vuốt trên cùng.
- Trong sandbox ô bản đồ OpenStreetMap bị proxy chặn nên bản đồ về khung minh họa (fallback có sẵn); trên prod Leaflet tải ô thật.
- Ảnh: `work/app-nav-shots/p4/crawl/1400/*.png`, `work/app-nav-shots/p4/crawl/430/*.png` (ngoài repo, thư mục work của dự án).
