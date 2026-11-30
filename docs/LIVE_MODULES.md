# Opening frozen modules — the live-module kit

Owner decision 26/11/2026: every "sắp có" screen (W, M6–M8, M10–M20) becomes a working
screen with real API + persistent storage, running on **demo data** for now. The real data
loading phase comes later and replaces the demo rows (`DELETE FROM module_records WHERE is_demo`).

## Rules (unchanged from the owner)
- No new screens. Small controls inside an existing screen are fine.
- Keep every original element of a design. Replace sample text/numbers with API data.
- Never invent data in the UI. Whatever the screen shows comes from the API response.
- Demo data lives only in the module's `seed()`; every demo record is flagged `is_demo`
  and the screen shows one "Dữ liệu demo" pill (`ctx.demoPill()`).
- Safety rules from the core still hold everywhere (allergy hard filter, closed places never
  shown as open, max 1/3 sponsored + "Tài trợ" label, PDPD).
- External systems not available yet (real VietQR/PayOS money movement, SMS, push, wearables,
  camera OCR, MoMo/ZaloPay) are simulated honestly: the API records the request and returns
  a clearly labelled demo/sandbox result. Never claim money moved.

## Backend: `src/modules/<mod>.js` (auto-discovered: `m6.js`, `m13.js`, `w.js`)
```js
export default {
  id: 'M13',
  personalKinds: ['booking'],        // exported by /me/export, deleted with the account
  seed: () => [{ kind: 'slot', id: 'M13-SLOT-1', data: {...} }],   // FIXED ids
  async route(ctx) {...},            // after the core router, before legacy frozenRoutes.js
  async routeEarly(ctx) {...},       // optional: only to take over a path the core already answers
  async onDeleteUser({ ms, repo }, userId, user) {...}, // optional: PDPD cleanup of rows not keyed by owner_id
};
```
`ctx`: `repo, ms, store, authUser, userId, profile, method, pathname, searchParams, body,
view()` (store-shaped view with dishes/places/campaigns from the repository) and
`util: { cleanText, cleanNumber, cleanList, unauthorized, bad, notFound, forbidden }`.

`ms` (src/modules/moduleStore.js) — same API on memory and Postgres (`module_records`, migration 012):
`list(module, kind, {ownerId, where, limit})`, `get(id)`, `insert({module, kind, ownerId, data, isDemo, id})`,
`update(id, patchObject | (cur) => next)` (row-locked in Postgres: use the function form for
counters/votes), `remove(id)`, `count(module, kind)`.

Access control is applied before any module route (src/api/accessPolicy.js): `/merchant/*`,
`/ads/campaigns`, `/ads/payments/` need merchant/admin; `/analytics/`, `/enterprise/` admin;
`/fridge/`, `/health/`, `/bookings`, `/groceries/`, `/me` need a token; every non-GET needs a
token unless listed in PUBLIC_WRITES. Still check ownership inside the route.

## UI: `ui-design/src/live/<mod>.js` (auto-bundled by `npm run build:ui`)
```js
window.TOV_LIVE.register("M13", {
  screens: { "M13-S01": { key(ctx){}, async load(ctx){ return ctx.api("/bookings") }, bind(html, data, ctx){ const root = ctx.dom(html); ...; return root; } } },
  tabs: { booking: { mount(panel, ctx) {} } },     // desktop Live App tab (#lpanel-<tab>)
  actions: { submit(ctx, ...a) {} },               // onclick="P2.live.M13.submit(...)"
  fns: { submitLiveBooking(ctx, ...a) {} },        // replaces the legacy window.* desktop fn
});
```
`ctx`: `api(path, method, body)` (path without `/api/v1`), `H` (escape html), `J` (escape js string),
`$`, `$$`, `K` (UI kit), `money`, `img(el, key)`, `text(el, v)`, `click(el, code)`, `status(msg)`,
`action(job, done)` (write with spinner/retry), `goScreen(id)`, `reload(id?)`, `state`, `appState`,
`dom(html)`, `out(root)`, `demoPill()`, `stateHtml(id, 'empty'|'loading'|'error', err)`.

