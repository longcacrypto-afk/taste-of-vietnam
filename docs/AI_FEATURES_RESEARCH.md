# Nghiên cứu tính năng AI cho "Taste of Vietnam / Hôm nay ăn gì"

Ngày: 28/11/2026 · Loại: nghiên cứu (không đổi code) · Nhà cung cấp AI hiện tại: CometAPI (OpenAI-compatible, `https://api.cometapi.com/v1`).
Quy tắc nền giữ nguyên: **không thêm màn hình mới** (chỉ thêm nút/khối nhỏ trong màn có sẵn) · **lọc dị ứng vẫn là bộ lọc cứng, chạy bằng code** · **AI không bao giờ tự nghĩ ra quán, địa chỉ, giá** · **người dùng xác nhận danh sách AI nhận diện trước khi lưu**.

---

## 0. Tóm tắt nhanh

**Kết luận chính**
1. Hai ý tưởng của chủ app (chụp nguyên liệu → gợi ý món; chụp tủ lạnh → ước lượng tồn kho M18) **làm được ngay, rẻ, nhanh** với `gemini-2.5-flash-lite` (đang là model mặc định của Măm): thử thật 8 lần, JSON hợp lệ 8/8, độ trễ trung vị **2,5 s**, chi phí **≈ 0,0002 USD ≈ 6 đ/ảnh**. Nó nhận ra đúng bộ nguyên liệu chả cá Lã Vọng (thì là, hành chẻ, bún, lạc rang, rau thơm) và kê đúng 12–14 món trong ảnh tủ lạnh.
2. **Nên gộp (a) và (b) thành một luồng "Quét ảnh"**: ảnh → danh sách nguyên liệu → người dùng sửa/xác nhận → lưu M18 → **món gợi ý lấy từ catalogue bằng code** (M11-S03 / pipeline M3), không để AI tự bịa món. Trong thử nghiệm, AI tự gợi ý cả "Mì Ý sốt cà chua", "Ratatouille" cho ảnh tủ lạnh, nên phần gợi ý món phải lấy từ dữ liệu của app.
3. **Số lượng chỉ là ước lượng thô.** Đếm quả rời (cam, cà chua, cà rốt) lệch ±1–2; đồ đóng gói chỉ ra "1 hộp/1 gói"; khối lượng (g) gần như không đoán được. **Độ tự tin (confidence) của model không dùng được để tự duyệt**: Claude Haiku ghi 0,95 cho "ớt chuông cam 10 quả" trong khi đó là túi cà rốt baby.
4. **Calo từ ảnh món (M19) chỉ nên là khoảng, có ghi chú.** Nghiên cứu độc lập: app chụp ảnh tính calo thấp hơn thực tế khoảng 1/3 (NIH, 2026); LLM sai khoảng 36% (MAPE) và càng sai khi phần ăn lớn. Cách làm đúng: AI **chỉ nhận diện món + cỡ phần**, còn calo lấy từ bảng của Viện Dinh dưỡng / catalogue (ví dụ phở bò tái 431,7 kcal/suất).
5. Có đối thủ trùng định vị: **angihomnay.vn ("Ăn Gì Hôm Nay")** đã có AI gợi ý món Việt, cooking mode có giọng nói và tự nhân khẩu phần. Lợi thế khác biệt của mình là **tủ lạnh từ ảnh + quán thật ở Biên Hòa + an toàn dị ứng**.

**Thứ tự ưu tiên đề xuất** (chi tiết ở mục 5)

| # | Tính năng | Đặt ở đâu | Effort | Chi phí AI/lượt (ước tính) |
|---|---|---|---|---|
| 1 | Chụp nguyên liệu/tủ lạnh → danh sách sửa được → lưu M18 → món từ catalogue | M18-S01 (nút "📷 Quét ảnh"), M3-S04 (đính kèm ảnh) | M | ≈ 6 đ (flash-lite) |
| 2 | Gợi ý theo đồ sắp hết hạn / thừa ("nấu gì cho hết") | M18-S01, M11-S03, chip trong M3-S04 | S | 0 đ (code) + ≈ 3 đ nếu cần câu giải thích |
| 3 | Hỏi đáp khi nấu + thay thế nguyên liệu | Cooking mode M2, nút "Hỏi Măm" ở bước | S–M | ≈ 3–5 đ/câu hỏi |
| 4 | Giọng nói rảnh tay ("bước tiếp theo", "lặp lại", "hẹn giờ") | Cooking mode M2, mic trong M3-S04 | S (lệnh cố định chạy trên trình duyệt) / M (STT server) | 0 đ (Web Speech) / ≈ 60 đ/phút (STT server) |
| 5 | Ảnh món ăn → tên món + khoảng calo | M19-S01 ("Ghi bữa bằng ảnh") | S–M | ≈ 4 đ |
| 6 | Ảnh hóa đơn/bill chợ → thêm vào tủ | M18-S01 (cùng nút Quét ảnh, chế độ "Hóa đơn") | M | ≈ 8–12 đ |
| 7 | Thực đơn tuần AI trong ngân sách | M11-S01 (nút "Măm sắp giúp") | M | ≈ 12 đ/lần lập |
| 8 | Dịch menu từ ảnh | M16-S01 (nút "📷 Chụp menu") | M | ≈ 10 đ |
| 9+ | Đọc mã vạch bằng camera, hạn dùng mặc định, nhập công thức từ ảnh/link (M20), quét nhãn thành phần → cảnh báo dị ứng, kiểm duyệt nội dung M20 | xem mục 5.9 | S–M | thấp |

Quy đổi giả định 1 USD ≈ 26.000 đ; giá CometAPI = giá gốc × 0,8 (theo trang giá CometAPI). Cần đối chiếu lại trên dashboard CometAPI trước khi chốt ngân sách.

---

## 1. Điểm gắn trong app hiện có (đã đọc code, không sửa)

- **M18** (`src/modules/m18.js`): món trong tủ lưu ở `module_records` M18/`item` với `{ name, quantity, unit, compartment, expires_at, barcode }`; các ngăn `chill | freeze | door | vegetable`; danh sách đơn vị `quả, miếng, g, kg, ml, lít, hộp, chai, gói, lốc, bó, phần, túi, con, khay, cây`. Mã vạch hiện phải **gõ 13 số** (chưa có giải mã bằng camera).
- **M11** đọc tủ M18 để trừ khỏi danh sách đi chợ; **M11-S03 "Tủ lạnh có gì nấu nấy"** đã có, dùng `buildCandidates` (lọc dị ứng, món không thích, chế độ ăn, độ cay, ngân sách). Đây là nơi tự nhiên để trả gợi ý món sau khi quét ảnh.
- **Măm (M3-S04)**: intent schema đã có `detected_ingredients[]`; LLM **không bao giờ chọn món/quán**, chỉ phân tích ý định và viết lời; câu trả lời bị hậu kiểm (`validateReply`); có giới hạn lượt gọi (`LLM_RATE_PER_HOUR`), circuit breaker, che dữ liệu cá nhân (`redactPii`). Nên dùng lại đúng các hàng rào này cho mọi tính năng mới.
- **M19**: calo ăn trong ngày = calo của các món catalogue được đánh dấu "đã ăn"; BMR/TDEE từ hồ sơ người dùng nhập; chưa nối Health/Fit (sandbox).
- **M16**: dịch bằng từ điển viết tay, không dùng LLM; dòng không khớp trả "chưa dịch được". Hiện chỉ nhận chữ.
- **M20**: công thức cộng đồng (bảng `community_recipes`) + tip VietQR do người gửi tự xác nhận.
- Worktree `wt/recipes` (agent khác) đang làm `recipeScaler.js` và giá chợ; các tính năng ở mục 5.3/5.4 sẽ gắn vào cooking mode M2 đó.

