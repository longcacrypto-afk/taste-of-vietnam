# Research Hồ sơ / Tài khoản / Cài đặt — đợt 2 (03/12/2026, agent profile2, branch `wip/profile2`)

Mục đích: chủ dự án thấy phần quản lý profile "quá sơ sài". Khảo sát phần Hồ sơ/Tài khoản/Cài đặt của app nấu ăn, dinh dưỡng, giao đồ ăn và chuẩn bảo vệ dữ liệu cá nhân VN, so với những gì app đã có (PROFILE_AUDIT §2), rồi xếp ưu tiên đề xuất cho app gợi ý món Việt.

Lưu ý pháp lý quan trọng: **Nghị định 13/2023 đã hết hiệu lực từ 01/01/2026**, thay bằng **Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15** (hiệu lực 01/01/2026) và **Nghị định 356/2025/NĐ-CP** hướng dẫn. Code/UI cũ còn ghi "Nghị định 13" → đợt này đổi chữ.

## 1. Bảng tính năng × app (nguồn ở §5)

Ký hiệu: ✓ có · ~ có một phần · – không thấy trong tài liệu đã đọc.

| Tính năng | Samsung Food | Yummly | Mealime | MyFitnessPal | Lose It / Yazio | HelloFresh | Paprika / Plan to Eat | Cookpad | Grab / ShopeeFood / Swiggy / Zomato | **App mình (trước đợt 2)** |
|---|---|---|---|---|---|---|---|---|---|---|
| Dị ứng (lọc cứng) | ✓ [1] | ✓ [4] | ✓ 10 loại [7] | – | – | ~ (bỏ cá/hải sản) [16] | – | – | – | ✓ 9 nhãn, lọc cứng mọi đường |
| Nguyên liệu / món **không thích** | ✓ Dislikes [1] | ✓ Disliked ingredients [5] | ✓ 119–124 nguyên liệu [6][8] | – | – | ~ beef/pork-free [16] | – | – | – | ~ chỉ `disliked_dish_ids` (món), không quản lý được |
| Chế độ ăn | ✓ 1 chế độ [1] | ✓ [4] | ✓ 8 loại [8] | ✓ macro [10] | ✓ chay/thuần chay [13] | ✓ [16] | – | – | ✓ Zomato Veg Mode [19] | ✓ 6 chế độ (chay lọc cứng) |
| **Hộ / thành viên gia đình** | ✓ Household số người [1] | ✓ người lớn/trẻ em [5] | ✓ khẩu phần 2/4/6 [8] | – | – (khuyên không dùng chung) [14] | ✓ số người [16] | ✓ tài khoản gia đình 5 người [17] | – | ~ Veg Mode cho người nhà [19] | ~ chỉ "Số người ăn" (một con số) |
| Dị ứng **riêng từng thành viên** | – (chỉ số người) | – | – | – | – | – | – (chia sẻ dữ liệu, không hồ sơ ăn riêng) | – | – | – |
| Trình độ nấu | ✓ [2] | ✓ [5] | – | – | – | – | – | – | – | – |
| Thời gian nấu tối đa | ~ (Personalize: đổi thời gian) [3] | ✓ lọc thời gian [5] | ✓ Prep time ≤30' [8] | – | – | ✓ Quick cook 20' [16] | – | – | – | – |
| Dụng cụ bếp | ~ (gửi công thức tới lò Samsung) [3] | ~ (nhiệt kế Yummly) | – | – | – | – | – | – | – | – |
| Mục tiêu calo / dinh dưỡng | ✓ [1] | ~ lọc calo [5] | ✓ calo/khẩu phần [8] | ✓ calo + macro [10] | ✓ [13] | ✓ Calorie Smart <650 kcal [16] | – | – | – | ~ Eat Clean ưu tiên ≤500 kcal |
| Ngân sách | – | – | ✓ $/khẩu phần [8] | – | – | – | – | – | – | ✓ |
| **Địa chỉ đã lưu (Nhà/Công ty)** | – | – | – | – | – | ✓ địa chỉ giao | – | – | ✓ Grab Saved Places [20], Shopee sổ địa chỉ [21], Swiggy Home/Work [22] | ~ 1 khu vực/GPS |
| Nhắc bữa / giờ ăn | – | – | – | ✓ nhắc ghi bữa [11] | ✓ Lose It, Yazio sáng/trưa/tối/phụ [12][13] | ✓ nhắc chọn món [16] | – | – | – | ✓ (M8-S04) |
| Ngôn ngữ / đơn vị | ✓ | – | ✓ US/Metric [6] | ✓ [11] | – | – | ✓ | ✓ vùng/ngôn ngữ [18] | ✓ | – (chỉ tiếng Việt, mét) |
| Ảnh, tên, tiểu sử | ✓ | ✓ | – | ✓ [11] | – | – | – | ✓ hồ sơ bếp [18] | ✓ [20] | ✓ ảnh + tên |
| Liên kết tài khoản mạng xã hội | – | ✓ Google/Facebook [5] | – | – | ✓ Apple/Google [14] | – | – | – | ✓ Grab liên kết/bỏ liên kết [20] | ~ Google đăng nhập, không hiện trạng thái |
| Thiết bị / phiên đăng nhập | – | – | – | – | ✓ nhiều thiết bị [14] | – | – | – | – | – (token 30 ngày, không thu hồi được) |
| Xuất dữ liệu | ✓ [1] | – | – | ✓ (Premium) [11] | ✓ Lose It xuất toàn bộ [12] | – | ✓ export | – | – | ✓ JSON |
| Xóa tài khoản trong app | ✓ [1] | – | – | ✓ [11] | – | ✓ | – | – | ✓ Grab, Shopee (liệt kê hậu quả trước) [20][21] | ✓ gõ XÓA |
| Đồng ý **theo từng mục đích** + rút lại | – | – | – | ✓ quảng cáo cá nhân hóa [11] | – | ✓ email marketing [16] | – | – | ✓ Grab: thông báo bắt buộc vs tiếp thị, rút lại [20] | ~ 1 công tắc AI |
| Thống kê / thành tích | – | – | – | ✓ | ✓ streak (Yazio) [13] | – | – | ✓ cooksnap [18] | – | ✓ thống kê từ lịch sử |

