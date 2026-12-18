// Practical quick-cook dishes (<= 20 min) & Biên Hòa vegetarian / mixed-group / cafe places.
// Seeded into PostgreSQL via migration 028_practical_quick_catalog.sql without touching the
// original 12 base rows in src/data/seed.js (preserving migrations 011 & 016 contracts).

export const PRACTICAL_DISHES = [
  {
    id: 'DISH-Q01',
    name: 'Trứng Chiên Thịt Bằm',
    region: 'nam',
    meal_slots: ['breakfast', 'lunch', 'dinner'],
    ref_price: 35000,
    calories: 380,
    macros: { carbs: 8, protein: 26, fat: 26 },
    prep_minutes: 15,
    difficulty: 'Dễ nấu',
    spice_level: 0,
    allergen_tags: ['egg', 'fish'],
    diet_flags: [],
    is_soup: false,
    weather_fit: ['any'],
    tags: ['Nhanh gọn', 'Trẻ nhỏ thích', 'Cơm nhà'],
    img_key: '298',
    description: 'Trứng gà đánh bông cùng thịt heo bằm và hành lá, chiên vàng xốp thơm lừng, cực nhanh cho bữa cơm nhà và bé nhỏ.',
    base_servings: 2,
    market_cost_base: 42000,
    safety_status: 'approved',
    ingredients: [
      { name: 'Thịt heo bằm nhỏ', amount: 150, unit: 'g', img_key: '298' },
      { name: 'Trứng gà ta', amount: 3, unit: 'quả', img_key: '304' },
      { name: 'Hành tím băm & Hành lá', amount: 20, unit: 'g', img_key: '034' },
      { name: 'Nước mắm ngon & Tiêu xay', amount: 1, unit: 'muỗng', img_key: '310' }
    ],
    steps: [
      { step: 1, title: 'Xào sơ thịt bằm & đánh trứng', duration_min: 5, text: 'Phi thơm hành tím, xào chín thịt heo bằm với chút nước mắm rồi trộn vào tô trứng gà đánh đều.' },
      { step: 2, title: 'Chiên trứng vàng đều hai mặt', duration_min: 8, text: 'Đổ hỗn hợp vào chảo chống dính lửa nhỏ, đậy nắp 4 phút rồi trở mặt chiên vàng xốp.' }
    ]
  },
  {
    id: 'DISH-Q02',
    name: 'Canh Cải Ngọt Thịt Bằm',
    region: 'nam',
    meal_slots: ['lunch', 'dinner'],
    ref_price: 30000,
    calories: 190,
    macros: { carbs: 10, protein: 18, fat: 8 },
    prep_minutes: 15,
    difficulty: 'Dễ nấu',
    spice_level: 0,
    allergen_tags: [],
    diet_flags: [],
    is_soup: true,
    weather_fit: ['rain_cool', 'hot_sunny', 'any'],
    tags: ['Thanh đạm', 'Nhanh gọn', 'Cơm nhà'],
    img_key: '034',
    description: 'Canh cải ngọt xanh mướt nấu thịt heo bằm ngọt thanh, ít dầu mỡ, không cay, rất hợp mẹ bỉm có bé nhỏ và người lớn tuổi.',
    base_servings: 3,
    market_cost_base: 45000,
    safety_status: 'approved',
    ingredients: [
      { name: 'Rau cải ngọt tươi', amount: 300, unit: 'g', img_key: '034' },
      { name: 'Thịt heo nạc bằm', amount: 150, unit: 'g', img_key: '298' },
      { name: 'Gừng tươi thái sợi', amount: 10, unit: 'g', img_key: '304' },
      { name: 'Muối hạt & Hạt nêm nhẹ', amount: 1, unit: 'muỗng', img_key: '310' }
    ],
    steps: [
      { step: 1, title: 'Nấu nước dùng thịt bằm', duration_min: 7, text: 'Đun sôi 1 lít nước với vài lát gừng, vo viên nhỏ thịt heo bằm thả vào hớt bọt cho nước trong.' },
      { step: 2, title: 'Thả cải ngọt chín tới', duration_min: 5, text: 'Cho cải ngọt cắt khúc vào nấu sôi lại 2 phút, nêm muối nhẹ vừa ăn rồi tắt bếp.' }
    ]
  },
  {
    id: 'DISH-Q03',
    name: 'Rau Luộc Kho Quẹt Tóp Mỡ',
    region: 'nam',
    meal_slots: ['lunch', 'dinner'],
    ref_price: 45000,
    calories: 310,
    macros: { carbs: 24, protein: 16, fat: 15 },
    prep_minutes: 20,
    difficulty: 'Dễ nấu',
    spice_level: 1,
    allergen_tags: ['fish', 'shrimp', 'shellfish'],
    diet_flags: [],
    is_soup: false,
    weather_fit: ['rain_cool', 'any'],
    tags: ['Cơm nhà', 'Giàu xơ', 'Miền Nam'],
    img_key: '310',
    description: 'Rau củ luộc giòn ngọt chấm kho quẹt tóp mỡ tôm khô sánh đậm tiêu xanh, đưa cơm đặc trưng Nam Bộ.',
    base_servings: 3,
    market_cost_base: 60000,
    safety_status: 'approved',
    ingredients: [
      { name: 'Đậu bắp, bầu & cà rốt luộc', amount: 400, unit: 'g', img_key: '034' },
      { name: 'Thịt ba chỉ heo thái hạt lựu', amount: 150, unit: 'g', img_key: '298' },
      { name: 'Tôm khô ngâm mềm', amount: 40, unit: 'g', img_key: '304' },
      { name: 'Nước mắm, đường & tiêu xanh', amount: 3, unit: 'muỗng', img_key: '310' }
    ],
    steps: [
      { step: 1, title: 'Thắng tóp mỡ & kho quẹt', duration_min: 12, text: 'Thắng ba chỉ ra mỡ giòn, phi hành tỏi cùng tôm khô rồi cho nước mắm đường rim lửa nhỏ đến khi sánh.' },
      { step: 2, title: 'Luộc rau củ xanh giòn', duration_min: 8, text: 'Luộc cà rốt, bầu và đậu bắp với chút muối rồi vớt ra đĩa ăn nóng cùng nồi kho quẹt.' }
    ]
  },
  {
    id: 'DISH-Q04',
    name: 'Đậu Hũ Sốt Cà Chua Chay',
    region: 'toan_quoc',
    meal_slots: ['lunch', 'dinner'],
    ref_price: 32000,
    calories: 260,
    macros: { carbs: 18, protein: 16, fat: 12 },
    prep_minutes: 15,
    difficulty: 'Dễ nấu',
    spice_level: 0,
    allergen_tags: ['soy', 'gluten'],
    diet_flags: ['vegetarian', 'vegan'],
    is_soup: false,
    weather_fit: ['any'],
    tags: ['Ăn chay', 'Nhanh gọn', 'Thanh đạm'],
    img_key: '304',
    description: 'Đậu hũ chiên vàng mềm om sốt cà chua chín mọng thanh vị, giàu đạm thực vật, dễ làm chỉ 15 phút.',
    base_servings: 2,
    market_cost_base: 32000,
    safety_status: 'approved',
    ingredients: [
      { name: 'Đậu hũ trắng tươi', amount: 300, unit: 'g', img_key: '304' },
      { name: 'Cà chua chín đỏ', amount: 250, unit: 'g', img_key: '034' },
      { name: 'Nước tương đậu nành & đường', amount: 2, unit: 'muỗng', img_key: '310' },
      { name: 'Hành boa-rô băm nhỏ', amount: 15, unit: 'g', img_key: '298' }
    ],
    steps: [
      { step: 1, title: 'Áp chảo đậu hũ & xào cà chua', duration_min: 8, text: 'Cắt miếng đậu hũ áp chảo vàng nhẹ hai mặt; xào nhuyễn cà chua cùng hành boa-rô tạo sốt sánh.' },
      { step: 2, title: 'Om đậu hũ thấm sốt', duration_min: 7, text: 'Thả đậu hũ vào chảo sốt cà chua, nêm nước tương nhẹ, rim nhỏ lửa 5 phút cho thấm đều.' }
    ]
  },
  {
    id: 'DISH-Q05',
    name: 'Canh Nấm Rong Biển Đậu Hũ Chay',
    region: 'toan_quoc',
    meal_slots: ['lunch', 'dinner'],
    ref_price: 35000,
    calories: 165,
    macros: { carbs: 14, protein: 12, fat: 6 },
    prep_minutes: 15,
    difficulty: 'Dễ nấu',
    spice_level: 0,
    allergen_tags: ['soy'],
    diet_flags: ['vegan', 'vegetarian'],
    is_soup: true,
    weather_fit: ['rain_cool', 'hot_sunny', 'any'],
    tags: ['Ăn chay', 'Món nước', 'Thanh đạm', 'Ít calo'],
    img_key: '034',
    description: 'Canh rong biển nấu nấm hương và đậu hũ non thanh mát, ít calo, không cay, lý tưởng cho bữa ăn chay hoặc eat clean.',
    base_servings: 2,
    market_cost_base: 38000,
    safety_status: 'approved',
    ingredients: [
      { name: 'Rong biển khô nấu canh', amount: 15, unit: 'g', img_key: '034' },
      { name: 'Đậu hũ non cắt khối', amount: 200, unit: 'g', img_key: '304' },
      { name: 'Nấm kim châm & Nấm hương', amount: 150, unit: 'g', img_key: '298' },
      { name: 'Gừng thái chỉ & Hạt nêm chay', amount: 1, unit: 'muỗng', img_key: '310' }
    ],
    steps: [
      { step: 1, title: 'Ngâm rong biển & nấu nấm', duration_min: 8, text: 'Ngâm nở rong biển rửa sạch, nấu sôi nước dùng với nấm hương và gừng sợi cho thơm.' },
      { step: 2, title: 'Thả đậu hũ non & hoàn tất', duration_min: 5, text: 'Cho rong biển, nấm kim châm và đậu hũ non vào đun sôi nhẹ 2 phút, nêm thanh vừa miệng.' }
    ]
  },
  {
    id: 'DISH-Q06',
    name: 'Cá Hồi Áp Chảo Măng Tây',
    region: 'toan_quoc',
    meal_slots: ['lunch', 'dinner'],
    ref_price: 85000,
    calories: 410,
    macros: { carbs: 12, protein: 38, fat: 22 },
    prep_minutes: 20,
    difficulty: 'Dễ nấu',
    spice_level: 0,
    allergen_tags: ['fish'],
    diet_flags: [],
    is_soup: false,
    weather_fit: ['any'],
    tags: ['Giàu Đạm', 'Eat Clean', 'Nhanh gọn'],
    img_key: '298',
    description: 'Phi lê cá hồi áp chảo da giòn thịt mềm mọng kèm măng tây xanh giòn, giàu omega-3 và đạm cho người tập gym hoặc eat clean.',
    base_servings: 2,
    market_cost_base: 140000,
    safety_status: 'approved',
    ingredients: [
      { name: 'Phi lê cá hồi tươi', amount: 280, unit: 'g', img_key: '298' },
      { name: 'Măng tây xanh tươi', amount: 200, unit: 'g', img_key: '034' },
      { name: 'Tỏi đập dập & Chanh vàng', amount: 20, unit: 'g', img_key: '304' },
      { name: 'Dầu ô liu, muối biển & tiêu', amount: 1, unit: 'muỗng', img_key: '310' }
    ],
    steps: [
      { step: 1, title: 'Áp chảo cá hồi giòn da', duration_min: 10, text: 'Thấm khô phi lê cá hồi, rắc muối tiêu rồi áp chảo mặt da 4 phút và trở mặt 3 phút đến khi vừa chín mọng.' },
      { step: 2, title: 'Áp chảo măng tây & vắt chanh', duration_min: 6, text: 'Dùng chảo đó đảo nhanh măng tây với tỏi 3 phút cho xanh giòn, bày ra đĩa cùng cá hồi.' }
    ]
  }
];

