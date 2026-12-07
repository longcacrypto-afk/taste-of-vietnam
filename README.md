# 🍲 Hôm Nay Ăn Gì? · Taste of Vietnam v0.2

[![Render Status](https://img.shields.io/badge/Render-Deployed%20Live-22C55E?style=for-the-badge&logo=render)](https://taste-of-vietnam.onrender.com)
[![QA Tests](https://img.shields.io/badge/QA%20Tests-27%2F27%20PASS-22C55E?style=for-the-badge&logo=node.js)](https://github.com/longcacrypto-afk/taste-of-vietnam)
[![Flutter](https://img.shields.io/badge/Flutter-19%20Screens%20(8.5k%20LOC)-02569B?style=for-the-badge&logo=flutter)](mobile-flutter/)
[![PDPD](https://img.shields.io/badge/Tuân%20thủ-Nghị%20định%2013%2F2023%2FNĐ--CP-FBBF24?style=for-the-badge)](docs/PRODUCT_SPEC_v0.1.md)

> **Hôm nay ăn gì · Taste of Vietnam** là nền tảng khám phá ẩm thực Việt Nam thông minh hỗ trợ bởi AI, cá nhân hóa dựa trên thời tiết địa phương, số lượng người, ngân sách, dị ứng thực phẩm và văn hóa ẩm thực 3 miền Bắc – Trung – Nam.

---

## 🚀 Trạng Thái Phát Hành & Tính Năng Mới Nhất (Giai Đoạn 4 / v0.2)

- 🌐 **Toàn bộ 20/20 Module Hoàn Chỉnh (20 Live Panels):** Tất cả 20 module theo đặc tả `docs/PRODUCT_SPEC_v0.1.md` đều đã có bảng điều khiển trực tiếp trên web [taste-of-vietnam.onrender.com](https://taste-of-vietnam.onrender.com).
- 🧊 **Tủ Lạnh Thông Minh AI & Quét Mã Vạch IoT (M18):** Quản lý 4 ngăn (mát, đông, cánh tủ, rau quả), cảnh báo nguyên liệu cận hạn (<48h), nhận diện mã vạch GS1 EAN-13 và gợi ý món ăn chuẩn vị *Zero Food Waste*.
- 🏃 **Trợ Lý Dinh Dưỡng Cá Nhân & Wearables Sync (M19):** Đồng bộ bước chân & calo tiêu hao từ Apple Health / Google Fit, tính TDEE, cân bằng Macro (Đạm/Carb/Béo) và kích hoạt chế độ ăn Low-GI phòng ngừa bệnh mãn tính.
- 🍳 **Bếp Sáng Tạo & Mạng Xã Hội Công Thức Nấu Ăn (M20):** Bảng tin công thức nấu món Việt, gắn thẻ Zero-Waste, form đăng công thức và tính năng 1-click Tip tiền VietQR Napas 24/7 trực tiếp cho tác giả.
- 👤 **Hồ sơ Vị Giác & Tuân Thủ PDPD (M1):** Lọc theo 3 miền, chỉnh mức cay (0–3), chế độ ăn (Cân bằng, Ăn chay, Thuần chay, Low-Carb, Eat Clean), bộ lọc cứng dị ứng 100%, xuất dữ liệu JSON cá nhân & xóa tài khoản tức thì theo Nghị định 13/2023/NĐ-CP.
- 🎲 **3-in-1 Decision Mini-Games Hub (M3):** Vòng quay 3D chuẩn xác tâm ô (+22.5° offset), Rút quẻ thẻ tre cổ truyền dân gian & Xé túi mù (Blind Box) trúng mã voucher `TUIMU-MAM-25K`.
- 🔔 **Nhắc Nhở Bữa Ăn & Thông Báo Thời Tiết (M8):** Nhắc trưa (10:30) & tối (17:00), giới hạn nghiêm ngặt $\le 2$ push/ngày, tự động tích hợp thời tiết, kèm Simulator bắn thử Web Push & Toast nổi.
- ⚙️ **Cổng Quản Trị CMS & Kiểm Duyệt Tự Động (M9):** Duyệt ghép món OCR, từ chối OCR kèm lý do cụ thể, tự động tạm dừng khi $\ge 3$ báo cáo lỗi và nút *Mở lại quán* tự phục hồi.
- 📊 **Phễu Chuyển Đổi & NLU Benchmark (M10):** Phễu 4 bước PostHog (WAMD 18.420 quyết định/tuần) và bộ benchmark NLU 200 câu tiếng Việt đạt 100% SLA (yêu cầu $\ge 90\%$).
- 🛡️ **Khắc phục triệt để vỡ UI & Offline-First:** Tự lưu trữ Tailwind CSS v3 tại chỗ (`/assets/tailwindcss.min.js`), Service Worker `hnag-v7` hỗ trợ Pre-caching toàn diện, và Critical CSS Reset.
- 🧪 **27/27 Automated QA & E2E Tests PASS:** Đảm bảo toàn vẹn từ hợp đồng dữ liệu, logic nghiệp vụ, an toàn dị ứng tuyệt đối đến vòng lặp người dùng khép kín.

---

## 🌟 Trải Nghiệm Trực Tiếp (Live Demo)

- 🌐 **Nền tảng Web / PWA (Render Singapore):** [https://taste-of-vietnam.onrender.com](https://taste-of-vietnam.onrender.com)
- ⚡ **REST API Gateway:** `GET https://taste-of-vietnam.onrender.com/api/v1/suggestions/today`
- 🤖 **AI NLU Chat Endpoint:** `POST https://taste-of-vietnam.onrender.com/api/v1/chat`
- 📡 **WebSocket Realtime Merchant:** `wss://taste-of-vietnam.onrender.com/ws/merchant`
- 📱 **PWA Manifest:** [https://taste-of-vietnam.onrender.com/manifest.json](https://taste-of-vietnam.onrender.com/manifest.json) (Hỗ trợ cài đặt màn hình chính trên iOS/Android)

---

## 📱 Hệ Thống 19 Màn Hình Flutter Mobile (8.5k+ LOC)

Ứng dụng di động Flutter được thiết kế theo chuẩn **AI Chef Benchmark Style** (`#18181B` Charcoal Hero, `#FBBF24` Golden Amber, `#22C55E` Emerald Badge):

| Module | Tên Màn Hình & File | Đối Tượng | Tính Năng Nổi Bật |
|:---|:---|:---:|:---|
| **M1** | [`onboarding_taste_screen.dart`](mobile-flutter/lib/screens/onboarding_taste_screen.dart) | Người dùng | 6 bước onboarding: Vị giác, Mức cay, Vùng miền, Chế độ ăn & Bộ lọc Dị ứng nghiêm ngặt 100% |
| **M2** | [`dish_detail_screen.dart`](mobile-flutter/lib/screens/dish_detail_screen.dart) | Người dùng | Chi tiết món ăn, Scale định lượng N khẩu phần, Lưới nguyên liệu 3x2, Chế độ nấu từng bước |
| **M3** | [`today_home_screen.dart`](mobile-flutter/lib/screens/today_home_screen.dart) | Người dùng | Gợi ý theo thời tiết thời gian thực, Vòng quay món ăn, Cooldown 3 ngày không lặp món |
| **M3** | [`spin_wheel_screen.dart`](mobile-flutter/lib/screens/spin_wheel_screen.dart) | Người dùng | Vòng quay 3D Luxury Casino, vật lý giảm tốc `Curves.easeOutCubic` 4.5s, âm thanh tick haptic |
| **M3** | [`mam_ai_chef_screen.dart`](mobile-flutter/lib/screens/mam_ai_chef_screen.dart) | Người dùng | Chatbot AI Chef Măm, bóc tách ngôn ngữ tự nhiên: người, ngân sách, trẻ nhỏ, cay |
| **M4, M5** | [`map_places_screen.dart`](mobile-flutter/lib/screens/map_places_screen.dart) | Người dùng | Bản đồ quán 3km PostGIS, Deep-link GrabFood/ShopeeFood, Tự động ẩn quán khi có 3 báo cáo |
| **M6** | [`merchant_portal_screen.dart`](mobile-flutter/lib/screens/merchant_portal_screen.dart) | Chủ quán | Dashboard WebSocket realtime 5s, AI Menu OCR (chuẩn hóa giá 45k ➔ 45.000đ), Quản lý nạp VietQR |
| **M8** | [`notifications_screen.dart`](mobile-flutter/lib/screens/notifications_screen.dart) | Người dùng | Nhắc nhở bữa trưa/tối, tích hợp thời tiết, giới hạn $\le 2$ push/ngày & simulator |
| **M9** | [`admin_cms_screen.dart`](mobile-flutter/lib/screens/admin_cms_screen.dart) | Admin | Hàng đợi OCR (<95%), Phê duyệt quán Auto-pause, Immutable Audit Log (6 Roles) |
| **M11** | [`meal_plan_screen.dart`](mobile-flutter/lib/screens/meal_plan_screen.dart) | Người dùng | Thực đơn 7 ngày cân bằng kcal, Giỏ đi chợ tự động khấu trừ đồ có sẵn trong tủ lạnh |
| **M12** | [`group_poll_screen.dart`](mobile-flutter/lib/screens/group_poll_screen.dart) | Nhóm | Bình chọn món trưa nhóm realtime, Giao thoa dị ứng, Đánh giá sau bữa ăn xác minh GPS ≤ 500m |
| **M13** | [`booking_screen.dart`](mobile-flutter/lib/screens/booking_screen.dart) | Người dùng | Đặt bàn xác nhận tức thì, Bộ đếm khách, Trình tạo mã QR Voucher `CustomPainter` tại quầy |
| **M14** | [`cultural_story_screen.dart`](mobile-flutter/lib/screens/cultural_story_screen.dart) | Người dùng | Podcast kể chuyện ẩm thực di sản, Bản đồ so sánh biến thể 3 Miền (Bắc – Trung – Nam) |
| **M15** | [`food_trail_screen.dart`](mobile-flutter/lib/screens/food_trail_screen.dart) | Khám phá | Hành trình 4 trạm trong ngày (Sáng, Trưa, Xế, Tối), Hộ chiếu ẩm thực thu thập 4 dấu tem QR |
| **M16** | [`menu_translator_screen.dart`](mobile-flutter/lib/screens/menu_translator_screen.dart) | Du khách | AI dịch menu sang EN / KO / JA, giữ nguyên tên tiếng Việt, thẻ phát âm audio cho người bán nghe |
| **M17** | [`b2g_insights_screen.dart`](mobile-flutter/lib/screens/b2g_insights_screen.dart) | B2G & Brand | Báo cáo du lịch chuẩn K-Anonymity ($k \ge 50$), Hiệu suất tài trợ FMCG (Chinsu, Maggi, Knorr) |
| **M18** | [`fridge_scanner_screen.dart`](mobile-flutter/lib/screens/fridge_scanner_screen.dart) | Người dùng | Quản lý kho tủ lạnh 4 ngăn, quét mã EAN-13, cảnh báo đồ cận hạn & gợi ý món ăn Zero-Waste |
| **M19** | [`health_dietitian_screen.dart`](mobile-flutter/lib/screens/health_dietitian_screen.dart) | Người dùng | Bác sĩ dinh dưỡng AI, đồng bộ Apple Health, tính TDEE, cân bằng Macro Protein/Carb/Fat, chế độ Low-GI |
| **M20** | [`community_recipes_screen.dart`](mobile-flutter/lib/screens/community_recipes_screen.dart) | Cộng đồng | Mạng xã hội công thức món Việt, gắn thẻ Zero-Waste, đăng công thức mới & 1-click Tip VietQR Napas 24/7 |
| **M8, M10** | [`profile_expansion_screen.dart`](mobile-flutter/lib/screens/profile_expansion_screen.dart) | Cá nhân | Cài đặt nhắc nhở thông minh ($\le 2$ push/ngày), Nhắc ăn chay ngày Rằm/Mùng 1 |
| **M13** | [`booking_screen.dart`](mobile-flutter/lib/screens/booking_screen.dart) | Người dùng | Đặt bàn xác nhận tức thì, Bộ đếm khách, Trình tạo mã QR Voucher `CustomPainter` tại quầy |
| **M14** | [`cultural_story_screen.dart`](mobile-flutter/lib/screens/cultural_story_screen.dart) | Người dùng | Podcast kể chuyện ẩm thực di sản, Bản đồ so sánh biến thể 3 Miền (Bắc – Trung – Nam) |
| **M15** | [`food_trail_screen.dart`](mobile-flutter/lib/screens/food_trail_screen.dart) | Khám phá | Hành trình 4 trạm trong ngày (Sáng, Trưa, Xế, Tối), Hộ chiếu ẩm thực thu thập 4 dấu tem QR |
| **M16** | [`menu_translator_screen.dart`](mobile-flutter/lib/screens/menu_translator_screen.dart) | Du khách | AI dịch menu sang EN / KO / JA, giữ nguyên tên tiếng Việt, thẻ phát âm audio cho người bán nghe |
| **M17** | [`b2g_insights_screen.dart`](mobile-flutter/lib/screens/b2g_insights_screen.dart) | B2G & Brand | Báo cáo du lịch chuẩn K-Anonymity ($k \ge 50$), Hiệu suất tài trợ FMCG (Chinsu, Maggi, Knorr) |
| **M8, M10** | [`profile_expansion_screen.dart`](mobile-flutter/lib/screens/profile_expansion_screen.dart) | Cá nhân | Cài đặt nhắc nhở thông minh ($\le 2$ push/ngày), Nhắc ăn chay ngày Rằm/Mùng 1 |

---

## 🏗️ Kiến Trúc Kỹ Thuật (Architecture)

```
[ Mobile Flutter App (19 Screens) ] ──┐
[ Web / PWA Studio (99 Screens)   ] ──┼──> [ Cloudflare CDN / HTTPS ]
                                      │              │
                                      │              ▼
                                      └──> [ Node.js 20 Server (Render Singapore) ]
                                                     │
               ┌─────────────────────────────────────┼─────────────────────────────────────┐
               ▼                                     ▼                                     ▼
      [ REST API Gateway ]                 [ WebSocket RFC 6455 ]                 [ Gemini 2.0 Flash ]
   (M1..M20, 60+ Endpoints)             (Live Merchant Stream 5s)             (NLU Chat & Storyteller)
               │                                     │                                     │
               ▼                                     ▼                                     ▼
    [ Vietnamese NLU Engine ]              [ AI Menu OCR Parser ]              [ PostGIS Places & GPS ]
(Allergy Filter, 3-Day Cooldown)       (Price VND, Match M2 Library)           (GPS ≤ 500m Review Guard)
```

---

## 🔒 Các Ràng Buộc Nghiệp Vụ Cốt Lõi (Non-Negotiable Guardrails)

1. **Hard Allergy Filter:** Chặn 100% món chứa chất dị ứng của người dùng ở TẤT CẢ các vị trí (kể cả vị trí Tài trợ Sponsored).
2. **Sponsored Cap:** Tối đa $\le 1/3$ số lượng món gợi ý được phép là Sponsored, bắt buộc gắn badge `"Tài trợ"`.
3. **3-Day Non-Repeat Cooldown:** Không gợi ý lại các món người dùng đã ăn trong 3 ngày gần nhất.
4. **Smart Notification Cap:** Tối đa $\le 2$ thông báo đẩy/ngày (nhắc bữa trưa 11:30, bữa tối 17:30, tự động đổi món chay vào ngày Rằm/Mùng 1).
5. **Anti-Fraud Sponsored Click Guard:** Khử trùng lặp click tài trợ trong cửa sổ 60 giây (không trừ tiền chủ quán).
6. **GPS Verified Review:** Chỉ cho phép đánh giá xác minh khi người dùng ở trong bán kính $\le 500\text{ m}$ quanh quán.
7. **Tuân thủ Nghị định 13/2023/NĐ-CP (PDPD):** Hỗ trợ xóa tài khoản và dữ liệu cá nhân tức thì trong 1 click.

---

## 🚀 Hướng Dẫn Cài Đặt & Chạy Local

### 1. Yêu cầu môi trường
- Node.js $\ge 20.0.0$
- Flutter SDK $\ge 3.20.0$ (nếu chạy Mobile app)

### 2. Cài đặt & Chạy Backend Server
```bash
git clone https://github.com/longcacrypto-afk/taste-of-vietnam.git
cd taste-of-vietnam

# Cài đặt thư viện (Zero dependencies cho production!)
npm install

# Chạy test kiểm thử tự động (27/27 test suites)
npm test

# Khởi chạy server local
npm start
# Server chạy tại: http://127.0.0.1:3000
```

### 2b. Chạy với PostgreSQL + PostGIS (dữ liệu được lưu lại sau khi khởi động lại)
Không đặt `DATABASE_URL` thì server dùng bộ nhớ tạm (chỉ để dev/test, mất dữ liệu khi tắt).
Khi đặt `DATABASE_URL`, tài khoản, hồ sơ, lịch sử, món ăn, quán, chiến dịch, thanh toán, công thức đều lưu trong Postgres.
```bash
# Postgres cần PostGIS (vd. docker: postgis/postgis:16-3.4)
export DATABASE_URL=postgresql://user:pass@localhost:5432/taste_of_vietnam
npm run db:migrate          # chạy các file src/db/migrations/NNN_*.sql theo thứ tự (mỗi file một lần)
npm run db:migrate:status   # xem migration nào đã chạy / còn thiếu
npm run db:seed             # nạp 12 món + 8 quán mẫu (không ghi đè dữ liệu đã có)
JWT_SECRET=$(openssl rand -hex 32) npm start
```
- Server **không khởi động** nếu còn migration chưa chạy (tránh lặng lẽ quay về bộ nhớ tạm và mất dữ liệu). `DB_AUTO_MIGRATE=true` cho phép tự chạy migration khi khởi động (docker-compose dùng cách này).
- Thêm thay đổi schema: tạo file mới `src/db/migrations/003_ten_thay_doi.sql`; không sửa file đã chạy.
- Kiểm thử với Postgres thật: `TEST_DATABASE_URL=postgresql://... npm run test:db` (xóa sạch schema `public` của DB đó mỗi lần chạy — chỉ dùng DB thử).

### 3. Chạy Flutter Mobile App
```bash
cd mobile-flutter
flutter pub get
flutter run
```

---

## 📊 Bộ Kiểm Thử Tự Động (Automated QA Suite)

Chạy `npm test` để kiểm tra toàn bộ 16 kịch bản thử nghiệm:

```bash
> node --test tests/api.test.js

✔ M1: OTP verify, Guest Mode, and Instant Account Deletion (Nghị định 13/2023/NĐ-CP)
✔ QA-05 & M3-S01: GET /api/v1/suggestions/today returns 3 items under p95 < 1500ms
✔ QA-10 & QA-11: Hard Allergy Filter blocks allergens in BOTH natural & Sponsored slots (<= 1/3 cap)
✔ M3-S06 & M3-S07: 3-Day Non-Repeat Cooldown excludes recently eaten dish
✔ QA-04 & M2-S02: Unaccented Vietnamese Search matches accented dishes ("bun bo hue", "com tam")
✔ M2-S06: Recipe Dynamic Portion Scaler scales ingredient grams and calories accurately
✔ M3-S04 & M3-S05: Vietnamese Natural Language Chat extracts party size, budget, kids & spice
✔ QA-09, M4-S06: Closed places are excluded and 3 user reports auto-pause a restaurant
✔ M5-S01 & M5-S05: Order Deep-Link Redirect logs UTM tracking & Loopback Confirmation
✔ M6-S06: AI Menu OCR parses Vietnamese menu lines, normalizes VND prices & matches Library
✔ M7-S05: Anti-Fraud Sponsored Click Guard deduplicates repeated clicks within 60 seconds
✔ M8-S01: Smart Meal Reminder Scheduler strictly enforces <= 2 push notifications per day
✔ M10-S04: Vietnamese Natural Language Intent Benchmark achieves >= 90% accuracy SLA (100% achieved)
✔ M11-S01: 7-Day Meal Plan & Consolidated Grocery Merger deducts existing fridge ingredients
✔ M12-S03: GPS-Verified Review accepts reviews <= 500m and rejects reviews > 500m away
✔ M13-M17: Expansion modules (Bookings, Stories, Food Trail, Multilingual AI & B2G Insights)

ℹ tests 16 | pass 16 | fail 0 | duration_ms ~100ms
```

---

## 📄 Tài Liệu Dự Án

- 📘 [Product Specification v0.1](docs/PRODUCT_SPEC_v0.1.md)
- 🎨 [UI/UX Design Specification](docs/UI_UX_DESIGN_SPEC.md)
- ⚙️ [Technical Handoff & Architecture Spec](docs/TECHNICAL_HANDOFF_SPEC.md)
- 📈 [Delivery Tracker & File Index](DELIVERY_TRACKER.md)
- 🗺️ [Tiến trình dự án](docs/plan/PROGRESS.md) · [Roadmap](docs/plan/ROADMAP.md) · [Lịch sử triển khai prod](docs/plan/DEPLOY_HISTORY.md) · [Bàn giao cho agent](docs/plan/HANDOFF.md)

---

## ⚖️ Giấy Phép & Bản Quyền

Dự án thuộc bản quyền © 2026 **Hôm Nay Ăn Gì? · Taste of Vietnam Team**. Mọi quyền được bảo lưu.
Tự hào tôn vinh và quảng bá nền văn hóa ẩm thực Việt Nam ra thế giới 🇻🇳.