A registered module goes live automatically. A desktop tab goes live only when every module of
that tab is registered (FROZEN_TABS in product_runtime.js: merchant = M6+M7, stories = M14+M15).
The legacy desktop loaders in app_shell.html (loadLiveBooking, …) are kept for live tabs: either
make your API return the shape they read, or replace them through `fns` / `tabs[tab].mount`.

## Tests
- `tests/<mod>-live.test.js`: API behaviour via `handleApiRequest(createInitialStore(), ...)`
  (see tests/m14-live.test.js; login helpers in tests/helpers/auth.js).
- Postgres: `tests/postgres/<mod>-live.test.js` with `{ skip }` from helpers.js.
- `npm test` must stay green. `npm run build:ui` regenerates ui-design/index.html.

## Trạng thái (27/11/2026) — tất cả module ngoài core đã live

| Module | Màn | Tab desktop | Phần demo / sandbox |
|---|---|---|---|
| W | W-S01..S05 | — | 3 bộ sưu tập demo; Phone/Zalo/Apple login "Sắp có" |
| M6 | M6-S01..S09 | (merchant, chung M7) | Merchant demo 0900000002; OCR ảnh = sandbox; mời nhân viên không gửi SMS |
| M7 | M7-S01..S08 | merchant | Số chi tiêu/doanh thu demo; nạp VietQR có nút xác nhận sandbox (`PAYMENTS_SANDBOX=false` để tắt) |
| M8 | M8-S01..S04 | notifications | Push = sandbox (chỉ trong app); 6 mẫu tin demo |
| M10 | M10-S01..S06 | analytics | ~1.060 sự kiện demo, 3 A/B demo; NLU benchmark chạy thật |
| M11 | M11-S01..S03 | mealplan | Không có demo; trừ đồ trong tủ lạnh M18 |
| M12 | M12-S01..S03 | poll | Phòng demo BH2611 |
| M13 | M13-S01..S02 | booking | Slot demo theo quán; Zalo/SMS + MoMo/ZaloPay = sandbox, `money_moved:false` |
| M14 | M14-S01..S02 | stories | 3 story demo |
| M15 | M15-S01..S02 | stories | 2 trail demo; nhập mã QR thay camera |
| M16 | M16-S01..S02 | translator | Từ điển tay (không LLM) |
| M17 | M17-S01..S02 | insights | Số nền demo; ẩn ô < 50 người |
| M18 | M18-S01..S02 | fridge | 6 món tủ lạnh demo / user; 10 mã vạch demo |
| M19 | M19-S01..S02 | health | Health/Fit = sandbox; GI demo |
| M20 | M20-S01..S02 | community | 2 công thức demo; tip VietQR xác nhận bởi người gửi, không đối soát ngân hàng |

Xóa toàn bộ demo khi nạp dữ liệu thật: `DELETE FROM module_records WHERE is_demo;` và đặt `SEED_DEMO_MODULES=false`.

Còn mở (cần quyết định): cooldown 72h hay 3 ngày; endpoint cũ `POST /community/recipes/:id/tip` (1 bước) còn giữ; nhắm mục tiêu theo bữa/thời tiết của M7 chưa áp vào recommender; M6 OCR độ tin thấp chưa vào hàng chờ M9-S05; merchant↔place của core chưa có (M6 dùng record `membership`; yêu cầu nhận quán được super_admin duyệt/từ chối trong M9-S04 qua `/merchant/admin/claims`, duyệt = tạo membership owner; xóa tài khoản xóa membership của user). M13: mỗi slot giữ `holds {booking_id: owner_id}`, xóa tài khoản trả bàn lại.

## M11 Thực đơn tuần — mâm cơm nhiều món (30/11/2026)