## 2. Chuẩn VN (Luật 91/2025/QH15 + Nghị định 356/2025)
- **Đồng ý cho từng mục đích**, không ép kèm mục đích khác; **im lặng không phải đồng ý**; đồng ý có hiệu lực tới khi người dùng đổi (Luật 91 Điều 9 khoản 4) [23][24].
- Đồng ý phải **kiểm chứng được**: ai, lúc nào, nội dung gì; **cấm ô đánh dấu sẵn / mặc định đồng ý** (NĐ 356 Điều 6) [25][26]. Bản ghi nên gồm: định danh, thời điểm, phiên bản thông báo, mục đích, kênh [27].
- **Dữ liệu nhạy cảm**: tình trạng sức khỏe (dị ứng), **vị trí xác định qua dịch vụ định vị (GPS)**, thông tin đời sống gia đình → khi xin đồng ý phải nói rõ đây là dữ liệu nhạy cảm (NĐ 356 Điều 4, Điều 6 khoản 4) [28][25].
- Quyền: biết, đồng ý/rút lại, xem/sửa, yêu cầu cung cấp, xóa, hạn chế (Luật 91 Điều 4) [24]. Thời hạn xử lý theo NĐ 356 Điều 5: rút đồng ý/hạn chế 15 ngày, xem/sửa/cung cấp 10 ngày, **xóa 20 ngày** [26].
- Thông tin sức khỏe: phải có đồng ý khi thu thập, xử lý (Luật 91 Điều 26) [29].
- Doanh nghiệp nhỏ/khởi nghiệp được miễn một số điều 5 năm, **trừ khi trực tiếp xử lý dữ liệu nhạy cảm** (Luật 91 Điều 38) [30] — app lưu dị ứng + GPS nên không nên dựa vào miễn trừ.

