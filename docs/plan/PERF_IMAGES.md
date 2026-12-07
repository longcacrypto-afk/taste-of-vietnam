# Tách ảnh base64 khỏi /app (split-img, 04/12/2026)

Nguồn việc: CLEANUP_0312 "Còn lại" dòng 1 (SWEEP_CORE W-S01): `/app` nặng 3,9 MB vì 34 ảnh base64 nhúng.
Nhánh `wip/split-img` (từ `wip/integ-0212` 59eaf8d). Không migration, không đụng `mobile-flutter/`, không push/deploy.

## Ảnh base64 trước khi tách — số lượng và nguồn
- **34 ảnh**, tất cả từ `ui-design/assets/thumbs_hq/uid_NNN.jpg` (bộ ảnh món ChatGPT HQ 360×360 JPEG, 14,8–99,4 KB/ảnh, tổng 1,90 MB). `ui-design/build.js` đọc thư mục này và nhúng thành `data:image/jpeg;base64,…` vào `window.CHATGPT_IMAGES` → **2,53 MB** chữ base64 trong `index.html` 4,00 MB (63 %).
- Ảnh base64 khác trong mã nguồn là dữ liệu lúc chạy, không nằm trong gói: ảnh người dùng gửi Măm (`mam_chat.js`, data URL lưu trên máy), ô "Chưa có ảnh" SVG (`product_runtime.js` `NO_PHOTO`, ~0,4 KB). Giữ nguyên.

## Đã làm
| Phần | Thay đổi |
|---|---|
| `ui-design/build.js` | Mỗi ảnh `thumbs_hq/uid_NNN.jpg` → `ui-design/assets/img/uid_NNN.<sha256 12 ký tự>.jpg` (giữ JPEG gốc, không nén lại). `CHATGPT_IMAGES` giữ nguyên khóa, giá trị là URL tuyệt đối `/assets/img/…` (chạy ở `/`, `/app`, `/app/mon/<id>`, `/studio`, trang W-*). Ảnh < 4 KB vẫn nhúng (hiện không có ảnh nào nhỏ như vậy). Tên chỉ phụ thuộc nội dung → build lại không đổi gì; file băm cũ không còn dùng bị xóa. Thư mục **được commit** (Render chỉ chạy `npm install`, không build). |
| `server.js` (`/assets/*`) | `/assets/img/<tên>.<hash12>.(jpg|png|webp)` → `Cache-Control: public, max-age=31536000, immutable`; asset khác giữ `max-age=86400`. Thêm `Content-Length` và trả HEAD không thân. |
| Lazy | `hydrateImages` (app_shell), vòng gán ảnh trong `product_runtime.js`, ảnh 034 và thumbnail Măm chat: đặt `loading="lazy"` + `decoding="async"` trước `src`. Ảnh trong màn đầu vẫn tải ngay (trình duyệt tự xử lý ảnh trong khung nhìn). |
| `ui-design/sw.js` | `hnag-v13-existing-ui` → **`hnag-v14-split-img`** (người dùng cũ nhận bản mới; activate xóa cache cũ). Vỏ app vẫn precache như trước (`/`, `/app`, manifest, tailwind, ảnh mascot). Ảnh băm → **Cache First** trong cache riêng **`hnag-img-v1`** (không bị xóa khi tăng phiên bản vỏ, tối đa 120 mục). Offline + ảnh chưa từng tải → ô SVG 🍲 trung tính thay vì icon ảnh vỡ. Trang gửi danh sách URL ảnh cho SW (`tov-warm-images`) khi rảnh ~8 s sau `load`, chỉ khi không bật Tiết kiệm dữ liệu và mạng không phải 2g/3g → offline vẫn có đủ 34 ảnh như khi còn nhúng. |
| Test | `tests/split-images.test.js` (5 test): không còn base64 > 4 KB và trang < 1,6 MB; 34 khóa → `/assets/img/uid_NNN.<hash>.jpg` đúng hash nội dung, thư mục không thừa file; mọi URL ảnh trong trang → 200 `image/jpeg` + `public, max-age=31536000, immutable` (GET và HEAD), asset thường vẫn 1 ngày, `/`, `/app`, `/app/mon/DISH-D001` vẫn `no-store` và trỏ `/assets/img/`; build 2 lần trong bản sao → cùng tên/bytes, cùng trang, trùng `index.html` đã commit, file băm cũ bị xóa; SW (phiên bản, cache ảnh giữ khi activate, bỏ qua API/Studio trước, warm-up); lazy. `tests/ui-pages.test.js`: tên cache v13 → v14. Không test nào khác kiểm base64/kích thước gói. |
| Crawl | `scripts/crawl-screens.cjs`: mỗi màn chuyển ảnh lazy sang eager, chờ tải, đếm ảnh `/assets/img` tải được (`img=ok/tổng`) và ảnh vỡ (`brokenImg`, tính vào FAIL). |