Trưa/Tối là mâm: Món mặn + Món canh + Món rau (vị trí bật/tắt, "+ Thêm món": Tráng miệng/Món mặn/Món rau/Món đơn; "−" bớt), Sáng là 1 món đơn. Mỗi vị trí: Đổi (bảng chọn lọc theo vai trò `role=`), 🎲, 📌, ✕. API `POST /api/v1/meal-plans/weekly/days/:date/meals/:slot { action: set|lock|unlock|off|on|suggest|add|remove, pos, dish_id, role }`; GET trả `days[].slots[].positions[]`, `cost_vnd`, `unpriced_count`. Món chưa có giá: "chưa có giá đi chợ", không cộng vào tổng. Chi tiết: docs/plan/HANDOFF.md 3d.

## M11 Thực đơn tuần — người dùng tự chọn món (29/11/2026)

Trước: thực đơn chỉ sinh ngẫu nhiên. Giờ mỗi bữa trên M11-S01 (điện thoại, dòng dưới thẻ ngày) và tab desktop "Thực đơn tuần" có:
**Đổi món** (mở bảng chọn ngay trong màn: tìm theo tên, lọc vùng miền Bắc/Trung/Nam/Toàn quốc, lọc bữa: bữa đang sửa / Sáng / Trưa / Tối / Mọi bữa, "Xem thêm"), **🎲 Gợi ý khác** (chỉ bữa đó), **📌 ghim / bỏ ghim**, **✕ bỏ trống**; bữa trống có **+ Thêm món** và 🎲. Nút ngày cũ "🔄 Đổi món" đổi tên "🔄 Cả ngày" (gợi ý lại cả ngày, bỏ qua món đã ghim).

API (src/modules/m11.js, test tests/m11-choose.test.js):
- `GET /api/v1/meal-plans/weekly/options?meal=lunch|breakfast|dinner|all&region=bac|trung|nam|toan_quoc&q=&limit=20&offset=` — món của thư viện qua cùng cổng an toàn với thực đơn (buildCandidates mode cook: lọc cứng dị ứng, chế độ ăn, ngân sách/khẩu phần, có công thức, không đồ uống). `meal=all` = hợp ít nhất một bữa.
- `PATCH /api/v1/meal-plans/weekly { days: [{ date, meals: { lunch: "DISH-…" | null | { locked: bool } } }], lock? }` — đặt món (mặc định ghim `locked: true`; `lock:false` để không ghim), `null` bỏ trống (lưu `day.skipped`, không tự lấp lại), `{locked}` ghim/bỏ ghim. Món không tồn tại 404; món không hợp hồ sơ (dị ứng, đồ uống…) 422.
- `POST /api/v1/meal-plans/weekly` (Lên lại cả tuần) giữ món đã ghim (nếu vẫn an toàn) và bữa đã bỏ trống; `keep_locked:false` để làm mới hết. `POST …/days/:date/regenerate` không có slot bỏ qua bữa đã ghim/bỏ trống; có `slot` thì thay đúng bữa đó (bỏ ghim, lấp bữa trống).
- Món đã ghim có thể lấy từ danh sách bữa khác (vd món sáng cho bữa tối); GET vẫn kiểm lại an toàn: hồ sơ đổi (dị ứng mới) → món bị thay ("Đã thay N bữa…").
- Giỏ đi chợ M11-S02 và trừ đồ tủ lạnh M18 tính theo món đã chọn như trước.

## Điều hướng (APP_NAV_PLAN Phần 1–4, cập nhật 30/11/2026)

Không có màn mới; mọi lối vào mở màn có sẵn bằng `goScreen()`.