---

## 2. Quét thị trường

### 2.1 App quốc tế

| App | Tính năng AI liên quan | Điểm hay | Giới hạn / ghi chú | Nguồn |
|---|---|---|---|---|
| **SuperCook** | Tìm công thức chỉ dùng đồ đang có; chọn từ danh sách 2.000+ nguyên liệu; nhập bằng giọng nói nhiều món một lần; lọc "thiếu 1 món" | Lọc chặt (chỉ món nấu được ngay), có ngưỡng "thiếu 1 nguyên liệu"; miễn phí, 4,8★/22K đánh giá | Nhập tay là chính, không có quét ảnh | https://apps.apple.com/us/app/supercook-recipe-by-ingredient/id1477747816 · https://www.thekitchn.com/web-resource-supercook-55014 |
| **Samsung Food (trước là Whisk)** | Food+ (~7 USD/tháng): Vision AI nhận nguyên liệu từ ảnh chụp bằng điện thoại → Food List dùng chung với tủ Family Hub; gợi ý món từ đồ đang có; meal plan theo mục tiêu dinh dưỡng; hạn dùng **nhập tay** rồi app nhắc | Một danh sách đồ ăn cho cả nhà, gắn meal plan + đi chợ | Phải trả phí; hạn dùng vẫn nhập tay | https://www.theverge.com/2024/8/31/24231740/samsung-food-plus-vision-ai-food-list-management-ifa-2024 · https://news.samsung.com/global/upgraded-samsung-food-raises-the-bar-for-food-experiences-at-ifa-2024 · https://www.gadgetguy.com.au/samsung-food-plus-app-subscription-ifa-2024/ |
| **Samsung Family Hub – AI Vision Inside** | Camera trong tủ tự chụp lúc cho đồ vào/lấy ra | Tự động hoàn toàn | Bản 2024 chỉ nhận **33 loại** đồ tươi (học từ ~1 triệu ảnh); trước Gemini giới hạn 37 đồ tươi + 50 đồ đóng gói; bản dùng Gemini (CES 2026) đọc được cả nhãn viết tay trên hộp. Bản cập nhật 2025 kèm **quảng cáo trên màn tủ** và bị chê | https://news.samsung.com/kr/삼성전자-ces-2024서-ai-기반-푸드-에코시스템-선보여 · https://www.samsung.com/au/refrigerators/family-hub/ · https://news.samsung.com/us/samsung-expands-ai-capabilities-bespoke-ai-family-hub-refrigerators-major-update/ · https://www.howtogeek.com/your-samsung-fridges-new-update-gives-you-ads-while-tracking-your-food/ |
| **LG InstaView / ThinQ** | Tủ có camera, nhận đồ ăn; CES 2026 có "Signature" trò chuyện gợi ý bữa tối | — | Cần phần cứng | https://www.theverge.com/2020/1/2/21046822/samsung-lg-smart-fridge-family-hub-instaview-thinq-ai-ces-2020 · https://www.bttr.reviews/lgs-signature-fridge-ces2026/ |
| **Yummly** | Từng là nền tảng gợi ý công thức lớn (Whirlpool) | — | **Đóng cửa 20/12/2024**, không cho xuất dữ liệu → bài học: cho người dùng xuất công thức/tủ lạnh (app mình đã có `/me/export`) | https://www.plantoeat.com/blog/2024/12/yummly-is-closing-discover-the-best-meal-planning-alternative/ · https://www.pann-app.com/blog/what-happened-to-yummly |
| **Cooklist** | Kéo đồ đã mua từ thẻ thành viên siêu thị → pantry → món nấu được; meal plan tự ra danh sách đi chợ | Tồn kho tự động, ít thao tác nhất (khi có thẻ thành viên) | Phụ thuộc chuỗi siêu thị Mỹ | https://cooklist.com/cooklist-app · https://www.pantrypersona.com/blog/best-pantry-inventory-apps-2026 |
| **KitchenPal** | Chụp ảnh đồ ăn hoặc hóa đơn; mã vạch; **tự ước lượng hạn dùng theo loại đồ và nơi cất**; nhắc trước khi hết hạn | Hạn dùng mặc định là ý rất đáng học | Gói 3,99 USD/tháng | https://kitchenpal.ai/features/pantry-inventory · https://kitchenpalapp.com/en/pantry-inventory-tracker.html |
| **NoWaste** | Mã vạch, ảnh, hóa đơn; danh sách theo nơi cất (tủ mát/đông/kho); chia sẻ cả nhà; nhắc hạn | Tổ chức theo ngăn (giống M18) | — | https://www.nowasteapp.com/home/ |
| **ChefGPT (PantryChef)** | Chọn nguyên liệu + bữa + **dụng cụ có** (bếp, lò, nồi chiên…) + thời gian → AI tạo công thức | Lọc theo dụng cụ là ý hay cho bếp Việt (nồi cơm điện, nồi chiên không dầu) | Công thức do AI tạo, không kiểm chứng | https://www.chefgpt.xyz/features/pantryChef |
| **DishGen** | Tạo công thức và meal plan bằng AI | — | Cùng rủi ro "công thức bịa" | https://www.dishgen.com/ |
| **Plant Jammer** | AI ghép vị (flavour-mapping) để tạo công thức từ đồ thừa | Ghép vị có cấu trúc thay vì để LLM nói tự do | — | https://thespoon.tech/plantjammer-uses-ai-to-create-instant-flavor-mapped-recipes-for-home-cooks/ |
| **Cal AI** | Chụp ảnh → calo/macro | UX nhanh | App tự nhận "khoảng 80% chính xác" nhưng không công bố cách đo; NIH: thấp hơn thực tế trung bình **345 kcal/bữa** (bữa trung bình 918 kcal) | https://truecal.com/how-accurate-is-cal-ai · https://www.plate-snap.com/en/blog/is-cal-ai-accurate/ |
| **SnapCalorie** | Ảnh (+ độ sâu) → calo | Dùng cảm biến độ sâu để ước lượng thể tích | — | https://techcrunch.com/2023/06/26/snapcalorie-computer-vision-health-app-raises-3m/ |
| **MyFitnessPal Meal Scan** | Quét bữa ăn qua camera theo thời gian thực hoặc tải ảnh lên sau (Premium); người dùng sửa món/khẩu phần trước khi ghi | Mẫu UX "quét → sửa → ghi" | Chỉ cho gói Premium | https://blog.myfitnesspal.com/meal-scan/ · https://support.myfitnesspal.com/hc/en-us/articles/360045761612-How-to-use-the-Meal-Scanner |
| **goumi / Tamarin / CookingBuddy** | Nấu rảnh tay bằng giọng: "Next step", "Repeat that", "How long left?", "Set a timer", "I'm out of shallots" | Bộ lệnh giọng nói mẫu, dùng được ngay cho cooking mode | — | https://www.goumi.ai/ · https://jointamarin.com/ · https://www.cookingbuddy.ai/voice-guided-recipes |
| **Google Lens** | Chế độ Dining/Translate: chụp menu → dịch, làm nổi món phổ biến | Người dùng đã quen thao tác | Dịch chung chung, không biết dị ứng/khẩu vị | https://techcrunch.com/2019/05/28/google-rolls-out-dining-and-translation-filters-to-lens/ |