## 3. App mình đã có (PROFILE_AUDIT §2) — tóm tắt
Ảnh đại diện, tên, vùng miền, độ cay, 9 nhãn dị ứng lọc cứng mọi đường, 6 chế độ ăn (chay lọc cứng), ngân sách, 1 vị trí (khu vực/GPS), số người ăn, thống kê từ lịch sử thật, lối tắt Lịch sử/Đã lưu/Thông báo, nhắc bữa (M8-S04), tài khoản (khách/SĐT/Google), 1 công tắc đồng ý AI (Tắt → Măm không nhớ), xuất JSON, xóa tài khoản gõ XÓA, đăng xuất.

## 4. Khoảng trống và đề xuất (xếp ưu tiên)

| # | Đề xuất | Ưu tiên | Lý do (cho app gợi ý món Việt) | Có tác dụng ở đâu |
|---|---|---|---|---|
| 1 | **Hộ ăn — thành viên** (tên, nhóm tuổi, dị ứng riêng, "ăn chung") — dị ứng của người ăn chung **hợp nhất vào lọc cứng** | **P0** | Bữa Việt là mâm cơm chung; 5/9 app có "household" nhưng chỉ là con số — không app nào lọc dị ứng theo từng người. Một người trong nhà dị ứng tôm là cả mâm phải tránh. An toàn = ưu tiên cao nhất | `hard_allergies` (hợp nhất) → mọi đường: Hôm nay, vòng quay, Măm, M11, tủ lạnh, Khám phá, thực đơn quán, mở món trực tiếp |
| 2 | **Nguyên liệu không thích** (rau mùi, hành, nội tạng, mắm tôm…) chọn **mềm** (xếp sau) hoặc **cứng** (ẩn) + quản lý "món đã ẩn" | **P0** | Samsung Food, Yummly, Mealime đều có; món Việt nhiều rau thơm/nội tạng gây "không ăn được" dù không dị ứng | `buildCandidates` (điểm −25 hoặc loại), `isDishSafeForUser` (cứng) |
| 3 | **Đồng ý từng mục đích + lịch sử đồng ý** (cá nhân hóa AI; vị trí GPS — dữ liệu nhạy cảm), không đánh dấu sẵn, rút lại bất kỳ lúc nào; ghi chú "dữ liệu sức khỏe" khi khai dị ứng; đồng ý của người được khai cho thành viên | **P0** | Bắt buộc theo Luật 91/NĐ 356; app đang có 1 công tắc và chữ "Nghị định 13" đã hết hiệu lực | AI: Măm nhớ/không nhớ (đã có); GPS: nút "Dùng vị trí hiện tại" chỉ chạy khi đã đồng ý, rút lại → bỏ tọa độ GPS đã lưu; lịch sử có trong Xuất dữ liệu |
| 4 | **Bếp của tôi**: thời gian nấu tối đa, trình độ nấu, dụng cụ có sẵn | **P1** | Yummly/Samsung (trình độ), Mealime/HelloFresh (≤20–30'); gợi ý "tự nấu" đang không biết người dùng có 15' hay 2 tiếng | Đường tự nấu trong `buildCandidates` (Hôm nay chế độ nấu, M11, tủ lạnh): quá thời gian / quá khó / cần dụng cụ không có → không đề xuất tự nấu (quán vẫn được) |
| 5 | **Địa chỉ đã lưu** Nhà / Công ty (+1 khác), đổi nhanh | **P1** | Grab, ShopeeFood, Swiggy, Zomato đều có; trưa ở công ty, tối ở nhà → bán kính quán khác nhau | Đổi `lat/lng` → quán gần, Hôm nay, thời tiết |
| 6 | **Mức hoàn thiện hồ sơ** (thanh %, bấm mục còn thiếu) | **P1** | Rẻ, dẫn người dùng khai đủ dị ứng/vị trí → gợi ý đúng hơn | Chỉ hiển thị (tính ở server `GET /me/completeness`) |
| 7 | **Đăng xuất mọi thiết bị khác** | **P1** | Chuẩn bảo mật (Google "Your devices"); token hiện sống 30 ngày, không thu hồi được | `authenticate` từ chối token cấp trước mốc |
| 8 | **Liên kết tài khoản**: hiện Google đã liên kết/chưa; Zalo/Apple "Sắp có" | **P1** | Grab có liên kết/bỏ liên kết; người dùng cần biết đăng nhập bằng gì | Chỉ hiển thị (`/auth/me` thêm `linked`) |
| 9 | Mục tiêu calo/ngày | P2 | Catalogue chỉ một phần món có calo; app không phải app đếm calo; dễ thành tư vấn y khoa | **Làm đợt 3** (PROFILE_AUDIT "Đợt 3") |
| 10 | Ngôn ngữ / đơn vị | P2 | App chỉ tiếng Việt, đơn vị mét; thêm công tắc khi chưa có bản dịch là bịa | (bỏ qua đợt 3: không có chuỗi tiếng Anh) |
| 11 | Danh sách phiên/thiết bị chi tiết (tên máy, giờ) | P2 | Cần bảng phiên (migration) — P1 #7 đã giải quyết rủi ro chính | **Làm đợt 3** (module_records, không migration) |
| 12 | Xóa có hạn chờ (vd 7 ngày để hủy) | P2 | Xóa ngay đã đáp ứng hạn 20 ngày của NĐ 356; thêm hạn chờ cần job nền | **Làm đợt 3** (14 ngày + job) |
| 13 | Thành tích/streak | P2 | Chỉ nên tính từ lịch sử thật; thống kê đã có | **Làm đợt 3** (chuỗi + món mới thử; huy hiệu ở M12-S02) |
| 14 | Giờ ăn thường lệ | — | Đã có ở M8-S04 (nhắc trưa/tối) | (có sẵn) |

## 5. Nguồn
1. Samsung Food — Managing Your Samsung Food Account (Diet, Avoidances, Dislikes, Nutrition, Household): https://support.samsungfood.com/hc/en-us/articles/18365212922644-Managing-Your-Samsung-Food-Account
2. Samsung Family Hub Meal Planner (nutrition goals, cooking skill level): https://www.samsung.com/us/support/answer/ANS10006833
3. Samsung Food launch (Personalize: cook time, skill level; connected oven): https://news.samsung.com/global/samsung-announces-global-launch-of-samsung-food-an-ai-powered-personalized-food-and-recipe-service
4. Yummly (Google Play — allergies excluded, diets): https://play.google.com/store/apps/details?hl=en_US&id=com.yummly.android
5. Yummly profile (skill level, adults/children, dislikes, cuisines): https://tjstaste.com/yummly · PCMag review: https://www.pcmag.com/reviews/yummly · Disliked ingredients: https://www.hardreset.info/devices/apps/apps-yummly-recipes-and-cooking-tools
6. Mealime — Choosing your dislikes / Preferences & Personalization (units): https://support.mealime.com/article/60-choose-your-dislikes · https://support.mealime.com/category/55-preferences-personalization
7. Mealime — Allergies & restrictions (10): https://support.mealime.com/article/59-choose-your-allergies-and-restrictions
8. Mealime — Personalization (calories, household size, prep time, budget): https://work.mealime.com/personalization
9. Mealime đóng cửa 21/10/2026 (Google Play "What's new"): https://play.google.com/store/apps/details?hl=en_US&id=com.mealime
10. MyFitnessPal — Customize nutritional goals: https://support.myfitnesspal.com/hc/en-us/articles/360032274432-Customize-your-nutritional-goals
11. MyFitnessPal — Login, Profile and Account Settings (units, language, delete, notifications); export; privacy: https://support.myfitnesspal.com/hc/en-us/categories/47232765329933-Login-Profile-and-Account-Settings · https://www.myfitnesspal.com/privacy-policy
12. Lose It! — Download your data; Reminders: https://loseit.zendesk.com/hc/en-us/articles/47497914864916-How-to-Download-Your-Data · https://help.loseit.com/hc/en-us/articles/39293338121115-Using-Reminders-in-Lose-It
13. Yazio — Reminders; dietary preference: https://help.yazio.com/hc/en-us/articles/4406890595601-Set-Up-Reminders-in-Yazio · https://help.yazio.com/hc/en-us/articles/360003550898
14. Yazio — multiple devices / account linking: https://help.yazio.com/hc/en-us/articles/33730846173201-How-can-I-use-my-Yazio-account-on-a-new-device
15. Google Account — See devices with account access: https://support.google.com/accounts/answer/3067630?hl=en
16. HelloFresh FAQ (preferences, number of people, quick cook, calorie smart, email preferences): https://www.hellofresh.co.uk/about/faq?categoryId=GB-FAQ-MyAccount&questionId=enGB-FAQ-item-OptOutMarketingEmails
17. Paprika — family accounts (5 thành viên): https://paprikaapp.zendesk.com/hc/en-us/articles/41906231216023-How-does-family-sharing-work
18. Cookpad VN — Hồ sơ / bếp cá nhân, FAQ: https://cookpad.com/vn/cong-dong · https://cookpad.com/vn/faq
19. Zomato Pure Veg Mode: https://www.thehindubusinessline.com/companies/zomato-addresses-dietary-preferences-with-launch-of-pure-veg-mode-and-pure-veg-fleet/article67968375.ece
20. Grab — Saved Places; delete account; marketing consent; link social accounts: https://www.grab.com/my/saved-places · https://help.grab.com/passenger/en-sg/115006119328 · https://help.grab.com/passenger/en-sg/115005943607 · https://help.grab.com/passenger/en-ph/115013147908
21. Shopee — địa chỉ nhận hàng; hủy tài khoản: https://help.shopee.vn/portal/4/article/79433 · https://help.shopee.vn/portal/4/article/79286
22. Swiggy — lưu địa chỉ Home/Work: https://blog.swiggy.com/food/a-beginners-guide-to-ordering-food-online/
23. Luật 91/2025/QH15 (CSDL quốc gia về pháp luật): https://vbpl.vn/van-ban/chi-tiet/luat-bao-ve-du-lieu-ca-nhan-so-91-2025-qh15--179252
24. Luật 91/2025 — Điều 4 quyền chủ thể: https://vbpl.vn/van-ban/chi-tiet/179252
25. Nghị định 356/2025 (Thư viện pháp luật): https://thuvienphapluat.vn/van-ban/Quyen-dan-su/Nghi-dinh-356-2025-ND-CP-huong-dan-Luat-Bao-ve-du-lieu-ca-nhan-687428.aspx
26. NĐ 356 — thời hạn, cấm đánh dấu sẵn (LexData): https://lexdata.vn/en/legal-documents/decree-356-2025-nd-cp · https://lexdata.vn/en/handbook/what-is-consent
27. Checklist bản ghi đồng ý (EYC): https://eyc.asia/vi-vn/resources/vietnam-personal-data-protection-law-2025/
28. NĐ 356 Điều 4 danh mục dữ liệu nhạy cảm (Công báo): https://congbaocdn.chinhphu.vn/180507251028987904/2026/1/17/356signed-1768638052103952849513.pdf
29. Luật 91 Điều 26 (sức khỏe): https://congluatviet.vn/van-ban/luat-bao-ve-du-lieu-ca-nhan-91-2025-qh15
30. Luật 91 Điều 38 (Công báo): https://congbaocdn.chinhphu.vn/CongBaoCP/VanBan/2025/6/45578/57730-1-2025971-97291-2025-qh15.pdf
31. NĐ 13/2023 hết hiệu lực 01/01/2026: https://tracuuluatviet.vn/luat/nghi-dinh-13-2023-nd-cp/dieu-9/

Không bịa: các ô "–" nghĩa là không thấy trong tài liệu đã đọc, không khẳng định app đó không có.
