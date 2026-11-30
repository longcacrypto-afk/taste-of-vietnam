# App (phone) vs web (desktop) data gap — prod read-only audit, 29/11/2026

Prod: https://taste-of-vietnam.onrender.com (branch feat/live-modules @6c80de8). Guest session, no writes.
Screens: work/app-gap-shots/ (m_* = 430px iPhone UA on /app, d_* = 1400px on /, *_landing = 4 route/width combos).
Scripts: scripts (sandbox) gap1.js (routes), gap2.js (per-surface counts + API log), gap3.js (phone reachability BFS), gap4.js (onclick inventory).

## Key fact about routes
- `/app` ALWAYS renders the phone UI, at any width (app_shell.html:4559-4571 `initPwaMobileMode`: isAppRoute || width<=768). `/` at 1400px is the only route that shows the 18-tab desktop Live App.
- So "/app on a desktop browser" and "/app on the phone / installed PWA (manifest start_url=/app)" are the same UI, same API calls, same counts (verified: identical text + API log). The rich version is `/` on desktop.
- If the owner really compares PWA vs browser on /app: only possible difference is the session (iOS standalone PWA has its own storage → guest there, logged-in account in Safari, or vice versa). The service worker is network-first and never caches /api, so no stale data.

## API totals (guest token, no allergies)
- /dishes total 158 (146 is_demo + 12 real); regions nam 54, bac 36, toan_quoc 35, trung 33. Default page size 20, max limit 100.
- Without a token (seed profile, allergies shrimp+peanut) /dishes total = 106 — the safety filter (safe_only defaults true).
- /places total 8 (none demo); /bookings/places 6; /suggestions/spin 48 safe candidates (85 cut by meal slot, 25 no place/recipe); /suggestions/today 3.

## Per-surface comparison
| Surface | Phone (/app) shows | Desktop (/) shows | Cause | Proposed fix (file) | Effort |
|---|---|---|---|---|---|
| Entry points to modules | Bottom nav Home/Explore/Măm/Saved/Profile; BFS of every onclick reaches only M1, M2, M3, M4, M5, M8 screens. M3-S03 Quay món, M11 thực đơn tuần, M12 vote, M13 đặt bàn, M14/M15 văn hoá + food trail, M16 dịch menu, M18 tủ lạnh, M19 dinh dưỡng, M20 bếp cộng đồng, W have NO link on phone | 18-icon module grid + tabs, all reachable | No phone screen links to M11-M20/W/M3-S03 (grep: 0 `goScreen('M1x/M20/W-')` in M1-M5 templates, ui_kit, runtime). The screens exist and load live data when opened (verified each one) — they are just orphaned | Add a compact "Tiện ích" icon row/grid inside an existing screen (M3-S01 under meal chips, or M1-S09 Profile), rendered by product_runtime.js / screens_m3_m4_m5_m8.js M3-S01, linking goScreen to M3-S03, M4-S01, M11-S01, M12-S01, M13-S01, M14-S01, M15-S01, M16-S01, M18-S01, M19-S01, M20-S01 | M (~0.5 d) — **this is the main "thiếu rất nhiều"** |
| Quán gần (M4-S01 list, M4-S02 map) | 1 place (only places selling the selected dish; `/places?dish_id=DISH-10x` → 1-2) | 8 places (`/places`) | product_runtime.js:814-822 always queries `/places?dish_id=selected()`; no "all places" mode | When opened without dish context (from new entry point / nav) call `/places` (+chips); keep dish filter when coming from a dish. product_runtime.js config() M4 branch | S |
| Khám phá / danh sách món (M2-S01, M2-S02) | 20 of 158 | 20 of 158 | Both use default page size 20, no paging/"Xem thêm" on either | Add page/"Xem thêm" (page=2..) or limit=100 — product_runtime.js:756-766 and app_shell.html:3136 | S |
| Explore safety filter | safe_only default (true) | `safe_only=false` (app_shell.html:3136) | For an account with allergies, phone shows fewer (e.g. 106 vs 158 for tôm+đậu phộng). Phone is correct; desktop breaks the allergy hard-filter rule | Remove `safe_only=false` on desktop (app_shell.html:3136) | XS — by design on phone |
| Vùng miền (M2-S03) | 3 cards: 36/33/54 = 123 | Tất cả/Bắc/Trung/Nam filter | 35 `toan_quoc` dishes have no region card | Optional 4th "Toàn quốc" card (product_runtime.js:726-732 REGIONS + template) | S, optional |
| Home / gợi ý hôm nay | 3 dishes, shows distance only | 3 dishes + place name per dish | Same API (/suggestions/today, 3 items); phone card layout omits place name | Optional: add place name to card sub-line | XS, by design |
| Quay món | Unreachable (see row 1); when opened: 48-candidate pool | Wheel tab (pool on spin) | Same API | Covered by row 1 | — |
| Tủ lạnh (M18-S01) | 6 items, 3 suggestions | 6 items, 5 suggestions | live/m18.js:138 `/fridge/suggestions?limit=3` (3-slot phone design) | By design; raise to 5 if wanted | XS |
| Thực đơn tuần (M11) | 14 dishes / 7 days | 15 dish names / 7 days | Same /meal-plans/weekly; difference is just text matching | none | — |
| Vote, Đặt bàn, Văn hoá, Food trail, Dịch menu, Cộng đồng, Thông báo, Dinh dưỡng | Same counts as desktop (poll 1, booking places 6, stories 3, trails 2, translate 158, community 3, notif 2) when opened | same | Same APIs | Only the entry-point gap | — |
| Măm chat (M3-S04) | Works, same conversations API | same | — | none | — |

No failed requests, no page errors, no "preview" banners on phone; all live modules show "Dữ liệu demo" where expected.

## By design (keep)
- Phone explore applies the allergy filter (desktop is the one to fix).
- Phone fridge shows 3 suggestions; home cards are compact.
- Spin pool 48/158 (meal slot + needs place/recipe) — same on both.