### 2.2 Việt Nam

| App/kênh | Liên quan | Nguồn |
|---|---|---|
| **angihomnay.vn – "Ăn Gì Hôm Nay"** | **Đối thủ trực tiếp, trùng tên và định vị**: AI gợi ý mỗi ngày 1 món theo khẩu vị, dị ứng, vùng miền, thời tiết; 248 món; cooking mode toàn màn hình có timer và **voice đọc to**; tự nhân khẩu phần (gia vị không tăng tuyến tính); sổ tay món đã nấu | https://angihomnay.vn/ |
| **Cookpad VN** | Tính năng "Nhập công thức" (lưu công thức từ nơi khác); "Thực đơn Premium" 3 món/ngày (mặn + canh + phụ) theo mùa, có ngày chay, có set tiệc cuối tuần | https://blog.cookpad.com/vn/recipe-import/ · https://blog.cookpad.com/vn/thuc-don-premium/ |
| **Bách Hóa Xanh** | "Hôm nay ăn gì?": chọn món rồi mua đủ nguyên liệu bằng 1 click (công thức gắn giỏ hàng) | https://www.bachhoaxanh.com/kinh-nghiem-hay/hom-nay-an-gi-goi-y-mon-ngon-mua-nguyen-lieu-1-cham-tai-bach-hoa-xanh-6593658 |
| **Điện Máy Xanh – Vào bếp** | Kho công thức lớn theo nhóm món, gợi ý mâm cơm "Tối nay ăn gì?" (nội dung biên tập, không thấy AI) | https://www.dienmayxanh.com/vao-bep · https://www.dienmayxanh.com/vao-bep/toi-nay-an-gi-goi-y-30-mam-com-hap-dan-ca-thang-khoi-lo-xem-24445 |
| **Grab** | Grab AI Assistant (dùng model OpenAI/Anthropic): hỏi gợi ý ăn uống; **tải ảnh, ghi âm, danh sách đi chợ** → Shopping Agent ra giỏ hàng | https://biz.navigator.com.vn/grab-ra-mat-tro-ly-ai-day-manh-ung-dung-ai-tren-khap-dong-nam-a/ |
| **ShopeeFood** | Knowledge Graph cá nhân hóa đề xuất, có tính đến văn hóa vùng miền và từ địa phương | https://vnexpress.net/shopeefood-thau-hieu-hanh-vi-dat-mon-cua-nguoi-dung-nho-ai-4770705.html |

