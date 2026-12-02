# Audit nhãn dị ứng — allergen-fix (2026-12-02)

Lỗi an toàn: **DISH-105 Canh chua cá lóc miền Tây** có `allergen_tags: []` → lọt bộ lọc của người dị ứng cá.

## Cách kiểm
- `node scripts/audit-allergens.mjs` (`--json`): 168 món/đồ uống (seed DISH-101..112, demo DISH-D001..D116,
  đồ uống DISH-DR001..DR040). Nhãn khai báo so với nhãn suy từ **tên nguyên liệu công thức + tên nguyên liệu chính
  của catalogue + tên món** (`src/services/allergenLexicon.js`, đúng 9 mã đang có: shrimp, shellfish, shrimp_paste,
  fish, egg, soy, peanut, gluten, dairy). Thoát mã 1 nếu còn món thiếu nhãn hoặc có gợi ý chưa duyệt.
- Mô tả/bước làm chỉ để **xem lại** (nhiều từ trùng giả: "xoắn ốc", "máy đánh trứng", "sữa đậu nành"); mỗi chỗ
  đã duyệt ghi lý do trong `REVIEWED` của script.

## Đã sửa (11 món; seed/demo + migration 019)
| Món | Thêm nhãn | Vì |
|---|---|---|
| DISH-102 Cơm tấm sườn bì chả | fish | Đồ chua & nước mắm |
| DISH-103 Bún bò Huế O Xuân | shrimp_paste, shrimp, shellfish | mắm ruốc Huế, chả cua (mô tả) |
| DISH-105 Canh chua cá lóc miền Tây | fish | cá lóc |
| DISH-106 Bún riêu cua tôm giò | shellfish, soy | tôm & cua, đậu hũ |
| DISH-107 Gỏi cuốn tôm thịt | shellfish | tôm (tên món) |
| DISH-108 Bò hầm rau củ & bánh mì | gluten | bánh mì (tên món) |
| DISH-109 Bánh xèo miền Trung | shellfish, fish | tôm đất, nước mắm chấm |
| DISH-111 Mì Quảng gà ta trứng cút | peanut | đậu phộng rang ăn kèm (mô tả) |
| DISH-D074 Cháo lòng | peanut | dồi trộn đậu phộng rang (bước 4) |
| DISH-D075 Xôi mặn Sài Gòn | shrimp_paste | "Ruốc/tôm khô" |
| DISH-DR006 Cà phê cốt dừa | peanut | rắc vụn đậu phộng (bước 3, tùy chọn) |

## Guard bằng code
`effectiveAllergens(dish)` = nhãn khai báo ∪ nhãn suy từ tên nguyên liệu + tên món (chỉ thêm; món chưa khai báo vẫn là
chưa khai báo → bị chặn với người có dị ứng). Dùng ở: `buildCandidates` (Hôm nay, vòng quay/trò chơi, M11, chat Măm,
tủ lạnh, Sắp hết hạn, vote nhóm M12), `isDishSafeForUser` (Explore safe_only, W bộ sưu tập, M18, M19), Măm vision,
M2 `allergy_conflicts`, M10 audit, M16 dịch menu, `POST /dishes/:id/recipe/ask` (thêm `dish_allergy_conflicts` + cảnh báo
"Món này có … thuộc nhóm bạn khai dị ứng"). Repository Postgres (`dishFromRow`) và memory trả `allergen_tags` đã hợp.

## Ảnh hưởng: món rau/canh còn cho mâm M11 (catalogue có demo, bữa trưa+tối)
| Hồ sơ | Rau | Canh |
|---|---|---|
| Không dị ứng | 8 | 8 |
| Dị ứng cá | 2 (Cải thìa xào tỏi, Đậu que xào tỏi) | 1 (Canh chua chay) |
| Dị ứng hải sản (tôm/giáp xác/mắm tôm) | 6 | 5 |
| Dị ứng cá + hải sản | 2 | 1 (trước fix: 2 — DISH-105 lọt) |

Bộ lọc KHÔNG nới. Món rau/canh chỉ bị chặn vì nước mắm nêm/chấm (có thể nêm muối/hạt nêm thay — **chưa đổi công thức**, chờ chủ dự án):
D107 Rau muống luộc (nước mắm chỉ ở nước chấm), D109 Su su xào tỏi (1 thìa cà phê nước mắm + hạt nêm),
D111 Mướp xào tỏi (1 thìa cà phê nước mắm + muối/hạt nêm), D110 Bắp cải luộc chấm trứng (nước chấm mắm-trứng),
D116 Canh rau ngót thịt băm (nước mắm "vừa đủ"), D061 Canh khổ qua nhồi thịt.

## Cần chủ dự án quyết
1. Món rau/canh nêm nước mắm có nên có biến thể "nêm muối" (công thức riêng, có nguồn) cho người dị ứng cá?
2. D036 Bánh khoái Huế, D054 Hủ tiếu Nam Vang, D055 Hủ tiếu Mỹ Tho: bước ngâm gan "sữa tươi **hoặc** nước muối" —
   chưa thêm `dairy`. Thêm cho chắc?
3. Seed DISH-101 Phở bò, DISH-104 Bánh mì thịt nướng ("nước sốt"), DISH-108 Bò hầm: danh sách nguyên liệu rút gọn,
   không ghi nước mắm/nước tương dù thực tế thường có — không tự thêm (không bịa), cần nguồn/quyết định.
4. Mè/vừng chưa có mã dị ứng (7 món có mè: DISH-111, D019, D035, D036, D038, D100, DR031). Thêm mã `sesame`?