**Điện thoại (<1024px, `/app`)**
- Thanh tab dưới: Home (M3; cả Quán gần M4 và đặt món M5, vì mở từ Trang chủ), Explore (M2 trừ M2-S08), ➕ Măm (M3-S04), Saved (chỉ M2-S08), Profile (M1, M8).
- Trang chủ M3-S01: hàng **Tiện ích** (app_nav.js) — một hàng vuốt ngang 12 ô ngay dưới "Gợi ý Hôm nay": Quay món M3-S03, Quán gần M4-S01 (tất cả quán), Thực đơn tuần M11, Bình chọn nhóm M12, Đặt bàn M13, Văn hóa món M14, Food trail M15, Dịch menu M16, Tủ lạnh M18, Dinh dưỡng M19, Bếp cộng đồng M20, Bản web W-S01.
- Profile M1-S09 theo vai từ `GET /auth/me`: "Quản lý quán" (merchant → M6-S02, M6-S01, M7-S01), "Quản trị" (content_moderator/ops_admin/super_admin → M9-S01; super_admin thêm M10-S01, M17-S01), khách có "Đăng nhập".
- Màn thiết kế desktop (M6, M7, M9, M10, M17) trên điện thoại: giữ nav bên trái của chính màn thành hàng nút vuốt trên cùng (CSS trong app_shell.html), nên tới được mọi màn con.
- W-S01: thanh trên (Tìm Món & Quán → W-S02, Công thức → W-S03, Bộ sưu tập 3 Miền → W-S05) hiện ở mọi độ rộng trên route sản phẩm.

**Màn rộng (≥1024px, `/`, `/app`, `/app/*`)** — `ui-design/src/web_shell.js`
- Thanh bên trái: Trang chủ, Khám phá, Măm, Quán gần, Đã lưu, Tiện ích ▸ (danh sách Tiện ích), Profile; + "Quản lý quán" / "Quản trị" theo vai (mỗi nhóm sáng đúng một dòng); khách có "Đăng nhập" dưới cùng.
- Đường dẫn thật + Back trình duyệt (`/app/mam`, `/app/quan`, `/app/mon/<id>`, `/app/<module>[/<n>]`…); server trả index.html cho `/app/*`.
- Bố cục rộng (`body[data-web-layout]`, `WEB_SHELL.layoutFor`): **grid** Trang chủ / Khám phá / Tìm kiếm / Vùng miền / Đã lưu (lưới món nhiều cột, 3 gợi ý hôm nay một hàng, Tiện ích 6 cột) · **split** Quán gần M4-S01 (danh sách + bản đồ của M4-S02 bên phải) và Bản đồ M4-S02 (bản đồ lớn + danh sách quán của M4-S01) — phần mượn do chính `render()` của màn kia vẽ, cùng cache dữ liệu · **chat** Măm M3-S04 (cột giữa 860px) · **profile** M1-S09 hai cột · **default** mọi màn khác trong cột 960px (màn thiết kế desktop vẫn rộng hết).
- Trang chủ khi đang tải gợi ý: khung xương (skeleton), không còn tiêu đề "Gợi ý bữa ăn" + nút quay lại.
- Lưới 18 tab Live App cũ chỉ còn ở `/studio` (STUDIO_PASSWORD); Khám phá của lưới này có thêm lọc "Toàn quốc" và pill "Dữ liệu demo".

**Màn chỉ mở sau thao tác** (không có nút goScreen): M3-S07 (sau "Đã ăn"/góp ý), M5-S05 (sau chọn đối tác đặt món / gọi), M8-S02 (bấm một thông báo), W-S04 (bấm quán trong W-S03), M20-S02 (bấm Tip ở M20-S01). M1-S02 (OTP) gộp vào M1-S01.

Kiểm: `tests/app-nav-reachability.test.js`, `tests/web-shell.test.js`; crawl thật `scripts/crawl-screens.cjs` (kết quả `docs/plan/CRAWL_101.md`).

## Demo catalogue (món & đồ uống)
106 món + 40 đồ uống demo (`DISH-D…`, `DISH-DR…`, `dishes.is_demo`, `category`) và 23 liên kết
menu demo (`place_dishes.is_demo`). Tắt bằng `SEED_DEMO_CATALOG=false`; gỡ bằng
`DELETE FROM place_dishes WHERE is_demo; DELETE FROM dishes WHERE is_demo;`. Chi tiết, nguồn và
cách gắn nhãn dị ứng: `docs/DEMO_CATALOG.md`.