export const PRACTICAL_PLACES = [
  {
    id: 'PLACE-409',
    name: 'Quán Chay Bồ Đề Biên Hòa',
    address: '88 Phan Trung, P. Tân Mai, Biên Hòa',
    lat: 10.9582,
    lng: 106.8465,
    open_hour: 7,
    close_hour: 21,
    is_open_override: true,
    is_verified: true,
    rating: 4.8,
    review_count: 118,
    has_ac: true,
    has_kids_seat: true,
    closed_report_count: 0,
    phone: '02513889112',
    img_key: '034',
    links: { maps: 'https://maps.google.com/?q=10.9582,106.8465' },
    menu: [
      { dish_id: 'DISH-Q04', name: 'Đậu Hũ Sốt Cà Chua Chay', price: 32000, available: true },
      { dish_id: 'DISH-Q05', name: 'Canh Nấm Rong Biển Đậu Hũ Chay', price: 35000, available: true },
      { dish_id: 'DISH-112', name: 'Chả Giò Nấm Hạt Sen Chay', price: 35000, available: true }
    ]
  },
  {
    id: 'PLACE-410',
    name: 'Quán Cơm Nhà Cô Tư Biên Hòa',
    address: '54 Hà Huy Giáp, P. Quyết Thắng, Biên Hòa',
    lat: 10.9555,
    lng: 106.8415,
    open_hour: 9,
    close_hour: 21,
    is_open_override: true,
    is_verified: true,
    rating: 4.7,
    review_count: 164,
    has_ac: true,
    has_kids_seat: true,
    closed_report_count: 0,
    phone: '02513889223',
    img_key: '298',
    links: { maps: 'https://maps.google.com/?q=10.9555,106.8415' },
    menu: [
      { dish_id: 'DISH-Q01', name: 'Trứng Chiên Thịt Bằm', price: 35000, available: true },
      { dish_id: 'DISH-Q02', name: 'Canh Cải Ngọt Thịt Bằm', price: 30000, available: true },
      { dish_id: 'DISH-Q03', name: 'Rau Luộc Kho Quẹt Tóp Mỡ', price: 45000, available: true },
      { dish_id: 'DISH-Q04', name: 'Đậu Hũ Sốt Cà Chua Chay', price: 32000, available: true },
      { dish_id: 'DISH-Q05', name: 'Canh Nấm Rong Biển Đậu Hũ Chay', price: 35000, available: true }
    ]
  },
  {
    id: 'PLACE-411',
    name: 'Tiệm Trà & Cà Phê Phố Cổ Biên Hòa',
    address: '102 Đường 30 Tháng 4, P. Thanh Bình, Biên Hòa',
    lat: 10.9568,
    lng: 106.8432,
    open_hour: 6,
    close_hour: 22,
    is_open_override: true,
    is_verified: true,
    rating: 4.8,
    review_count: 132,
    has_ac: true,
    has_kids_seat: false,
    closed_report_count: 0,
    phone: '02513889334',
    img_key: '304',
    links: { maps: 'https://maps.google.com/?q=10.9568,106.8432' },
    menu: []
  }
];