## Số đo trước / sau
Playwright Chromium headless, cache trống, chặn service worker, server local `NODE_ENV=production`, gzip bật, trung vị 3 lần. "4G chậm" = cấu hình Lighthouse: RTT 150 ms, 1,6 Mbps xuống, 750 Kbps lên. Script: `work/split-img/perf.cjs` (thư mục project, ngoài repo).

| Chỉ số | Trước (59eaf8d) | Sau |
|---|---|---|
| `index.html` thô | 4 002 949 B (3,82 MB) | 1 475 830 B (1,41 MB) **−63 %** |
| `/app` gzip trên dây | 2 204 270 B (2,10 MB) | 384 042 B (375 KB) **−83 %** |
| Ảnh base64 trong trang | 34 (2,53 MB) | 0 |
| Tổng tải lần đầu (trang + tailwind + ảnh màn đầu) | 2 578 KB | 997 KB (trang 376 + ảnh 196 KB/4 ảnh + tailwind) |
| 430px, không giới hạn: FCP / DOMContentLoaded / load | 364 / 602 / 610 ms | 284 / 488 / 494 ms |
| 1400px, không giới hạn: FCP / DCL / load | 344 / 523 / 529 ms | 320 / 515 / 535 ms |
| **430px, 4G chậm: FCP / DCL / load** | 4 636 / 13 465 / 13 471 ms | 4 376 / **4 527** / 4 531 ms |
| **1400px, 4G chậm: FCP / DCL / load** | 4 664 / 13 473 / 13 480 ms | 4 376 / **4 514** / 4 517 ms |
| Ảnh trong màn đầu bị vỡ | 0 | 0 (430: 5 ảnh, 1400: 6 ảnh) |
| Lần mở sau | tải lại 2,1 MB (trang `no-store`) | tải lại 375 KB; ảnh từ cache 1 năm / SW |

App dùng được (DOMContentLoaded, JS chạy) trên 4G chậm: **13,5 s → 4,5 s** (nhanh ~3×). FCP gần như không đổi vì nó do `tailwindcss.min.js` 407 KB (không gzip) chặn trước — xem "Việc tiếp".

## Offline (work/split-img/offline.cjs, 430px)
Lần 1 online → SW cài, warm-up đưa **34/34** ảnh vào `hnag-img-v1`; caches = `hnag-v14-split-img`, `hnag-img-v1`. Tắt mạng, mở lại `/app`: vỏ app hiện như trước (thẻ "Chưa tải được. Kiểm tra mạng" của dữ liệu API — giống hành vi cũ, API không bao giờ được cache), **34/34 ảnh tải được từ cache**, ảnh chưa từng thấy → ô 🍲 200×150, không lỗi trang.

## Crawl lại (CRAWL_ALL=1, 4 vai × 430/1400)
Server local 4833 (DB `tov_splitimg_app`, seed demo, `DB_AUTO_MIGRATE`), `CRAWL_ALL=1`, 99 màn × 4 vai (khách, người dùng 0900000009, chủ quán 0900000002, quản trị 0900000001) × 430/1400 = 792 lượt; crawl giờ ép mọi ảnh lazy tải rồi đếm.

| Vai | 430 | 1400 | Ảnh `/assets/img` tải được (430 / 1400) | Ảnh vỡ |
|---|---|---|---|---|
| khách | 99/99 | 99/99 | 90/90 · 99/99 | 0 |
| người dùng | 99/99 | 99/99 | 90/90 · 100/100 | 0 |
| chủ quán | 99/99 | 99/99 | 111/111 · 121/121 | 0 |
| quản trị | 98/99 → 99/99 | 98/99 → 99/99 | 119/119 · 129/129 | 0 |

**792/792 đạt, 859/859 ảnh tải được, 0 ảnh vỡ.** Quản trị M20-S02 (màn cuối cùng) lần đầu hiện thẻ "Chưa tải được" vì server crawl nhận SIGTERM từ bên ngoài đúng lúc đó (log `SIGTERM received`, không phải do thay đổi này); khởi động lại server, chạy lại M20-S01/M20-S02 quản trị ở 430 và 1400: đạt. Đã xem ảnh chụp M2-S01 430 (lưới món), W-S01 1400 (trang công khai), M4-S01 430 chủ quán (danh sách quán): ảnh hiện đủ, đúng khung. Ảnh và JSON: `work/split-img/after/` (thư mục project, ngoài repo).

## Việc tiếp (không làm trong đợt này)
- `tailwindcss.min.js` (407 KB) và `leaflet.js` (147 KB) đi qua `/assets/*` **không gzip** và chặn lần vẽ đầu: gzip/brotli cho `.js/.css` ở `/assets` (hoặc build CSS Tailwind tĩnh) ước tính cắt thêm ~1,5 s FCP trên 4G chậm (407 KB ở 200 KB/s ≈ 2 s; gzip còn khoảng 1/4) — chưa đo.
- Nén ảnh sang WebP (ImageMagick có sẵn) giảm ~30 % nữa; giữ JPEG đợt này để không đổi chất lượng ảnh.