Dữ liệu Việt để làm "sự thật" (ground truth): **Bảng thành phần thực phẩm Việt Nam** (Viện Dinh dưỡng, 2007, 526 thực phẩm, 86 chất dinh dưỡng – https://www.fao.org/fileadmin/templates/food_composition/documents/pdf/VTN_FCT_2007.pdf) và công cụ **Giá trị dinh dưỡng món ăn** của Viện Dinh dưỡng (https://viendinhduong.vn/en/cong-cu-va-tien-ich/nutritional-value-of-dishes). Ví dụ số liệu Viện Dinh dưỡng: phở bò tái 431,7 kcal, phở bò chín 448,5, sốt vang 483, phở bò xào 576,3 kcal/suất (https://dantri.com.vn/suc-khoe/loai-pho-bo-nao-de-gay-tang-can-nhat-20260324210656311.htm). Bộ ảnh món Việt để tự đánh giá: VietFood67 (https://www.kaggle.com/datasets/thomasnguyen6868/vietfood68), 30VNFoods (https://doi.org/10.1109/comnetsat53002.2021.9530774).

### 2.3 Bài học rút ra (UX, độ chính xác, riêng tư)

**Mẫu UX đang chạy tốt ở các app**
- **Quét → danh sách sửa được → xác nhận → lưu** (MyFitnessPal Meal Scan, Samsung Food, KitchenPal). Không app nghiêm túc nào lưu thẳng kết quả AI.
- Mỗi dòng: tên · số lượng ± · đơn vị · ngăn · hạn dùng mặc định; nút xóa nhanh; thêm dòng tay; gộp với món đã có ("Đã có Cà chua 3 quả → +6?").
- Đánh dấu độ chắc bằng **chữ/màu** ("chắc chắn" / "kiểm tra lại") theo **luật của mình** (vd. đồ không có trong từ điển nguyên liệu, đơn vị lạ, số lượng null), **không theo con số confidence của model** (xem 4.4).
- Lọc "thiếu tối đa 1 nguyên liệu" (SuperCook) + nhóm "nấu được ngay" / "thiếu 1–2 món".
- Hạn dùng **mặc định theo loại đồ** (KitchenPal), người dùng sửa được.
- Lệnh giọng nói ngắn, cố định trong cooking mode (goumi).

**Độ chính xác (nguồn độc lập)**
- NIH/NIDDK (abstract hội nghị NUTRITION 2026, chưa bình duyệt): 4 app MyFitnessPal, LoseIt!, Cal AI, Appediet trên 102 bữa có cân chính xác → **thấp hơn thực tế 250–345 kcal/bữa, thiếu ~30 g chất béo** (≈ 1/3). https://www.eurekalert.org/news-releases/1136415 · https://www.healio.com/news/primary-care/20260804/ai-photobased-calorietracking-tools-underestimate-them-by-33
- Fridolfsson và cộng sự (Curr Dev Nutr 2025, 52 ảnh chuẩn): ChatGPT-4o và Claude 3.5 Sonnet sai **~36% (MAPE)** về khối lượng và năng lượng, Gemini 1.5 Pro sai 64%; **càng thấp hơn thực tế khi phần ăn càng lớn**; nhận nhầm 1 món (falafel → thịt viên) làm macro lệch tới 360%. https://pmc.ncbi.nlm.nih.gov/articles/PMC12513282/
- Ước lượng khối lượng từ 1 ảnh khó chuyển sang tập ảnh khác; thang gram lệch theo từng món và theo khung ảnh. https://arxiv.org/abs/2610.29025
- An toàn: kế hoạch ăn do ChatGPT lập cho người dị ứng **không phải lúc nào cũng an toàn** (nghiên cứu Ba Lan, 2023) → giữ lọc dị ứng bằng code. https://www.foxnews.com/health/chatgpt-meal-planning-food-allergies-study-measured-robo-diet-safety-experts-warnings · LLM còn trả lời được câu hỏi nguy hiểm về an toàn thực phẩm (FoodGuardBench). https://arxiv.org/abs/2604.01444

**Riêng tư**
- Ảnh tủ lạnh/bếp là **ảnh trong nhà**: có thể dính mặt người, giấy tờ, tên trên hộp, và **EXIF GPS**. Luật Bảo vệ dữ liệu cá nhân **91/2025/QH15 có hiệu lực từ 01/01/2026** (thay Nghị định 13/2023, hướng dẫn bởi Nghị định 356/2025): quyền được biết, đồng ý, rút lại đồng ý, truy cập, sửa, xóa; **im lặng không được coi là đồng ý**. https://congbao.chinhphu.vn/van-ban/luat-so-91-2025-qh15-45578.htm · https://www.dlapiperdataprotection.com/guide.pdf?c=VN
- Việc cần làm: (1) dòng đồng ý rõ ràng lần đầu bấm "Quét ảnh" ("Ảnh được gửi tới nhà cung cấp AI để nhận diện và không được lưu"); (2) **resize ≤1024 px và encode lại trên máy người dùng** (canvas) để bỏ EXIF/GPS; (3) server **không lưu ảnh**, chỉ lưu danh sách đã xác nhận; (4) không gửi user id/tên/vị trí kèm ảnh; (5) log chỉ ghi số token/độ trễ (như Măm đang làm).
- Bài học Samsung: chèn quảng cáo vào tính năng tủ lạnh làm mất lòng tin → nếu có "Tài trợ" thì chỉ ở gợi ý quán (đã có nhãn), không đưa vào kết quả quét.

---

## 3. Thử nghiệm vision thực tế qua CometAPI (28/11/2026)

### 3.1 Cách làm
- Script: `work/aires/vision_test.py` (trong workspace project, ngoài repo); kết quả thô: `work/aires/results_r1.json`, `results_r2.json`.
- Ảnh (Wikimedia Commons, giấy phép mở, không có dữ liệu cá nhân), resize về tối đa 1024 px, gửi base64 qua `image_url`:
  1. **ingredients** – "Vietnamese ingredients.jpg" (CC BY-SA 2.0): thì là + hành chẻ, 2 đĩa bún, lạc rang, rau thơm (bộ chả cá Lã Vọng). https://commons.wikimedia.org/wiki/File:Vietnamese_ingredients.jpg
  2. **fridge_dark** – "Open refrigerator with food at night.jpg" (CC BY-SA 4.0): tủ mở, thiếu sáng, có cà chua, cam, cà rốt, nho, chanh, phô mai, hũ, lon, chai. https://commons.wikimedia.org/wiki/File:Open_refrigerator_with_food_at_night.jpg
  3. **fridge_drawer** – "Fruits and Vegetables in Refrigerator - 50837631333.jpg" (CC0): cà chua bi, cải bó xôi, cà rốt baby, sữa, 2 chai nước ép, cà tím, 2 bí ngòi, bông cải, chanh vàng/xanh, kiwi, bưởi/cam. https://commons.wikimedia.org/wiki/File:Fruits_and_Vegetables_in_Refrigerator_-_50837631333.jpg
  4. **dish_pho** – "Phở bò, Cầu Giấy, Hà Nội.jpg" (CC BY-SA 3.0). https://commons.wikimedia.org/wiki/File:Ph%E1%BB%9F_b%C3%B2,_C%E1%BA%A7u_Gi%E1%BA%A5y,_H%C3%A0_N%E1%BB%99i.jpg
- Prompt hệ thống tiếng Việt, ép JSON `{"items":[{name_vi,name_en,quantity|null,unit,confidence}], suggested_dishes_vi, notes_vi}`; "chỉ liệt kê thứ NHÌN THẤY"; món ăn: `{dish_vi, alternatives_vi, confidence, portion_desc_vi, kcal_low, kcal_high, ...}`. temperature 0,2.
- Lượt 1 (r1): 5 model, `max_tokens` 2048, không bật JSON mode. Lượt 2 (r2): 4 model Gemini, `response_format: {"type":"json_object"}`, `max_tokens` 4096.
- Chi phí = token trong `usage` × giá gốc × 0,8 (CometAPI). Giá gốc/1M token (vào/ra): 2.5-flash-lite 0,10/0,40; 2.5-flash 0,30/2,50; 3.1-flash-lite-preview 0,25/1,50; 3-flash-preview 0,50/3,00; gpt-4o-mini 0,15/0,60; claude-haiku-4-5 1,00/5,00 (https://ai.google.dev/gemini-api/docs/pricing · https://www.cometapi.com/pricing/ · https://www.cometapi.com/models/google/gemini-3-1-flash-lite-preview/ · https://tokengauge.dev/models). Token "ra" của model có suy luận (thinking) **tính cả reasoning tokens**.

### 3.2 Kết quả: tốc độ, chi phí, JSON

| Model | Số lượt | Độ trễ trung vị (min–max) | Token vào TB | Token ra TB (trong đó suy luận) | **Chi phí TB/ảnh** | JSON hợp lệ |
|---|---|---|---|---|---|---|
| **gemini-2.5-flash-lite** | 8 | **2,5 s** (1,6–18,4*) | 1.240 | 378 (0) | **0,00022 USD ≈ 6 đ** (tối đa 9 đ) | **8/8** |
| gemini-3.1-flash-lite-preview | 4 | 2,8 s (2,2–3,6) | 1.239 | 460 (0) | 0,00080 USD ≈ 21 đ | 4/4 |
| gpt-4o-mini | 4 | 4,1 s (3,9–8,5) | **25.656**** | 268 (0) | 0,00321 USD ≈ 83 đ | 4/4 |
| claude-haiku-4-5 | 4 | 7,8 s (4,9–8,2) | 1.674 | 607 (0) | 0,00377 USD ≈ 98 đ | 4/4 |
| gemini-2.5-flash | 8 | 9,0 s (3,8–13,0) | 1.241 | 706 (359) | 0,00171 USD ≈ 44 đ | **5/8***** |
| gemini-3-flash-preview | 8 | 14,3 s (8,3–28,0) | 1.240 | 1.226 (799) | 0,00344 USD ≈ 89 đ | 7/8 (1 lần bị cắt vì hết max_tokens) |

\* Lần gọi đầu 18,4 s (khởi động nguội); các lần còn lại 1,6–5,8 s → nên đặt timeout ~15 s + 1 lần thử lại.
\** gpt-4o-mini tính ~25.600 token vào cho 1 ảnh 1024 px (ảnh với model này bị tính nhiều token) → đắt gấp ~15 lần flash-lite dù giá/token thấp.
\*** Qua CometAPI, gemini-2.5-flash nhiều lần trả JSON bị **chèn ký tự xuống dòng giữa chuỗi** (`"Grape\nfruit"`, `"\neggs"`) nên `JSON.parse` lỗi, kể cả khi bật `json_object`. flash-lite không gặp lỗi này (0/8). Cách phòng: bỏ mọi ký tự `\n`/`\r` thô trước khi parse (JSON hợp lệ không bao giờ có xuống dòng thô bên trong chuỗi) + kiểm schema như `validateLlmIntent`.

### 3.3 Kết quả: chất lượng (đối chiếu với ảnh gốc)

| Ảnh | flash-lite 2.5 | flash-lite 3.1 | 2.5-flash | 3-flash | gpt-4o-mini | haiku-4.5 |
|---|---|---|---|---|---|---|
| **ingredients** (5 thứ chính + nhận ra bộ chả cá) | ✅ 5/5, gợi ý **Chả cá Lã Vọng** (2/2 lượt) | ✅ 5/5, Chả cá Lã Vọng | ✅ 5/5, Chả cá Lã Vọng | ✅ 5/5, Chả cá Lã Vọng | ⚠️ thiếu thì là; gợi ý sai (bún thang, bún bò Huế) | ❌ thấy "giá sống", "bánh tráng" không có trong ảnh |
| **fridge_dark** (tủ thiếu sáng) | ✅ 10–12 thứ, đếm gần đúng (cà chua 8, cam 5, cà rốt 7) | ✅ 10 thứ | ✅ 9–11 thứ | ✅ 11–12 thứ | ⚠️ 8 thứ, nhầm lon thành "hộp sữa", bỏ sót trứng/phô mai | ❌ bịa "ớt chuông", "rau cải"; bỏ sót nho, phô mai |
| **fridge_drawer** (nhiều đồ đóng gói) | ✅ 12–14 thứ đúng | ✅ 10 thứ đúng | ✅ 13 thứ (1 lượt hỏng JSON) | ✅ 13 thứ (1 lượt bị cắt) | ⚠️ 8 thứ, bỏ sót cà chua bi, sữa, nước ép | ❌ cà rốt baby → "ớt chuông cam 10 quả" (confidence 0,95), cà chua bi → "dâu tây" |
| **dish_pho** (Viện DD: 431–449 kcal/suất) | ✅ Phở bò, 400–550 kcal | ✅ Phở bò, 400–550 | ✅ Phở bò, 450–600 | ✅ Phở bò, 400–600 | ⚠️ "Phở" (không chắc bò/gà), 400–600 | ⚠️ "Phở" gà hoặc bò, **280–350 kcal (quá thấp)** |

Nhận xét chung:
- **Tên nguyên liệu Việt** (thì là, hành hoa, lạc rang, bún tươi) với Gemini tốt. Rau thơm chỉ ra "rau thơm" chung chung, không phân biệt húng/kinh giới/ngò → cần ô sửa nhanh.
- **Số lượng**: đếm quả rời lệch ±1–2; đồ đóng gói chỉ ra "1 hộp/1 gói"; rau lá/bún thì `null` hoặc "1 đĩa". Không model nào ước lượng gram đáng tin → UI nên hỏi kiểu "còn nhiều / vừa / ít" cho rau thịt, và số đếm cho quả/chai/lon.
- **Món gợi ý do AI tự nghĩ** ra kiểu Tây (Mì Ý, Ratatouille, nước ép) khi tủ toàn đồ Tây → khẳng định việc **phải lấy món từ catalogue** (M11-S03) chứ không lấy `suggested_dishes_vi` của model.
- **Confidence không hiệu chỉnh**: model nào cũng ghi 0,8–0,95, kể cả khi sai.

### 3.4 Chọn model
- **Mặc định cho mọi tính năng ảnh: `gemini-2.5-flash-lite`** – rẻ nhất, nhanh nhất, JSON ổn định, chất lượng ngang các model đắt hơn trên 4 ảnh thử. Không cần đổi nhà cung cấp hay key.
- **Dự phòng/nâng cấp: `gemini-3.1-flash-lite-preview`** (~3,6 lần đắt hơn, vẫn ~3 s) cho ảnh khó (hóa đơn mờ, menu dày chữ) hoặc khi lượt đầu trả ít món / JSON lỗi.
- **Không dùng** cho luồng tương tác: gemini-3-flash-preview / 2.5-flash (8–28 s, tốn token suy luận, JSON qua CometAPI dễ hỏng), claude-haiku-4-5 (sai nhiều trên ảnh), gpt-4o-mini (25k token/ảnh).
- Chưa thử: ảnh hóa đơn Việt, menu Việt chụp thật (Commons không có ảnh mở phù hợp), ảnh điện thoại thật trong bếp Việt. Nên làm bộ 30–50 ảnh nội bộ (tự chụp, không có người) trước khi bật cho người dùng (mục 6).

---

## 4. Kiến trúc chung cho mọi tính năng ảnh (dùng chung một lần)

```
[Màn có sẵn] nút 📷 ─► chọn/chụp ảnh ─► client: resize ≤1024px, encode lại JPEG (bỏ EXIF/GPS)
   ─► POST /api/v1/vision/scan {mode: 'ingredients'|'fridge'|'receipt'|'dish'|'menu', image_b64}
   server: kiểm kích thước/định dạng · rate limit (dùng chung LLM_RATE_PER_HOUR) · không lưu ảnh
   ─► LLM (flash-lite, system prompt cố định theo mode, JSON mode, timeout 15s, thử lại 1 lần)
   ─► làm sạch (bỏ \n thô) ─► kiểm schema, cắt ≤30 dòng, kẹp số lượng 0..99
   ─► CHUẨN HÓA bằng code: map tên → từ điển nguyên liệu catalogue (removeVietnameseTones + bí danh:
      "rau bina" = "cải bó xôi", "lạc" = "đậu phộng"), map unit → UNITS của M18, gán ngăn mặc định,
      hạn dùng mặc định theo loại đồ; dòng không map được → cờ "kiểm tra lại"
   ─► trả {items[], unmapped[], ai_source, usage}  (không trả lời văn tự do)
[Màn có sẵn] danh sách sửa được (sửa tên/số/đơn vị/ngăn/hạn, xóa, thêm) ─► người dùng bấm "Lưu vào tủ"
   ─► POST M18 items (như nhập tay; gộp với món trùng tên) ─► M11-S03/buildCandidates ra món
```

Quy tắc bắt buộc:
- **Dị ứng**: sau khi lưu, món gợi ý vẫn đi qua `buildCandidates`/`isDishSafeForUser`. Thêm một bước nữa: nếu ảnh có nguyên liệu trùng `hard_allergies` của người dùng (vd. tôm) thì hiện cảnh báo trên dòng đó, **không tự bỏ dòng**.
- **Không bịa**: endpoint quét không trả tên quán, giá, địa chỉ; `suggested_dishes_vi` của model bị bỏ. Măm chỉ được nói về món catalogue mà pipeline đã chọn (dùng lại `validateReply`).
- **Không lưu khi chưa xác nhận**: lỗi hoặc hết hạn mức → hiện "Măm chưa đọc được ảnh, anh/chị nhập tay giúp nhé" và mở form nhập tay sẵn có (giống cơ chế "chế độ offline" của Măm).
- **Xuất/xóa dữ liệu**: các dòng tủ lạnh đã có trong `/me/export` và xóa theo tài khoản; ảnh không lưu nên không có gì để xóa thêm.

---

## 5. Đề xuất tính năng chi tiết (theo thứ tự ưu tiên)

### 5.1 ⭐ Chụp nguyên liệu / tủ lạnh → tồn kho M18 → gợi ý món (ý tưởng a + b của chủ app)
- **Người dùng làm gì**: trong M18-S01 bấm "📷 Quét ảnh" (2 chế độ: *Nguyên liệu trên bàn* / *Trong tủ lạnh*), chụp 1–3 ảnh (mỗi ngăn 1 ảnh), sửa danh sách, bấm "Lưu vào tủ". Hoặc trong chat Măm (M3-S04) bấm 📎 gửi ảnh + "nấu gì với mấy thứ này?".
- **AI làm gì**: liệt kê thứ nhìn thấy, đếm thô, đơn vị. Không chọn món.
- **Code làm gì**: chuẩn hóa tên/đơn vị, gán ngăn (`vegetable` cho rau củ, `door` cho chai lọ…), hạn dùng mặc định, gộp trùng; rồi gọi M11-S03 / `buildCandidates` (mode `cook`) với `detected_ingredients` → 3 món "nấu được ngay" + "thiếu 1–2 nguyên liệu" (kiểu SuperCook). Chế độ *Nguyên liệu trên bàn* có thể **không lưu tủ**, chỉ ra món ngay.
- **Hướng dẫn nấu**: món chọn xong mở công thức M2 có sẵn (portion scaler + cooking mode), không để AI viết công thức mới.
- **Màn hình**: M18-S01 (nút + danh sách xác nhận dạng bottom sheet trong màn đó), M3-S04 (nút đính kèm), M11-S03 (khối kết quả đã có).
- **Model / chi phí**: gemini-2.5-flash-lite, ≈ 6 đ/ảnh; 3 ảnh/lần quét ≈ 18 đ. Giới hạn đề xuất: 10 ảnh/người/ngày.
- **Effort**: M (endpoint vision dùng chung + bảng bí danh nguyên liệu + UI xác nhận + nối M11-S03).
- **Rủi ro**: nhận nhầm rau thơm, đồ trong hộp kín, đồ bị che; ảnh tối. Phòng: danh sách luôn sửa được, chụp nhiều ngăn, nhắc "bật đèn tủ, chụp thẳng". Ảnh có người → cảnh báo nhẹ, vẫn không lưu ảnh.

### 5.2 Gợi ý theo đồ sắp hết hạn / đồ thừa
- **Người dùng**: thấy khối "Sắp hết hạn: 3 món → Nấu gì cho hết?" ở M18-S01; hoặc chip trong M3-S04 "Dùng đồ trong tủ".
- **Code**: M18 đã có `SOON_MS = 48h`; xếp hạng món catalogue theo số nguyên liệu sắp hết hạn được dùng (cộng điểm trong ranking, không phải lọc cứng). AI chỉ viết 1 câu giải thích từ đúng các trường của món (như LLM #2 của Măm).
- **Trạng thái (2026-11-30, backlog-1)**: ĐÃ LÀM bằng code, không LLM — khối "⏰ Sắp hết hạn – nấu ngay" trong M18-S01 (app + desktop). `GET /api/v1/fridge/inventory` trả `use_soon` { threshold_days: 2, expiring[], items[] }: đồ trong tủ còn hạn ≤ 48 giờ → món catalogue nấu được (cổng chung `buildCandidates` mode cook: dị ứng lọc cứng, chế độ ăn, an toàn, không đồ uống, có công thức), xếp theo số đồ sắp hết hạn dùng được → số đồ trong tủ dùng được → ít nguyên liệu thiếu → thời gian. Nút "Xem món" (M2-S04) và "Nấu ngay · công thức" (M2-S06). "Nấu Ngay" ở cảnh báo 48h mở món đứng đầu. `/fridge/suggestions` nay cũng bỏ đồ uống và món sai chế độ ăn. Chưa có câu giải thích AI, chưa có chip M3-S04.
- **Thêm**: "đồ thừa đã nấu" (cơm nguội, thịt kho còn) → loại M18 `phần`, hạn mặc định 1–2 ngày (USDA FSIS: đồ thừa giữ trong tủ mát 3–4 ngày, để ngoài nhiệt độ phòng quá 2 giờ thì bỏ – https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/leftovers-and-food-safety; đề xuất mặc định 1–2 ngày cho thận trọng hơn, cần chủ app chốt).
- **Chi phí**: 0 đ (code) + ≈ 3 đ nếu cần câu văn. **Effort**: S. **Rủi ro**: hạn dùng mặc định sai → luôn ghi "ước tính", người dùng sửa được; không đưa lời khuyên "còn ăn được" cho đồ quá hạn.

### 5.3 Hỏi đáp từng bước khi nấu + thay thế nguyên liệu
- **Người dùng**: trong cooking mode M2, ở mỗi bước có nút "Hỏi Măm" (gõ hoặc nói): "không có nước mắm thì sao?", "lửa to hay nhỏ?", "thay thì là bằng gì?".
- **AI**: trả lời ngắn (≤3 câu) **chỉ dựa trên công thức hiện tại** (gửi kèm tên món, danh sách nguyên liệu, bước hiện tại, khẩu phần đã scale). Thay thế nguyên liệu: ưu tiên **bảng thay thế viết tay** (vd. nước mắm ↔ muối + chút đường; thì là ↔ không có thay tương đương, nên bỏ) – AI chỉ dùng khi bảng không có, có nhãn "Măm gợi ý".
- **Quy tắc an toàn**: (1) thứ thay thế **phải qua lọc dị ứng bằng code** – nếu là tôm/đậu phộng/hải sản… thuộc `hard_allergies` thì loại trước khi hiện; (2) câu hỏi về an toàn thực phẩm (nhiệt độ thịt, để qua đêm, đồ hộp phồng, cho trẻ nhỏ ăn mật ong…) → trả lời theo **mẫu soạn sẵn** thận trọng, không để LLM tự do; (3) không đổi định lượng – định lượng do scaler.
- **Model / chi phí**: flash-lite, ~1.000 token vào + 200 ra ≈ 3–5 đ/câu. **Effort**: S–M. **Rủi ro**: lời khuyên sai về an toàn thực phẩm (FoodGuardBench cho thấy LLM dễ bị dẫn dắt) → có mẫu cố định + từ chối các chủ đề ngoài nấu ăn (`off_topic` đã có).

### 5.4 Giọng nói rảnh tay (cooking mode + chat)
- **Người dùng**: bấm 🎤 một lần trong cooking mode; nói "bước tiếp theo", "quay lại", "đọc lại", "hẹn giờ 10 phút", "còn bao lâu", "nguyên liệu bước này". Trong M3-S04 giữ mic để nói thay vì gõ.
- **Cách làm (2 tầng)**:
  1. **Lệnh cố định chạy trên trình duyệt**: Web Speech API (`SpeechRecognition`, `lang='vi-VN'`) → so khớp bằng code với danh sách lệnh (bỏ dấu, chấp nhận biến thể "tiếp", "bước sau", "next"); đọc to bằng `speechSynthesis` giọng vi-VN nếu máy có. Không tốn token. Lưu ý: mức hỗ trợ khác nhau giữa trình duyệt (Chrome có thể gửi âm thanh lên máy chủ Google; iOS Safari cần thử thực tế) → phải có nút bấm to làm phương án dự phòng.
  2. **Câu hỏi tự do** ("thịt này ướp bao lâu?") → STT server `gpt-4o-mini-transcribe` (có trên CometAPI; giá gốc khoảng 0,003 USD/phút theo bảng giá OpenAI, **cần xác nhận trên CometAPI**) ≈ 60 đ/phút → đưa vào 5.3.
- **Màn hình**: cooking mode M2 (nút mic + chỉ báo "đang nghe"), M3-S04. **Effort**: S (tầng 1) / M (tầng 2). **Rủi ro**: bếp ồn, quạt hút; luôn có thao tác tay; không bật mic khi chưa được cho phép; không lưu âm thanh.
- Ghi chú cạnh tranh: angihomnay.vn đã có "voice mode đọc to" → tầng 1 gần như là tính năng bắt buộc phải có.

### 5.5 Ảnh món ăn → nhận diện món + khoảng calo (M19)
- **Người dùng**: M19-S01 "Ghi bữa bằng ảnh" → chụp → Măm đề xuất "Phở bò (tái/chín?) · 1 tô vừa" → người dùng chọn đúng món + cỡ phần (nhỏ/vừa/lớn) → lưu như "đã ăn".
- **AI**: chỉ trả `dish_vi`, 2–3 phương án, cỡ phần. **Calo lấy từ catalogue/bảng Viện Dinh dưỡng** × hệ số cỡ phần (0,7/1,0/1,4), hiển thị **khoảng** (vd. 430–600 kcal) và dòng "ảnh thường tính thiếu, nhất là món nhiều dầu mỡ". Món không có trong catalogue → cho chọn món gần nhất hoặc nhập tay; không dùng kcal do AI tự đoán làm số chính (Haiku đoán phở 280–350 kcal, thấp hơn số của Viện Dinh dưỡng ~25%).
- **Liên kết**: món đã ghi đi vào cooldown 72 h "đã ăn" của gợi ý và TDEE M19.
- **Model / chi phí**: flash-lite ≈ 4 đ/ảnh. **Effort**: S–M. **Rủi ro**: người ăn kiêng/tiểu đường tin số → ghi rõ "ước tính, không thay tư vấn y tế"; không đưa lời khuyên y khoa; GI hiện là demo.

### 5.6 Ảnh hóa đơn / bill chợ → thêm vào tủ
- **Người dùng**: trong nút "📷 Quét ảnh" của M18-S01 chọn "Hóa đơn" → chụp bill siêu thị (in nhiệt) hoặc tờ ghi chép đi chợ.
- **AI**: đọc từng dòng → `{tên hàng, số lượng, đơn vị, khối lượng nếu in trên bill}`; bỏ qua đồ không phải thực phẩm (giấy vệ sinh, nước rửa chén). **Không lưu giá** vào tủ (giá trên bill là của người dùng, không dùng làm "giá chợ" của app nếu chưa có quyết định riêng).
- **Code**: map tên viết tắt của bill ("THIT HEO XAY 500G") qua bảng bí danh + bỏ dấu → món M18; hạn dùng mặc định theo loại; người dùng xác nhận.
- **Model / chi phí**: flash-lite ≈ 8–12 đ (bill dài nhiều token ra hơn); bill mờ → thử lại bằng 3.1-flash-lite. **Effort**: M. **Rủi ro**: chưa thử với bill Việt; chữ viết tay ở chợ kém chính xác; bill có tên cửa hàng/mã thẻ thành viên → không lưu ảnh, không lưu phần đầu/cuối bill.

### 5.7 Thực đơn tuần AI trong ngân sách (M11)
- **Người dùng**: M11-S01 bấm "Măm sắp giúp" + một câu ("4 người, 600k/tuần, ít dầu mỡ, tối thứ 7 đãi khách") .
- **Cách làm**: LLM #1 (như Măm) chỉ chuyển câu thành ràng buộc (số người, ngân sách, chế độ, ngày đặc biệt). **Code** lấy tập món hợp lệ từ `buildCandidates` (dị ứng, không thích, độ cay, ngân sách/phần) và **ưu tiên đồ trong tủ M18**. LLM #2 chỉ được **xếp các ID món hợp lệ** vào 7 ngày theo mẫu bữa Việt (mặn + canh + rau, giống Thực đơn Premium của Cookpad) và trả JSON ID; code kiểm lại: ID có trong tập, không trùng món trong 72 h, **tổng tiền ≤ ngân sách** (tính bằng code từ giá của app), rồi mới hiện. Sai → xếp lại bằng thuật toán tham lam hiện có.
- **Model / chi phí**: flash-lite; ~4.000 token vào (danh sách ứng viên rút gọn) + 500 ra ≈ 12 đ/lần. **Effort**: M. **Rủi ro**: LLM chọn ID ngoài tập → đã chặn bằng kiểm tra; giá nguyên liệu là demo/ước tính → ghi "giá tham khảo".

### 5.8 Dịch menu từ ảnh (M16)
- **Người dùng** (du khách): M16-S01 bấm "📷 Chụp menu" thay vì gõ.
- **Cách làm**: AI đọc chữ (OCR) → danh sách dòng `{tên món tiếng Việt, giá in trên menu}`. **Mỗi dòng đi qua bộ dịch M16 hiện có trước** (khớp catalogue → bản dịch viết tay + nhãn dị ứng của catalogue). Chỉ dòng "chưa dịch được" mới gửi LLM dịch, gắn nhãn "Bản dịch AI – có thể chưa chuẩn", và **không gắn thông tin dị ứng cho dòng do AI dịch** (ghi "hãy hỏi quán"). Giá: hiện **đúng con số đọc từ ảnh**, ghi "theo menu", không tự đổi tiền hay suy đoán.
- **Model / chi phí**: flash-lite ≈ 10 đ/ảnh menu (nhiều chữ ra). **Effort**: M. **Rủi ro**: OCR sai chữ có dấu → hiện kèm tên tiếng Việt gốc để du khách chỉ cho nhân viên (thẻ gọi món M16-S02 đã có); file log M16 chỉ ghi số đếm như hiện nay.

### 5.9 Các tính năng khác đáng làm (tìm thêm khi nghiên cứu)
| Tính năng | Vì sao | Đặt ở đâu | Effort | Chi phí |
|---|---|---|---|---|
| **Đọc mã vạch bằng camera** (BarcodeDetector API, dự phòng thư viện ZXing) | Lấp lỗ hổng hiện tại của M18 (phải gõ 13 số); không cần AI | M18-S02 | S | 0 đ |
| **Hạn dùng mặc định theo loại đồ + ngăn** (bảng viết tay; AI chỉ map món lạ → nhóm) | KitchenPal làm vậy; hạn dùng là thứ người dùng lười nhập nhất | M18-S01 | S | ≈0 |
| **Quét nhãn thành phần trên bao bì → cảnh báo dị ứng** | Đọc chữ bằng AI, **so khớp bằng code** với từ điển chất gây dị ứng (tôm, cua, đậu phộng, sữa, gluten, trứng, mè…) theo `hard_allergies`. Giá trị an toàn cao, nhưng chỉ là "hỗ trợ", luôn kèm "kiểm tra lại nhãn" | M18-S02 (sau khi quét mã vạch), M19 | M | ≈ 6 đ |
| **Nhập công thức từ ảnh/chữ/link cho M20** (giống "Nhập công thức" của Cookpad) | Người dùng chụp công thức giấy/ảnh chụp màn hình → AI tách nguyên liệu + bước theo schema → tác giả sửa rồi đăng; giúp kho M20 lớn nhanh | M20-S01 (nút "Nhập từ ảnh") | M | ≈ 8 đ |
| **Kiểm duyệt nội dung M20 bằng AI** | Gắn cờ công thức có thao tác nguy hiểm (đồ sống cho trẻ/bà bầu, bảo quản sai) hoặc spam/quảng cáo → vào hàng chờ M9 duyệt tay; AI không tự gỡ bài | M20 → M9 | S | ≈ 3 đ/bài |
| **Danh sách đi chợ gộp thông minh** | AI chỉ chuẩn hóa tên ("2 bó hành lá" + "hành lá 50g") khi gộp; định lượng bằng code | M11-S02 | S | ≈ 3 đ |
| **Lọc theo dụng cụ bếp** (nồi cơm điện, nồi chiên không dầu, không lò) | ChefGPT có; rất hợp bếp nhà/phòng trọ ở VN; là tag của catalogue, không cần AI | M3-S04 bộ lọc, M11 | S | 0 đ |

Không khuyến nghị: để AI **tự viết công thức mới** hoặc "chụp biển hiệu → thông tin quán" (trái quy tắc không bịa quán/giá; quán chỉ lấy từ dữ liệu đã xác minh M4/M9).

---

## 6. Lộ trình gợi ý và việc cần trước khi bật

1. **Bộ ảnh đánh giá nội bộ** (30–50 ảnh tự chụp trong bếp/tủ Việt, không có người; 10 bill siêu thị; 10 menu quán Biên Hòa có phép chụp) + script chấm điểm (đã có khung ở `work/aires/vision_test.py`). Mục tiêu: nhận đúng ≥85% món chính, không bịa ≥95%.
2. Làm **endpoint vision dùng chung** + **bảng bí danh nguyên liệu** (từ catalogue 106 món + nguyên liệu công thức M2) → 5.1 → 5.2.
3. Cooking mode: 5.4 tầng 1 (lệnh giọng nói trên trình duyệt) + 5.3.
4. 5.5 (M19) dùng bảng calo Viện Dinh dưỡng/catalogue.
5. 5.6, 5.7, 5.8, rồi các mục ở 5.9.

Ước tính chi phí vận hành (giả định 1.000 người dùng hoạt động, mỗi người/ngày 2 ảnh + 5 câu hỏi): ≈ 2 × 6 đ + 5 × 4 đ ≈ 32 đ/người/ngày → ≈ 32.000 đ/ngày ≈ 1 triệu đ/tháng với flash-lite. (Ước tính thô, cần đo lại theo token thật.)

## 7. Câu hỏi để chủ app quyết định
1. Ảnh có được **lưu** (để cải thiện chất lượng) hay **không bao giờ lưu**? (Đề xuất: không lưu; nếu muốn lưu phải có đồng ý riêng, rút lại được.)
2. Hạn dùng mặc định cho đồ thừa đã nấu: 1 hay 2 ngày?
3. Có lưu giá trên hóa đơn của người dùng để làm "giá tham khảo" không? (Đề xuất: không, trừ khi có chương trình đóng góp riêng.)
4. Giới hạn số lần quét ảnh/ngày cho tài khoản miễn phí (đề xuất 10).

## 8. Nguồn chính
- Samsung Food Vision AI / Food+: https://www.theverge.com/2024/8/31/24231740/samsung-food-plus-vision-ai-food-list-management-ifa-2024 · https://news.samsung.com/global/upgraded-samsung-food-raises-the-bar-for-food-experiences-at-ifa-2024 · https://support.samsungfood.com/hc/en-us/articles/22549801831060-AI-use-within-Samsung-Food-Unveiling-the-AI-Magic-Inside-Your-Recipe-App
- Samsung AI Vision Inside: https://www.samsung.com/au/refrigerators/family-hub/ · https://news.samsung.com/us/samsung-expands-ai-capabilities-bespoke-ai-family-hub-refrigerators-major-update/ · https://www.howtogeek.com/your-samsung-fridges-new-update-gives-you-ads-while-tracking-your-food/
- SuperCook: https://apps.apple.com/us/app/supercook-recipe-by-ingredient/id1477747816 · Cooklist: https://cooklist.com/cooklist-app · KitchenPal: https://kitchenpal.ai/features/pantry-inventory · NoWaste: https://www.nowasteapp.com/home/ · ChefGPT: https://www.chefgpt.xyz/features/pantryChef · DishGen: https://www.dishgen.com/ · Plant Jammer: https://thespoon.tech/plantjammer-uses-ai-to-create-instant-flavor-mapped-recipes-for-home-cooks/ · Yummly đóng cửa: https://www.pann-app.com/blog/what-happened-to-yummly
- MyFitnessPal Meal Scan: https://blog.myfitnesspal.com/meal-scan/ · Cal AI: https://truecal.com/how-accurate-is-cal-ai · SnapCalorie: https://techcrunch.com/2023/06/26/snapcalorie-computer-vision-health-app-raises-3m/
- Độ chính xác: https://www.eurekalert.org/news-releases/1136415 · https://pmc.ncbi.nlm.nih.gov/articles/PMC12513282/ · https://arxiv.org/abs/2610.29025 · https://pmc.ncbi.nlm.nih.gov/articles/PMC11858203/
- An toàn: https://www.foxnews.com/health/chatgpt-meal-planning-food-allergies-study-measured-robo-diet-safety-experts-warnings · https://arxiv.org/abs/2604.01444
- An toàn đồ thừa: https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/leftovers-and-food-safety
- Giọng nói: https://www.goumi.ai/ · https://jointamarin.com/
- Việt Nam: https://angihomnay.vn/ · https://blog.cookpad.com/vn/recipe-import/ · https://blog.cookpad.com/vn/thuc-don-premium/ · https://www.bachhoaxanh.com/kinh-nghiem-hay/hom-nay-an-gi-goi-y-mon-ngon-mua-nguyen-lieu-1-cham-tai-bach-hoa-xanh-6593658 · https://www.dienmayxanh.com/vao-bep · https://biz.navigator.com.vn/grab-ra-mat-tro-ly-ai-day-manh-ung-dung-ai-tren-khap-dong-nam-a/ · https://vnexpress.net/shopeefood-thau-hieu-hanh-vi-dat-mon-cua-nguoi-dung-nho-ai-4770705.html
- Dinh dưỡng VN: https://www.fao.org/fileadmin/templates/food_composition/documents/pdf/VTN_FCT_2007.pdf · https://viendinhduong.vn/en/cong-cu-va-tien-ich/nutritional-value-of-dishes · https://dantri.com.vn/suc-khoe/loai-pho-bo-nao-de-gay-tang-can-nhat-20260324210656311.htm
- Pháp lý: https://congbao.chinhphu.vn/van-ban/luat-so-91-2025-qh15-45578.htm · https://www.dlapiperdataprotection.com/guide.pdf?c=VN
- Giá model: https://ai.google.dev/gemini-api/docs/pricing · https://www.cometapi.com/pricing/ · https://www.cometapi.com/models/google/gemini-3-1-flash-lite-preview/ · https://tokengauge.dev/models
- Ảnh thử (Wikimedia Commons): xem mục 3.1.
