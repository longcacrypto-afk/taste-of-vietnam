// =============================================================================
// ADMIN AI DATA COPILOT & APPROVAL QUEUE (M9)
// - Admin or external AI Agents propose new dishes or places (from prompt,
//   pasted notes/menu text, or structured JSON).
// - Proposals NEVER enter consumer reads until an Admin explicitly reviews,
//   optionally edits, and approves them (with atomic rbac_audit_logs).
// - Every dish proposal automatically runs Lá Guard allergen inference
//   (allergenLexicon.js) and duplicate detection against the live catalogue.
// - Place proposals NEVER fabricate addresses/phones: they only extract from
//   Admin-supplied text/survey notes or structured external agent payloads.
// =============================================================================

import crypto from 'node:crypto';
import { PolicyError, roleHasPermission } from './adminPolicy.js';
import { pushUserNotification } from './notifyUser.js';
import { computeDeterministicRubric, parseVietnameseHours } from './agentIngestion.js';

function assertProposalPermission(actor, entityType) {
  if (!actor) throw new PolicyError(401, 'Cần đăng nhập quản trị');
  const required = (entityType === 'place' || entityType === 'place_update') ? 'places' : 'dishes';
  if (!roleHasPermission(actor.role, required)) {
    throw new PolicyError(403, required === 'places'
      ? 'Vai trò hiện tại không có quyền duyệt/sửa dữ liệu quán (cần quyền places)'
      : 'Vai trò hiện tại không có quyền duyệt/sửa dữ liệu món ăn (cần quyền dishes)');
  }
}
import { chatCompletion, llmAvailable } from './llmClient.js';
import { dishInput, placeInput, verifyDish, verifyPlace } from './dataEntry.js';
import { inferredDishAllergens, effectiveAllergens } from './allergenLexicon.js';
import { computeStringSimilarity, removeVietnameseTones } from './textUtils.js';
import { moduleStore } from '../modules/moduleStore.js';
import { cleanText } from '../api/router.js';

const MODULE_ID = 'M9';
const KIND = 'ai_proposal';
const VALID_REGIONS = ['Miền Bắc', 'Miền Trung', 'Miền Nam', 'Toàn quốc'];
const VALID_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack', 'late_night'];
const ALLERGEN_VOCAB = ['shrimp', 'shellfish', 'shrimp_paste', 'fish', 'egg', 'soy', 'peanut', 'gluten', 'dairy'];

const DEFAULT_HOURS = {
  weekly: {
    '0': [['06:30', '21:00']],
    '1': [['06:30', '21:00']],
    '2': [['06:30', '21:00']],
    '3': [['06:30', '21:00']],
    '4': [['06:30', '21:00']],
    '5': [['06:30', '21:00']],
    '6': [['06:30', '21:00']]
  }
};

// Curated authentic Vietnamese dish templates used ONLY as offline draft candidates
// when LLM_API_KEY is not configured. Admin MUST review & approve before publishing.
const VIET_DRAFT_POOL = [
  {
    name: 'Hủ Tiếu Mỹ Tho Nước Lèo Xương',
    region: 'Miền Nam',
    ref_price: 45000,
    calories: 460,
    prep_minutes: 30,
    spice_level: 0,
    meal_slots: ['breakfast', 'lunch'],
    description: 'Sợi hủ tiếu Mỹ Tho dai nhẹ chan nước dùng xương ống ngọt thanh cùng thịt bằm, tim gan và tôm tươi.',
    ingredients: [
      { name: 'Hủ tiếu Mỹ Tho', amount: 250, unit: 'g' },
      { name: 'Thịt heo bằm & xương ống', amount: 220, unit: 'g' },
      { name: 'Tôm sú tươi', amount: 100, unit: 'g' },
      { name: 'Giá đỗ, hẹ lá & tỏi phi', amount: 80, unit: 'g' }
    ],
    steps: [
      { title: 'Ninh nước dùng xương & củ cải', text: 'Chần sạch xương ống heo rồi ninh lửa nhỏ 20 phút cùng củ cải trắng và hành tím nướng.', duration_min: 20 },
      { title: 'Trụng hủ tiếu & chan nước dùng', text: 'Trụng sợi hủ tiếu nhanh tay, xếp thịt bằm, tôm luộc, hẹ, tỏi phi rồi chan nước dùng sôi.', duration_min: 10 }
    ]
  },
  {
    name: 'Bánh Canh Cá Lóc Đồng Quảng Trị',
    region: 'Miền Trung',
    ref_price: 40000,
    calories: 430,
    prep_minutes: 30,
    spice_level: 1,
    meal_slots: ['breakfast', 'lunch', 'dinner'],
    description: 'Sợi bánh canh bột gạo mềm dai hòa cùng thịt cá lóc đồng rim nghệ tiêu thơm ấm và rau đắng.',
    ingredients: [
      { name: 'Bánh canh bột gạo', amount: 300, unit: 'g' },
      { name: 'Cá lóc đồng làm sạch', amount: 250, unit: 'g' },
      { name: 'Hành nén (củ nén) & bột nghệ', amount: 30, unit: 'g' },
      { name: 'Nước mắm & tiêu xay', amount: 20, unit: 'ml' }
    ],
    steps: [
      { title: 'Luộc cá lóc & lấy nước dùng', text: 'Luộc chín cá lóc với gừng, gỡ lấy thịt cá phi lê và giữ lại phần xương ninh nước dùng.', duration_min: 15 },
      { title: 'Rim cá với củ nén & nấu bánh canh', text: 'Phi thơm củ nén với nghệ rồi rim thịt cá săn lại, thả sợi bánh canh vào nồi nước dùng sôi.', duration_min: 15 }
    ]
  },
  {
    name: 'Bún Thang Hà Nội Truyền Thống',
    region: 'Miền Bắc',
    ref_price: 55000,
    calories: 440,
    prep_minutes: 35,
    spice_level: 0,
    meal_slots: ['breakfast', 'lunch'],
    description: 'Món bún tinh tế đất Hà Thành với nước dùng gà trong vắt, trứng tráng thái chỉ, giò lụa, thịt gà xé và nấm hương.',
    ingredients: [
      { name: 'Bún rối sợi nhỏ', amount: 250, unit: 'g' },
      { name: 'Ức gà ta luộc xé sợi', amount: 180, unit: 'g' },
      { name: 'Trứng gà tráng mỏng thái chỉ', amount: 2, unit: 'quả' },
      { name: 'Giò lụa & nấm hương khô', amount: 120, unit: 'g' }
    ],
    steps: [
      { title: 'Nấu nước dùng gà & nấm hương', text: 'Ninh xương gà với tôm khô sạch và nấm hương đã ngâm nở cho nước trong ngọt tự nhiên.', duration_min: 20 },
      { title: 'Thái chỉ nguyên liệu & trình bày', text: 'Thái chỉ trứng tráng, giò lụa, xếp xen kẽ trên mặt tô bún rối cùng rau răm và chan nước dùng nóng.', duration_min: 15 }
    ]
  },
  {
    name: 'Cá Kho Tộ Thịt Ba Chỉ Miền Tây',
    region: 'Miền Nam',
    ref_price: 50000,
    calories: 520,
    prep_minutes: 35,
    spice_level: 1,
    meal_slots: ['lunch', 'dinner'],
    description: 'Cá lóc kho tộ đất kẹo nước màu dừa, xen lát thịt ba chỉ béo mềm ăn cực hao cơm trắng.',
    ingredients: [
      { name: 'Cá lóc cắt khoanh', amount: 300, unit: 'g' },
      { name: 'Thịt ba chỉ heo', amount: 120, unit: 'g' },
      { name: 'Nước mắm ngon & nước màu dừa', amount: 35, unit: 'ml' },
      { name: 'Hành tím, tiêu hạt & ớt trái', amount: 25, unit: 'g' }
    ],
    steps: [
      { title: 'Ướp cá với nước mắm & nước màu', text: 'Ướp cá lóc và thịt ba chỉ cùng nước mắm, đường thốt nốt, hành tím băm 15 phút.', duration_min: 15 },
      { title: 'Kho tộ lửa nhỏ đến khi sánh kẹo', text: 'Đun sôi rồi hạ lửa liu riu đến khi nước kho sánh nâu bóng, rắc tiêu đen và hành lá.', duration_min: 20 }
    ]
  },
  {
    name: 'Canh Bí Đỏ Nấu Thịt Bằm Thanh Đạm',
    region: 'Toàn quốc',
    ref_price: 30000,
    calories: 260,
    prep_minutes: 20,
    spice_level: 0,
    meal_slots: ['lunch', 'dinner'],
    description: 'Món canh nhà ngọt bùi dễ ăn cho cả gia đình và trẻ nhỏ, giàu beta-carotene, không cay.',
    ingredients: [
      { name: 'Bí đỏ gọt vỏ cắt miếng', amount: 350, unit: 'g' },
      { name: 'Thịt heo nạc bằm', amount: 150, unit: 'g' },
      { name: 'Hành lá & ngò ôm', amount: 30, unit: 'g' }
    ],
    steps: [
      { title: 'Xào sơ thịt bằm & đun nước', text: 'Phi thơm hành tím, xào săn thịt bằm rồi thêm 1 lít nước sôi.', duration_min: 8 },
      { title: 'Nấu chín mềm bí đỏ', text: 'Thả bí đỏ vào nấu 10–12 phút cho chín mềm, nêm vừa miệng và thêm rau thơm.', duration_min: 12 }
    ]
  },
  {
    name: 'Đậu Hũ Sốt Cà Chua Nấm Rơm (Chay)',
    region: 'Toàn quốc',
    ref_price: 32000,
    calories: 310,
    prep_minutes: 20,
    spice_level: 0,
    meal_slots: ['lunch', 'dinner'],
    description: 'Đậu hũ chiên vàng mềm quyện sốt cà chua chín mọng và nấm rơm ngọt thanh, phù hợp ăn chay và thực đơn nhẹ.',
    ingredients: [
      { name: 'Đậu hũ trắng cắt vuông', amount: 300, unit: 'g' },
      { name: 'Cà chua chín bằm nhuyễn', amount: 200, unit: 'g' },
      { name: 'Nấm rơm tươi', amount: 150, unit: 'g' },
      { name: 'Nước tương chay & hành boa-rô', amount: 25, unit: 'ml' }
    ],
    steps: [
      { title: 'Chiên vàng đậu hũ', text: 'Chiên áp chảo đậu hũ vàng đều các mặt, vớt ra thấm bớt dầu.', duration_min: 8 },
      { title: 'Sốt cà chua cùng nấm rơm', text: 'Xào nhuyễn cà chua với hành boa-rô, cho nấm rơm và đậu hũ vào rim 10 phút cho thấm vị.', duration_min: 12 }
    ]
  },
  {
    name: 'Mì Quảng Gà Ta Rút Xương',
    region: 'Miền Trung',
    ref_price: 48000,
    calories: 510,
    prep_minutes: 35,
    spice_level: 1,
    meal_slots: ['breakfast', 'lunch', 'dinner'],
    description: 'Sợi mì Quảng nghệ vàng chan ít nước nhân gà ta đậm đà, ăn kèm bánh tráng mè nướng giòn và đậu phộng rang.',
    ingredients: [
      { name: 'Mì Quảng sợi tươi', amount: 300, unit: 'g' },
      { name: 'Thịt gà ta chặt miếng', amount: 280, unit: 'g' },
      { name: 'Đậu phộng rang & bánh tráng nướng', amount: 60, unit: 'g' },
      { name: 'Củ nén, nghệ tươi & rau sống', amount: 100, unit: 'g' }
    ],
    steps: [
      { title: 'Ướp & xào săn gà ta', text: 'Ướp gà với củ nén, nghệ giã, nước mắm rồi xào săn và thêm nước xâm xấp kho 20 phút.', duration_min: 25 },
      { title: 'Trình bày tô mì Quảng', text: 'Lót rau sống, xếp sợi mì, múc thịt gà và nước nhân vừa ngập đáy tô, rắc đậu phộng rang.', duration_min: 10 }
    ]
  },
  {
    name: 'Gỏi Cuốn Bò Bía Chay Rau Củ',
    region: 'Miền Nam',
    ref_price: 30000,
    calories: 240,
    prep_minutes: 15,
    spice_level: 0,
    meal_slots: ['lunch', 'snack'],
    description: 'Cuốn củ sắn xào nấm, đậu hũ chiên sợi, xà lách và rau thơm thanh mát, chấm tương đen đậu phộng.',
    ingredients: [
      { name: 'Bánh tráng mỏng', amount: 10, unit: 'lá' },
      { name: 'Củ sắn & cà rốt thái sợi', amount: 250, unit: 'g' },
      { name: 'Đậu hũ chiên & rau xà lách', amount: 150, unit: 'g' },
      { name: 'Đậu phộng rang giã dập', amount: 30, unit: 'g' }
    ],
    steps: [
      { title: 'Xào nhân củ sắn cà rốt', text: 'Xào nhanh củ sắn, cà rốt và đậu hũ thái sợi cho chín tới, để nguội.', duration_min: 8 },
      { title: 'Cuốn bánh tráng & pha tương', text: 'Trải bánh tráng, xếp rau thơm và nhân cuốn chặt tay, ăn kèm tương chấm.', duration_min: 7 }
    ]
  }
];

const fold = s => removeVietnameseTones(String(s || '')).toLowerCase();

function normalizeRegion(r) {
  const f = fold(r);
  if (f.includes('bac')) return 'Miền Bắc';
  if (f.includes('trung') || f.includes('hue') || f.includes('quang') || f.includes('da nang')) return 'Miền Trung';
  if (f.includes('nam') || f.includes('tay') || f.includes('sai gon') || f.includes('bien hoa')) return 'Miền Nam';
  return VALID_REGIONS.includes(r) ? r : 'Toàn quốc';
}

function cleanAllergens(arr) {
  if (!Array.isArray(arr)) return [];
  return [...new Set(arr.map(x => String(x || '').trim()).filter(x => ALLERGEN_VOCAB.includes(x)))];
}

function normalizeDishDraft(raw) {
  const name = cleanText(raw?.name, 120);
  if (name.length < 2) return null;
  const ingredients = Array.isArray(raw.ingredients) && raw.ingredients.length
    ? raw.ingredients.slice(0, 40).map(i => {
      if (typeof i === 'string') return { name: cleanText(i, 120) || 'Nguyên liệu', amount: 100, unit: 'g' };
      return {
        name: cleanText(i?.name, 120) || 'Nguyên liệu',
        amount: Math.max(0, Number(i?.amount) || 100),
        unit: cleanText(i?.unit, 30) || 'g'
      };
    }).filter(i => i.name.length >= 2)
    : [{ name: 'Nguyên liệu chính', amount: 200, unit: 'g' }];

  const steps = Array.isArray(raw.steps) && raw.steps.length
    ? raw.steps.slice(0, 20).map((s, idx) => {
      if (typeof s === 'string') return { step: idx + 1, title: cleanText(s, 140), text: cleanText(s, 600), duration_min: 10 };
      const title = cleanText(s?.title || s?.text, 140) || `Bước ${idx + 1}`;
      const text = cleanText(s?.text || s?.title, 800) || title;
      return { step: idx + 1, title, text, duration_min: Math.max(1, Math.min(240, Math.round(Number(s?.duration_min) || 10))) };
    })
    : [{ step: 1, title: 'Sơ chế & chế biến', text: 'Sơ chế nguyên liệu, nấu chín và thưởng thức nóng.', duration_min: 15 }];

  const declared = cleanAllergens(raw.allergen_tags || raw.allergens);
  const inferred = inferredDishAllergens({ name, ingredients });
  const allergen_tags = [...new Set([...declared, ...inferred])];
  const slots = Array.isArray(raw.meal_slots)
    ? raw.meal_slots.filter(s => VALID_SLOTS.includes(s))
    : [];

  return {
    name,
    region: normalizeRegion(raw.region),
    ref_price: Math.max(0, Math.min(5000000, Math.round(Number(raw.ref_price ?? raw.price_vnd) || 45000))),
    calories: Math.max(50, Math.min(3000, Math.round(Number(raw.calories) || 450))),
    prep_minutes: Math.max(5, Math.min(240, Math.round(Number(raw.prep_minutes) || 25))),
    spice_level: Math.max(0, Math.min(3, Math.round(Number(raw.spice_level) || 0))),
    meal_slots: slots.length ? slots : ['lunch', 'dinner'],
    description: cleanText(raw.description, 800) || `${name} — bản nháp từ AI Data Copilot chờ Admin kiểm duyệt.`,
    ingredients,
    steps,
    allergen_tags,
    inferred_allergens: inferred,
    tags: Array.isArray(raw.tags) ? raw.tags.slice(0, 8).map(t => cleanText(t, 40)).filter(Boolean) : ['Đề xuất AI']
  };
}

function normalizePlaceDraft(raw, fallbackDishId = 'DISH-101') {
  const name = cleanText(raw?.name, 120);
  const address = cleanText(raw?.address, 250);
  if (name.length < 2 || address.length < 5) return null;
  const lat = Number.isFinite(Number(raw.lat)) ? Number(raw.lat) : 10.9574;
  const lng = Number.isFinite(Number(raw.lng)) ? Number(raw.lng) : 106.8426;
  const phone = cleanText(raw.phone, 24) || '';
  const menu = Array.isArray(raw.menu) && raw.menu.length
    ? raw.menu.slice(0, 20).map(m => ({
      dish_id: cleanText(m.dish_id, 40) || fallbackDishId,
      name: cleanText(m.name, 120) || 'Món chính',
      price: Math.max(0, Math.round(Number(m.price ?? m.price_vnd) || 45000)),
      available: m.available !== false
    }))
    : [{ dish_id: fallbackDishId, name: cleanText(raw.signature_dish, 120) || 'Món đặc trưng', price: Math.max(0, Math.round(Number(raw.ref_price) || 45000)), available: true }];
  return {
    name,
    address,
    phone,
    lat,
    lng,
    opening_hours: raw.opening_hours?.weekly ? raw.opening_hours : DEFAULT_HOURS,
    menu,
    evidence: cleanText(raw.evidence, 400) || 'Trích xuất từ ghi chú khảo sát của Admin — cần đối chiếu thực địa trước khi duyệt.'
  };
}

/** Extract dish/place lines from pasted raw Vietnamese text without inventing anything. */
function extractFromRawText(entityType, rawText, fallbackDishId) {
  const lines = String(rawText || '').split(/\r?\n/).map(l => l.trim()).filter(l => l.length >= 3).slice(0, 20);
  const out = [];
  if (entityType === 'place') {
    for (const line of lines) {
      // Expected flexible formats: "Tên quán | Địa chỉ | SĐT | Món - 45k"
      const parts = line.split(/[|;]/).map(s => s.trim()).filter(Boolean);
      if (parts.length < 2) continue;
      const [name, address, phoneMaybe, dishMaybe] = parts;
      const phone = phoneMaybe && /\d{8,}/.test(phoneMaybe.replace(/\D/g, '')) ? phoneMaybe : '';
      const priceM = (dishMaybe || line).match(/(\d{2,3})\s*(?:k|000|đ)/i);
      const price = priceM ? (Number(priceM[1]) < 1000 ? Number(priceM[1]) * 1000 : Number(priceM[1])) : 45000;
      const p = normalizePlaceDraft({
        name,
        address,
        phone,
        signature_dish: dishMaybe ? dishMaybe.replace(/[-–—]?\s*\d[\d.,]*\s*(k|đ|vnd)?/gi, '').trim() : undefined,
        ref_price: price,
        evidence: `Trích xuất từ ghi chú Admin: "${line.slice(0, 140)}"`
      }, fallbackDishId);
      if (p) out.push(p);
    }
    return out;
  }

  for (const line of lines) {
    // Flexible dish line: "Tên món | Miền Nam | 45000 | nguyên liệu: tôm, bún, rau" or "1. Bún chả cá 45k"
    const parts = line.split('|').map(s => s.trim()).filter(Boolean);
    const head = parts[0].replace(/^\d+[.)]\s*/, '');
    const priceM = line.match(/(\d{2,3})(?:[.,](\d{3}))?\s*(k|ngan|đ|d|vnd)\b/i);
    let price = 45000;
    if (priceM) {
      price = priceM[2] ? Number(priceM[1] + priceM[2]) : Number(priceM[1]) < 1000 ? Number(priceM[1]) * 1000 : Number(priceM[1]);
    } else if (parts[2] && /^\d{4,7}$/.test(parts[2].replace(/\D/g, ''))) {
      price = Number(parts[2].replace(/\D/g, ''));
    }
    const cleanName = head.replace(/[-–—]?\s*\d{2,3}(?:[.,]\d{3})?\s*(k|ngan|đ|d|vnd)?$/i, '').trim();
    if (cleanName.length < 2) continue;
    const region = parts[1] ? normalizeRegion(parts[1]) : normalizeRegion(line);
    const ingPart = parts.find(p => /nguyên liệu|nguyen lieu|gồm|gom/i.test(p)) || parts[3] || '';
    const ingNames = ingPart.replace(/^(nguyên liệu|nguyen lieu|gồm|gom)\s*[:\-]?\s*/i, '').split(/[,;]/).map(s => s.trim()).filter(s => s.length >= 2);
    const d = normalizeDishDraft({
      name: cleanName,
      region,
      ref_price: price,
      description: `${cleanName} — trích xuất chuẩn hóa từ ghi chú Admin, chờ kiểm duyệt.`,
      ingredients: ingNames.length ? ingNames.map(n => ({ name: n, amount: 150, unit: 'g' })) : undefined
    });
    if (d) out.push(d);
  }
  return out;
}

function findDuplicate(entityType, draft, existingDishes, existingPlaces) {
  if (entityType === 'dish') {
    let best = null;
    for (const d of existingDishes) {
      const sim = computeStringSimilarity(draft.name, d.name || '');
      if (sim >= 0.78 && (!best || sim > best.similarity)) {
        best = { id: d.id, name: d.name, similarity: Number(sim.toFixed(2)) };
      }
    }
    return best;
  }
  let best = null;
  for (const p of existingPlaces) {
    const sim = computeStringSimilarity(`${draft.name} ${draft.address}`, `${p.name || ''} ${p.address || ''}`);
    if (sim >= 0.75 && (!best || sim > best.similarity)) {
      best = { id: p.id, name: p.name, similarity: Number(sim.toFixed(2)) };
    }
  }
  return best;
}

async function generateWithLlm(entityType, prompt, rawText, count) {
  const sys = entityType === 'dish'
    ? `Bạn là AI Data Copilot cho ứng dụng ẩm thực Việt Nam "Taste of Vietnam".
Trả về JSON duy nhất dạng {"items":[{name, region, ref_price, calories, prep_minutes, spice_level, meal_slots, description, ingredients:[{name,amount,unit}], steps:[{title,text,duration_min}], allergen_tags:[]}]}.
Quy tắc bắt buộc:
- Chỉ món ăn thật của Việt Nam (tuyệt đối không đồ uống).
- region thuộc: "Miền Bắc" | "Miền Trung" | "Miền Nam" | "Toàn quốc".
- meal_slots thuộc: ["breakfast","lunch","dinner","snack","late_night"].
- allergen_tags chỉ dùng mã: shrimp, shellfish, shrimp_paste, fish, egg, soy, peanut, gluten, dairy.
- Tạo tối đa ${count} món. Không thêm giải thích ngoài JSON.`
    : `Bạn là AI Data Copilot trích xuất hồ sơ quán ăn từ ghi chú khảo sát của Admin.
TUYỆT ĐỐI KHÔNG tự bịa tên quán, địa chỉ hay số điện thoại không có trong văn bản đầu vào.
Trả về JSON dạng {"items":[{name, address, phone, signature_dish, ref_price, evidence}]}.`;

  const userMsg = rawText
    ? `Yêu cầu: ${prompt || 'Trích xuất chuẩn hóa dữ liệu'}\n\nVăn bản nguồn:\n${rawText.slice(0, 3500)}`
    : `Yêu cầu tạo ${count} bản nháp món Việt chuẩn vị để Admin kiểm duyệt: ${prompt}`;

  const res = await chatCompletion({
    messages: [{ role: 'system', content: sys }, { role: 'user', content: userMsg }],
    json: true,
    maxTokens: 1800,
    temperature: 0.3
  });
  if (!res.ok) return null;
  try {
    const parsed = JSON.parse(res.content);
    const items = Array.isArray(parsed?.items) ? parsed.items : Array.isArray(parsed) ? parsed : [];
    return { items, model: res.model || 'llm' };
  } catch {
    return null;
  }
}

export async function generateAiProposals(repo, actor, body) {
  const entityType = body.entity_type === 'place' ? 'place' : 'dish';
  assertProposalPermission(actor, entityType);
  const prompt = cleanText(body.prompt, 500);
  const rawText = typeof body.raw_text === 'string' ? body.raw_text.slice(0, 6000).trim() : '';
  const count = Math.max(1, Math.min(8, Math.round(Number(body.count) || 3)));

  if (!prompt && !rawText) {
    throw new PolicyError(400, 'Cần nhập yêu cầu cho Agent AI (prompt) hoặc dán văn bản nguồn (raw_text)');
  }
  if (entityType === 'place' && !rawText) {
    throw new PolicyError(400, 'Để tránh bịa địa chỉ quán ăn, đề xuất Quán ăn bắt buộc dán ghi chú khảo sát (dạng: Tên quán | Địa chỉ | SĐT | Món - Giá).');
  }

  const [existingDishes, existingPlaces] = await Promise.all([repo.listDishes(), repo.listPlaces()]);
  const fallbackDishId = existingDishes[0]?.id || 'DISH-101';

  let mode = 'local_knowledge_draft';
  let modelName = 'local-vietnamese-extractor';
  let normalized = [];

  // 1) Try real LLM when configured
  if (llmAvailable()) {
    const llmOut = await generateWithLlm(entityType, prompt, rawText, count);
    if (llmOut?.items?.length) {
      normalized = llmOut.items
        .map(it => (entityType === 'dish' ? normalizeDishDraft(it) : normalizePlaceDraft(it, fallbackDishId)))
        .filter(Boolean)
        .slice(0, count);
      if (normalized.length) {
        mode = 'llm';
        modelName = llmOut.model;
      }
    }
  }

  // 2) Deterministic extractor when raw_text is provided
  if (!normalized.length && rawText) {
    normalized = extractFromRawText(entityType, rawText, fallbackDishId).slice(0, count);
    if (normalized.length) {
      mode = 'structured_extractor';
      modelName = 'vietnamese-text-extractor-v1';
    }
  }

  // 3) Offline curated Vietnamese draft pool (dishes only — never fabricates places!)
  if (!normalized.length && entityType === 'dish') {
    const q = fold(prompt);
    const existingNames = new Set(existingDishes.map(d => fold(d.name)));
    const scored = VIET_DRAFT_POOL
      .filter(d => !existingNames.has(fold(d.name)))
      .map(d => {
        let score = 1;
        if (q.includes('bac') && d.region === 'Miền Bắc') score += 5;
        if ((q.includes('trung') || q.includes('hue') || q.includes('quang')) && d.region === 'Miền Trung') score += 5;
        if ((q.includes('nam') || q.includes('tay') || q.includes('bien hoa')) && d.region === 'Miền Nam') score += 5;
        if (q.includes('chay') && /chay|đậu hũ/i.test(d.name)) score += 6;
        if ((q.includes('khong cay') || q.includes('it cay') || q.includes('be') || q.includes('tre')) && d.spice_level === 0) score += 4;
        if ((q.includes('sang') || q.includes('nhanh')) && d.meal_slots.includes('breakfast')) score += 3;
        if (q.includes('re') || q.includes('35k') || q.includes('40k')) {
          if (d.ref_price <= 40000) score += 3;
        }
        return { d, score };
      })
      .sort((a, b) => b.score - a.score);
    normalized = scored.slice(0, count).map(x => normalizeDishDraft(x.d)).filter(Boolean);
    mode = 'local_knowledge_draft';
    modelName = 'local-vietnamese-knowledge-v1';
  }

  if (!normalized.length) {
    throw new PolicyError(400, entityType === 'place'
      ? 'Không trích xuất được quán nào. Hãy dùng định dạng mỗi dòng: Tên quán | Địa chỉ đầy đủ | SĐT | Món chính - 45k'
      : 'Tất cả món ứng viên đã có trong danh mục hoặc văn bản chưa đủ thông tin món ăn.');
  }

  const ms = moduleStore(repo);
  const created = [];
  const now = new Date().toISOString();
  for (const draft of normalized) {
    const dup = findDuplicate(entityType, draft, existingDishes, existingPlaces);
    const id = `AIP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const rec = await ms.insert({
      module: MODULE_ID,
      kind: KIND,
      id,
      ownerId: actor.id,
      isDemo: false,
      data: {
        entity_type: entityType,
        status: 'pending_review',
        source_agent: cleanText(body.source_agent, 80) || 'AI Data Copilot',
        generator_mode: mode,
        model: modelName,
        prompt: prompt || '(Trích xuất từ văn bản nguồn)',
        payload: draft,
        duplicate_warning: dup,
        allergen_checked: entityType === 'dish',
        created_by: actor.id,
        created_at: now,
        reviewed_by: null,
        reviewed_at: null,
        created_entity_id: null,
        reject_reason: null
      }
    });
    created.push(rec);
  }

  return {
    generated: created.length,
    entity_type: entityType,
    generator_mode: mode,
    model: modelName,
    items: created,
    note: mode === 'llm'
      ? `Đã tạo ${created.length} đề xuất bằng ${modelName}. Mọi mục đang ở hàng đợi chờ Admin kiểm tra & duyệt.`
      : `Đã tạo ${created.length} bản nháp chuẩn hóa (${mode}). Mọi mục đang ở hàng đợi chờ Admin kiểm tra & duyệt.`
  };
}

/** External AI Agent or Admin pushes structured proposal(s) directly into the approval queue. */
export async function submitAgentProposal(repo, actor, body) {
  const list = Array.isArray(body.items) ? body.items : [body];
  if (!list.length || list.length > 20) throw new PolicyError(400, 'Cần từ 1 đến 20 đề xuất mỗi lần gửi');

  const [existingDishes, existingPlaces] = await Promise.all([repo.listDishes(), repo.listPlaces()]);
  const fallbackDishId = existingDishes[0]?.id || 'DISH-101';
  const ms = moduleStore(repo);
  const created = [];
  const now = new Date().toISOString();

  for (const item of list) {
    const entityType = item.entity_type === 'place' ? 'place' : item.entity_type === 'place_update' ? 'place_update' : 'dish';
    assertProposalPermission(actor, entityType);
    const rawPayload = item.payload && typeof item.payload === 'object' ? item.payload : item;
    const draft = entityType === 'dish' ? normalizeDishDraft(rawPayload) : normalizePlaceDraft(rawPayload, fallbackDishId);
    if (!draft) throw new PolicyError(400, `Đề xuất ${entityType} thiếu tên hoặc thông tin bắt buộc`);
    const dup = findDuplicate(entityType, draft, existingDishes, existingPlaces);
    const id = `AIP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const rec = await ms.insert({
      module: MODULE_ID,
      kind: KIND,
      id,
      ownerId: actor.id,
      isDemo: false,
      data: {
        entity_type: entityType,
        status: 'pending_review',
        source_agent: cleanText(item.source_agent || body.source_agent, 80) || 'External AI Agent',
        generator_mode: 'external_agent',
        model: cleanText(item.model || body.model, 80) || 'agent-api',
        prompt: cleanText(item.note || item.prompt || body.note, 300) || 'Đề xuất từ AI Agent qua API',
        payload: draft,
        duplicate_warning: dup,
        allergen_checked: entityType === 'dish',
        created_by: actor.id,
        created_at: now,
        reviewed_by: null,
        reviewed_at: null,
        created_entity_id: null,
        reject_reason: null
      }
    });
    created.push(rec);
  }
  return { submitted: created.length, items: created };
}

export async function listAiProposals(repo, q) {
  const ms = moduleStore(repo);
  const status = cleanText(q.get('status') || 'pending_review', 24);
  if (!['pending_review', 'approved', 'rejected', 'all'].includes(status)) {
    throw new PolicyError(400, 'Trạng thái lọc không hợp lệ');
  }
  const type = cleanText(q.get('entity_type') || '', 16);
  const sourceFilter = cleanText(q.get('source') || '', 40);
  const all = (await ms.list(MODULE_ID, KIND))
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .map(p => {
      if (typeof p.confidence_score === 'number' && Array.isArray(p.verification_checks)) return p;
      const rubric = computeDeterministicRubric(p.entity_type || 'dish', p.payload || p.draft || {}, {
        citations: p.source_citations || [],
        duplicate: p.duplicate_warning || null
      });
      return { ...p, ...rubric };
    });
  const counts = {
    pending_review: all.filter(x => x.status === 'pending_review').length,
    approved: all.filter(x => x.status === 'approved').length,
    rejected: all.filter(x => x.status === 'rejected').length,
    total: all.length
  };
  const items = all.filter(x =>
    (status === 'all' || x.status === status) &&
    (!type || x.entity_type === type) &&
    (!sourceFilter || x.source === sourceFilter || (sourceFilter === 'ai_agent' && x.source !== 'community_user' && x.source !== 'merchant_self_register'))
  );
  return { items, counts, status, llm_configured: llmAvailable() };
}

export async function updateAiProposal(repo, id, body, actor = null) {
  const ms = moduleStore(repo);
  const cur = await ms.get(id);
  if (!cur || cur.module !== MODULE_ID || cur.kind !== KIND) throw new PolicyError(404, 'Không tìm thấy đề xuất AI');
  if (actor) assertProposalPermission(actor, cur.entity_type);
  if (cur.status !== 'pending_review') throw new PolicyError(409, 'Chỉ chỉnh sửa được đề xuất đang chờ duyệt');

  const [existingDishes, existingPlaces] = await Promise.all([repo.listDishes(), repo.listPlaces()]);
  const fallbackDishId = existingDishes[0]?.id || 'DISH-101';
  const isDishLike = cur.entity_type === 'dish' || cur.entity_type === 'dish_update';
  const rawPatch = body.payload || body;
  const merged = { ...(cur.payload || cur.draft || {}), ...rawPatch };
  if (!isDishLike && typeof rawPatch.hours_raw === 'string' && rawPatch.hours_raw.trim()) {
    const parsedH = parseVietnameseHours(rawPatch.hours_raw);
    if (parsedH) merged.opening_hours = parsedH;
  }
  const draft = isDishLike ? normalizeDishDraft(merged) : normalizePlaceDraft(merged, fallbackDishId);
  if (!draft) throw new PolicyError(400, 'Dữ liệu chỉnh sửa không hợp lệ');
  if (!isDishLike) {
    if (merged.opening_hours) draft.opening_hours = merged.opening_hours;
    if (merged.hours_raw) draft.hours_raw = merged.hours_raw;
    if (merged.is_paused !== undefined) draft.is_paused = !!merged.is_paused;
  }
  const dup = (cur.entity_type === 'dish_update' || cur.entity_type === 'place_update')
    ? null
    : findDuplicate(cur.entity_type, draft, existingDishes, existingPlaces);
  const rubric = computeDeterministicRubric(cur.entity_type, draft, { citations: cur.source_citations || [], duplicate: dup });
  const next = await ms.update(id, {
    payload: draft,
    duplicate_warning: dup,
    confidence_score: rubric.confidence_score,
    confidence_tier: rubric.confidence_tier,
    verification_checks: rubric.verification_checks,
    updated_at: new Date().toISOString()
  });
  return { proposal: next };
}

export async function decideAiProposal(repo, actor, id, decision, body) {
  const ms = moduleStore(repo);
  const cur = await ms.get(id);
  if (!cur || cur.module !== MODULE_ID || cur.kind !== KIND) throw new PolicyError(404, 'Không tìm thấy đề xuất AI');
  assertProposalPermission(actor, cur.entity_type);
  if (cur.status !== 'pending_review') throw new PolicyError(409, 'Đề xuất này đã được xử lý trước đó');

  const now = new Date().toISOString();
  const reason = cleanText(body.reason, 500);
  if (decision === 'reject') {
    if (reason.length < 3) throw new PolicyError(400, 'Cần nhập lý do từ chối (tối thiểu 3 ký tự)');
    const next = await ms.update(id, {
      status: 'rejected',
      reject_reason: reason,
      reviewed_by: actor.id,
      reviewed_at: now
    });
    if (cur.submitted_by && cur.source === 'community_user') {
      await pushUserNotification(repo, cur.submitted_by, {
        slot: 'community',
        title: `Đóng góp "${cur.payload?.name || cur.draft?.name || id}" chưa đạt xác minh`,
        body: `Lý do từ Admin: ${reason}. Bạn có thể bổ sung thông tin và gửi lại nhé!`,
        link: '/community?tab=reviews',
        meta: { type: 'proposal_rejected', proposal_id: id, entity_type: cur.entity_type }
      });
    }
    return {
      status: 200,
      data: { proposal: next },
      audit: { action: 'REJECT_AI_PROPOSAL', target: id, before: { status: 'pending_review' }, after: { status: 'rejected', reason }, reason }
    };
  }

  // Approve: merge optional last-minute edits, validate through canonical dataEntry.js, write to real DB
  const publishNow = body.publish_now !== false;
  const citationUrl = Array.isArray(cur.source_citations) && cur.source_citations[0]?.url ? String(cur.source_citations[0].url).slice(0, 400) : '';
  const evidence = cleanText(body.evidence, 500) || `Admin ${actor.id} kiểm tra & phê duyệt đề xuất từ ${cur.source_agent}`;
  const approveReason = reason || `Duyệt đề xuất AI ${id} vào kho dữ liệu thật`;

  if (cur.entity_type === 'place_update') {
    const before = await repo.getPlace(cur.target_place_id);
    if (!before) throw new PolicyError(404, 'Không tìm thấy quán gốc cần cập nhật');
    const p = cur.payload || cur.draft || {};
    const latNum = p.lat !== undefined && p.lat !== null && p.lat !== '' ? Number(p.lat) : Number(before.lat);
    const lngNum = p.lng !== undefined && p.lng !== null && p.lng !== '' ? Number(p.lng) : Number(before.lng);
    const parsedHours = p.opening_hours || (p.hours_raw ? parseVietnameseHours(p.hours_raw) : null) || before.opening_hours || DEFAULT_HOURS;
    const resolvedMenu = (Array.isArray(p.menu) && p.menu.length ? p.menu : (before.menu || [])).map(m => ({
      dish_id: m.dish_id,
      name: m.name || '',
      price: Math.max(0, Math.round(Number(m.price) || 0)),
      available: m.available !== false
    }));
    let updatedPlace = await placeInput(repo, {
      name: p.name || before.name,
      address: p.address || before.address,
      phone: p.phone !== undefined ? p.phone : before.phone,
      lat: Number.isFinite(latNum) ? latNum : Number(before.lat),
      lng: Number.isFinite(lngNum) ? lngNum : Number(before.lng),
      has_ac: p.has_ac !== undefined ? !!p.has_ac : !!before.has_ac,
      has_kids_seat: p.has_kids_seat !== undefined ? !!p.has_kids_seat : !!before.has_kids_seat,
      opening_hours: parsedHours,
      menu: resolvedMenu,
      source: { author: `${cur.source_agent || 'Venue Verification Agent'} (Admin duyệt cập nhật)`, url: citationUrl, license: 'Kiểm chứng dữ liệu quán Taste of Vietnam' },
      ...(before.img_key ? { image_source: before.cms?.image_source || { author: 'Taste of Vietnam Catalogue', url: '', license: 'Nội bộ Taste of Vietnam' } } : {}),
      evidence
    }, before);
    if (p.is_paused !== undefined) updatedPlace.is_paused = !!p.is_paused;
    await repo.savePlace(updatedPlace);
    let saved = await repo.getPlace(before.id);
    await repo.saveContentVersion('place', saved.id, saved.cms.version, saved);

    if (publishNow && !saved.is_paused) {
      const verified = verifyPlace(structuredClone(saved), actor, { evidence });
      await repo.savePlace(verified);
      saved = await repo.getPlace(saved.id);
      await repo.saveContentVersion('place', saved.id, saved.cms.version, saved);
    }

    const next = await ms.update(id, {
      status: 'approved',
      reviewed_by: actor.id,
      reviewed_at: now,
      created_entity_id: saved.id,
      published: publishNow && !saved.is_paused
    });
    return {
      status: 200,
      data: { proposal: next, created: saved, published: publishNow && !saved.is_paused },
      audit: {
        action: 'APPROVE_PLACE_UPDATE_PROPOSAL',
        target: saved.id,
        before: { proposal_id: id, place_version: before.cms?.version || 0, is_paused: !!before.is_paused },
        after: { proposal_id: id, entity_id: saved.id, name: saved.name, place_version: saved.cms?.version || 1, is_paused: !!saved.is_paused, verified: publishNow },
        reason: approveReason
      }
    };
  }

  if (cur.entity_type === 'dish_update') {
    const before = await repo.getDish(cur.target_dish_id);
    if (!before) throw new PolicyError(404, 'Không tìm thấy món gốc cần cập nhật');
    const p = cur.payload || {};
    const inferred = inferredDishAllergens({ name: p.name || before.name, ingredients: p.ingredients || before.ingredients });
    // Rule 4: NEVER remove an existing or inferred allergen tag
    const mergedAllergens = [...new Set([...effectiveAllergens(before), ...(p.allergen_tags || []), ...inferred])];
    const updatedDish = dishInput({
      name: p.name || before.name,
      region: normalizeRegion(p.region || before.region),
      ref_price: Math.max(0, Math.round(Number(p.ref_price ?? before.ref_price) || 45000)),
      calories: Math.max(50, Math.round(Number(p.calories ?? before.calories) || 450)),
      prep_minutes: Math.max(5, Math.round(Number(p.prep_minutes ?? before.prep_minutes) || 25)),
      spice_level: Math.max(0, Math.min(3, Math.round(Number(p.spice_level ?? before.spice_level) || 0))),
      meal_slots: (Array.isArray(p.meal_slots) && p.meal_slots.length ? p.meal_slots : Array.isArray(before.meal_slots) && before.meal_slots.length ? before.meal_slots : ['lunch', 'dinner']),
      description: p.description || before.description || '',
      allergen_tags: mergedAllergens,
      ingredients: Array.isArray(p.ingredients) && p.ingredients.length ? p.ingredients : (Array.isArray(before.ingredients) ? before.ingredients : []),
      steps: Array.isArray(p.steps) && p.steps.length ? p.steps : (Array.isArray(before.steps) ? before.steps : []),
      tags: Array.isArray(p.tags) && p.tags.length ? p.tags : (Array.isArray(before.tags) ? before.tags : []),
      source: { author: `${cur.source_agent} (Admin duyệt bổ sung)`, url: citationUrl, license: 'Kiểm duyệt nội bộ Taste of Vietnam' },
      ...(before.img_key ? { image_source: before.cms?.image_source || { author: 'Taste of Vietnam Catalogue', url: '', license: 'Nội bộ Taste of Vietnam' } } : {})
    }, before);
    const patch = Object.fromEntries(Object.entries(updatedDish).filter(([k, v]) => k !== 'id' && JSON.stringify(v) !== JSON.stringify(before[k])));
    await repo.updateDish(before.id, patch);
    let saved = await repo.getDish(before.id);
    await repo.saveContentVersion('dish', saved.id, saved.cms.version, saved);

    if (publishNow) {
      let verified = verifyDish(structuredClone(saved), actor, { allergen_verified: true, diet_verified: true, evidence });
      verified = { ...verified, cms: { ...verified.cms, status: 'published', version: verified.cms.version + 1 } };
      await repo.updateDish(saved.id, { cms: verified.cms, safety_status: verified.safety_status });
      saved = await repo.getDish(saved.id);
      await repo.saveContentVersion('dish', saved.id, saved.cms.version, saved);
    }

    const next = await ms.update(id, {
      status: 'approved',
      reviewed_by: actor.id,
      reviewed_at: now,
      created_entity_id: saved.id,
      published: publishNow
    });
    if (cur.submitted_by && (cur.source === 'community_user' || cur.source === 'community_promoted')) {
      await pushUserNotification(repo, cur.submitted_by, {
        slot: 'community',
        title: `🎉 Góp ý món "${saved.name}" đã được Admin duyệt!`,
        body: 'Cảm ơn bạn đã góp phần làm chuẩn xác kho món ăn Việt (+30 điểm Thổ địa).',
        link: `/dishes/${encodeURIComponent(saved.id)}`,
        meta: { type: 'proposal_approved', proposal_id: id, entity_id: saved.id }
      });
    }
    return {
      status: 200,
      data: { proposal: next, created: saved, published: publishNow },
      audit: {
        action: 'APPROVE_AI_PROPOSAL',
        target: saved.id,
        before: { proposal_id: id, dish_version: before.cms?.version || 0 },
        after: { proposal_id: id, entity_id: saved.id, name: saved.name, dish_version: saved.cms?.version || 1, published: publishNow },
        reason: approveReason
      }
    };
  }

  if (cur.entity_type === 'dish') {
    const p = cur.payload || {};
    const inferred = inferredDishAllergens({ name: p.name, ingredients: p.ingredients });
    const mergedAllergens = [...new Set([...(p.allergen_tags || []), ...inferred])];
    let d = dishInput({
      name: p.name,
      region: p.region,
      ref_price: p.ref_price,
      calories: p.calories,
      prep_minutes: p.prep_minutes,
      spice_level: p.spice_level,
      meal_slots: p.meal_slots,
      description: p.description,
      allergen_tags: mergedAllergens,
      ingredients: p.ingredients,
      steps: p.steps,
      tags: p.tags,
      source: { author: `${cur.source_agent} (Admin duyệt)`, url: citationUrl, license: 'Kiểm duyệt nội bộ Taste of Vietnam' }
    });
    await repo.createDish(d);
    let saved = await repo.getDish(d.id);
    await repo.saveContentVersion('dish', saved.id, saved.cms.version, saved);

    if (publishNow) {
      let verified = verifyDish(structuredClone(saved), actor, { allergen_verified: true, diet_verified: true, evidence });
      verified = { ...verified, cms: { ...verified.cms, status: 'published', version: verified.cms.version + 1 } };
      await repo.updateDish(saved.id, { cms: verified.cms, safety_status: verified.safety_status });
      saved = await repo.getDish(saved.id);
      await repo.saveContentVersion('dish', saved.id, saved.cms.version, saved);
    }

    const next = await ms.update(id, {
      status: 'approved',
      reviewed_by: actor.id,
      reviewed_at: now,
      created_entity_id: saved.id,
      published: publishNow
    });
    if (cur.submitted_by && (cur.source === 'community_user' || cur.source === 'community_promoted')) {
      await pushUserNotification(repo, cur.submitted_by, {
        slot: 'community',
        title: `🎉 Góp ý món "${saved.name}" đã được Admin duyệt!`,
        body: 'Cảm ơn bạn đã góp phần làm chuẩn xác kho món ăn Việt (+30 điểm Thổ địa).',
        link: `/dishes/${encodeURIComponent(saved.id)}`,
        meta: { type: 'proposal_approved', proposal_id: id, entity_id: saved.id }
      });
    }
    return {
      status: 200,
      data: { proposal: next, created: saved, published: publishNow },
      audit: {
        action: 'APPROVE_AI_PROPOSAL',
        target: saved.id,
        before: { proposal_id: id, status: 'pending_review' },
        after: { proposal_id: id, entity_id: saved.id, name: saved.name, published: publishNow },
        reason: approveReason
      }
    };
  }

  // Place approval
  const p = cur.payload || cur.draft || {};
  const existingDishesForMenu = await repo.listDishes();
  const fallbackDish = existingDishesForMenu.find(d => d.category !== 'drink') || existingDishesForMenu[0];
  const resolvedMenu = Array.isArray(p.menu) && p.menu.length
    ? p.menu
    : (fallbackDish ? [{ dish_id: fallbackDish.id, name: fallbackDish.name, price: Number(fallbackDish.ref_price) || 45000, available: true }] : []);
  const sourceAuthor = cur.source_agent || (cur.source === 'merchant_self_register' ? 'Chủ quán tự đăng ký' : 'Đề xuất cộng đồng');
  const latNum = p.lat !== undefined && p.lat !== null && p.lat !== '' ? Number(p.lat) : NaN;
  const lngNum = p.lng !== undefined && p.lng !== null && p.lng !== '' ? Number(p.lng) : NaN;
  let place = await placeInput(repo, {
    name: p.name,
    address: p.address,
    ...(p.phone ? { phone: String(p.phone) } : {}),
    lat: Number.isFinite(latNum) ? latNum : 10.9574,
    lng: Number.isFinite(lngNum) ? lngNum : 106.8426,
    has_ac: p.has_ac === true,
    has_kids_seat: p.has_kids_seat === true,
    opening_hours: p.opening_hours || (p.hours_raw ? parseVietnameseHours(p.hours_raw) : null) || DEFAULT_HOURS,
    menu: resolvedMenu,
    source: { author: `${sourceAuthor} (Admin duyệt)`, url: citationUrl || p.source_url || p.maps_url || '', license: 'Khảo sát kiểm duyệt bởi Admin' },
    evidence
  });
  await repo.savePlace(place);
  let saved = await repo.getPlace(place.id);
  await repo.saveContentVersion('place', saved.id, saved.cms.version, saved);

  if (publishNow) {
    const verified = verifyPlace(structuredClone(saved), actor, { evidence });
    await repo.savePlace(verified);
    saved = await repo.getPlace(saved.id);
    await repo.saveContentVersion('place', saved.id, saved.cms.version, saved);
  }

  // Auto-grant owner membership when a merchant self-registered this restaurant
  let autoMembershipId = null;
  if (cur.source === 'merchant_self_register' && cur.submitted_by) {
    const submitter = await repo.getUser(cur.submitted_by);
    const existingMem = (await ms.list('M6', 'membership', { where: m => m.user_id === cur.submitted_by && (m.place_ids || []).includes(saved.id) }))[0];
    if (!existingMem) {
      const memRec = await ms.insert({
        module: 'M6',
        kind: 'membership',
        ownerId: cur.submitted_by,
        isDemo: false,
        data: {
          user_id: cur.submitted_by,
          phone: submitter?.phone || p.phone || null,
          name: submitter?.display_name || p.source?.author || p.name,
          title: 'Chủ quán',
          role: 'owner',
          place_ids: [saved.id],
          granted_from_proposal: id,
          linked_at: now
        }
      });
      autoMembershipId = memRec.id;
    }
    if (submitter && (submitter.role === 'user' || submitter.role === 'consumer') && !submitter.guest) {
      await repo.setUserRole(submitter.id, 'merchant');
    }
  }

  const next = await ms.update(id, {
    status: 'approved',
    reviewed_by: actor.id,
    reviewed_at: now,
    created_entity_id: saved.id,
    ...(autoMembershipId ? { auto_membership_id: autoMembershipId } : {}),
    published: publishNow
  });
  if (cur.submitted_by && cur.source === 'community_user') {
    await pushUserNotification(repo, cur.submitted_by, {
      slot: 'community',
      title: `🎉 Quán "${saved.name}" bạn đề xuất đã lên bản đồ!`,
      body: 'Admin đã xác minh và đưa quán vào danh mục Taste of Vietnam (+30 điểm Thổ địa).',
      link: '/nearby',
      meta: { type: 'proposal_approved', proposal_id: id, entity_id: saved.id }
    });
  }
  return {
    status: 200,
    data: { proposal: next, created: saved, published: publishNow },
    audit: {
      action: 'APPROVE_AI_PROPOSAL',
      target: saved.id,
      before: { proposal_id: id, status: 'pending_review' },
      after: { proposal_id: id, entity_id: saved.id, name: saved.name, verified: publishNow },
      reason: approveReason
    }
  };
}

/** Bulk Dish Import (JSON array or CSV) with Dry-Run & automatic Lá Guard allergen inference. */
export async function importDishesBulk(repo, actor, body) {
  const dryRun = body.dry_run === true;
  const autoPublish = body.auto_publish === true;
  let rawItems = [];

  if (Array.isArray(body.items)) {
    rawItems = body.items;
  } else if (typeof body.csv === 'string' && body.csv.trim()) {
    const lines = body.csv.trim().split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) throw new PolicyError(400, 'CSV cần có dòng tiêu đề và ít nhất 1 dòng món ăn');
    const splitCsvLine = line => {
      const cells = [];
      let cur = '', inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === ',' && !inQ) {
          cells.push(cur.trim()); cur = '';
        } else cur += ch;
      }
      cells.push(cur.trim());
      return cells;
    };
    const headers = splitCsvLine(lines[0]).map(h => h.toLowerCase());
    for (const line of lines.slice(1).slice(0, 50)) {
      const cols = splitCsvLine(line);
      const row = {};
      headers.forEach((h, i) => { row[h] = cols[i] ?? ''; });
      rawItems.push({
        name: row.name,
        region: row.region || 'Miền Nam',
        ref_price: Number(row.ref_price || row.price) || 45000,
        calories: Number(row.calories) || 450,
        prep_minutes: Number(row.prep_minutes) || 25,
        description: row.description || '',
        ingredients: row.ingredients ? row.ingredients.split(';').map(s => s.trim()).filter(Boolean) : undefined,
        steps: row.steps ? row.steps.split(';').map(s => s.trim()).filter(Boolean) : undefined,
        allergen_tags: row.allergen_tags ? row.allergen_tags.split(';').map(s => s.trim()).filter(Boolean) : []
      });
    }
  } else {
    throw new PolicyError(400, 'Cần truyền mảng items hoặc chuỗi csv để nhập món hàng loạt');
  }

  if (rawItems.length > 50) throw new PolicyError(400, 'Tối đa 50 món mỗi lần nhập');

  const existing = await repo.listDishes();
  const valid = [];
  const duplicates = [];
  const errors = [];

  rawItems.forEach((r, idx) => {
    const draft = normalizeDishDraft(r);
    if (!draft) {
      errors.push({ row: idx + 1, error: 'Thiếu tên món hợp lệ' });
      return;
    }
    const dup = findDuplicate('dish', draft, existing, []);
    if (dup) {
      duplicates.push({ row: idx + 1, name: draft.name, existing: dup });
      return;
    }
    valid.push(draft);
  });

  if (dryRun) {
    return {
      status: 200,
      data: {
        dry_run: true,
        total_rows: rawItems.length,
        would_create: valid.length,
        duplicates,
        errors,
        preview: valid.map(v => ({
          name: v.name,
          region: v.region,
          ref_price: v.ref_price,
          calories: v.calories,
          allergen_tags: v.allergen_tags,
          inferred_allergens: v.inferred_allergens
        }))
      }
    };
  }

  const created = [];
  for (const draft of valid) {
    const d = dishInput({
      ...draft,
      source: { author: `Admin Bulk Import (${actor.id})`, url: '', license: 'Nội bộ Taste of Vietnam' }
    });
    await repo.createDish(d);
    let saved = await repo.getDish(d.id);
    await repo.saveContentVersion('dish', saved.id, saved.cms.version, saved);
    if (autoPublish) {
      let verified = verifyDish(structuredClone(saved), actor, {
        allergen_verified: true,
        diet_verified: true,
        evidence: 'Xác minh khi nhập hàng loạt tại Admin CMS'
      });
      verified = { ...verified, cms: { ...verified.cms, status: 'published', version: verified.cms.version + 1 } };
      await repo.updateDish(saved.id, { cms: verified.cms, safety_status: verified.safety_status });
      saved = await repo.getDish(saved.id);
      await repo.saveContentVersion('dish', saved.id, saved.cms.version, saved);
    }
    created.push(saved);
  }

  return {
    status: 200,
    data: { dry_run: false, created: created.length, duplicates, errors, items: created },
    audit: {
      action: 'IMPORT_DISHES',
      target: 'dishes',
      before: null,
      after: { ids: created.map(c => c.id), auto_publish: autoPublish },
      reason: cleanText(body.reason, 500) || `Nhập hàng loạt ${created.length} món từ Admin CMS`
    }
  };
}

/** AI-assisted enrichment of an existing dish (steps, description, ingredients, Lá Guard check) -> pending Admin approval. */
export async function enrichDishWithAi(repo, actor, body) {
  const dishId = cleanText(body.dish_id, 48);
  if (!dishId) throw new PolicyError(400, 'Cần dish_id của món cần AI bổ sung công thức');
  const dish = await repo.getDish(dishId);
  if (!dish) throw new PolicyError(404, 'Không tìm thấy món ăn trong danh mục');

  const focus = cleanText(body.focus, 300) || 'Bổ sung mô tả hấp dẫn, chuẩn hóa định lượng nguyên liệu 2 người và chi tiết 3 bước nấu ngắn gọn dễ làm';
  let mode = 'local_enrichment_draft';
  let modelName = 'local-recipe-enricher-v1';
  let enrichedRaw = null;

  if (llmAvailable()) {
    const sys = `Bạn là đầu bếp & biên tập viên ẩm thực Việt cho Taste of Vietnam.
Hãy làm giàu công thức cho món ăn hiện có và trả về JSON duy nhất:
{"description":"...","prep_minutes":25,"ingredients":[{"name":"...","amount":200,"unit":"g"}],"steps":[{"title":"...","text":"...","duration_min":10}],"allergen_tags":[]}
Quy tắc: giữ trung thực món Việt gốc, 3–4 bước nấu rõ ràng, không xóa dị nguyên cũ.`;
    const res = await chatCompletion({
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: `Món: ${dish.name} (${dish.region || 'Việt Nam'})\nMô tả hiện tại: ${dish.description || ''}\nNguyên liệu hiện có: ${JSON.stringify(dish.ingredients || [])}\nYêu cầu: ${focus}` }
      ],
      json: true,
      maxTokens: 1200,
      temperature: 0.25
    });
    if (res.ok) {
      try {
        enrichedRaw = JSON.parse(res.content);
        mode = 'llm';
        modelName = res.model || 'llm';
      } catch {
        enrichedRaw = null;
      }
    }
  }

  const baseIngredients = Array.isArray(dish.ingredients) && dish.ingredients.length
    ? dish.ingredients.map(i => ({ name: i.name || String(i), amount: Number(i.amount) || 150, unit: i.unit || 'g' }))
    : [
      { name: `Nguyên liệu chính (${dish.name})`, amount: 250, unit: 'g' },
      { name: 'Hành tím, tỏi & gia vị cơ bản', amount: 30, unit: 'g' },
      { name: 'Rau thơm ăn kèm', amount: 80, unit: 'g' }
    ];

  const baseSteps = Array.isArray(dish.steps) && dish.steps.length >= 3
    ? dish.steps
    : [
      { step: 1, title: 'Sơ chế & ướp chuẩn vị', text: `Rửa sạch và cắt miếng vừa ăn các nguyên liệu của ${dish.name}, ướp nhẹ gia vị 10 phút cho thấm đều.`, duration_min: 10 },
      ...(Array.isArray(dish.steps) && dish.steps.length
        ? dish.steps.map((s, idx) => ({ step: idx + 2, title: s.title || `Chế biến bước ${idx + 1}`, text: s.text || s.title, duration_min: Number(s.duration_min) || 10 }))
        : [{ step: 2, title: 'Nấu chín giữ độ ngọt tự nhiên', text: `Đun lửa vừa đến khi ${dish.name} chín mềm dậy mùi thơm, nêm nếm lại cho vừa khẩu vị gia đình.`, duration_min: 15 }]),
      { step: (Array.isArray(dish.steps) ? dish.steps.length : 1) + 2, title: 'Hoàn thiện & thưởng thức nóng', text: `Trình bày ${dish.name} ra tô/đĩa, thêm rau thơm hoặc tiêu xay và dùng ngay khi còn nóng.`, duration_min: 3 }
    ];

  const draft = normalizeDishDraft({
    name: dish.name,
    region: dish.region || 'Toàn quốc',
    ref_price: dish.ref_price,
    calories: dish.calories,
    prep_minutes: enrichedRaw?.prep_minutes || dish.prep_minutes || baseSteps.reduce((s, x) => s + (Number(x.duration_min) || 5), 0),
    spice_level: dish.spice_level ?? 1,
    meal_slots: dish.meal_slots,
    description: cleanText(enrichedRaw?.description, 600) || (dish.description && dish.description.length >= 50
      ? dish.description
      : `${dish.name} chuẩn vị ${dish.region || 'Việt Nam'}, nguyên liệu tươi dễ tìm, hương vị hài hòa phù hợp bữa cơm gia đình.`),
    ingredients: Array.isArray(enrichedRaw?.ingredients) && enrichedRaw.ingredients.length ? enrichedRaw.ingredients : baseIngredients,
    steps: Array.isArray(enrichedRaw?.steps) && enrichedRaw.steps.length ? enrichedRaw.steps : baseSteps,
    allergen_tags: [...new Set([...effectiveAllergens(dish), ...cleanAllergens(enrichedRaw?.allergen_tags)])]
  });

  const ms = moduleStore(repo);
  const id = `AIP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const rec = await ms.insert({
    module: MODULE_ID,
    kind: KIND,
    id,
    ownerId: actor.id,
    isDemo: false,
    data: {
      entity_type: 'dish_update',
      target_dish_id: dish.id,
      status: 'pending_review',
      source_agent: 'AI Recipe Enricher',
      generator_mode: mode,
      model: modelName,
      prompt: focus,
      before_snapshot: {
        name: dish.name,
        description: dish.description || '',
        ingredients_count: (dish.ingredients || []).length,
        steps_count: (dish.steps || []).length,
        allergen_tags: effectiveAllergens(dish)
      },
      payload: draft,
      duplicate_warning: null,
      allergen_checked: true,
      created_by: actor.id,
      created_at: new Date().toISOString(),
      reviewed_by: null,
      reviewed_at: null,
      created_entity_id: null,
      reject_reason: null
    }
  });
  return { status: 201, data: { proposal: rec, note: `Đã tạo bản đề xuất làm giàu công thức cho "${dish.name}" — chờ Admin duyệt.` } };
}

/** Batch approve up to 20 pending AI proposals in one transaction. */
export async function batchApproveAiProposals(repo, actor, body) {
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(x => cleanText(x, 48)).filter(Boolean))] : [];
  if (!ids.length || ids.length > 20) throw new PolicyError(400, 'Chọn từ 1 đến 20 đề xuất AI để duyệt hàng loạt');
  const publishNow = body.publish_now !== false;
  const reason = cleanText(body.reason, 500) || `Duyệt hàng loạt ${ids.length} đề xuất AI`;

  const approved = [];
  const skipped = [];
  const useSavepoint = repo.kind === 'postgres' && repo.inAtomic && typeof repo.q === 'function';
  let spIdx = 0;
  for (const id of ids) {
    const sp = `sp_batch_${++spIdx}`;
    try {
      if (useSavepoint) await repo.q(`SAVEPOINT ${sp}`);
      const r = await decideAiProposal(repo, actor, id, 'approve', { publish_now: publishNow, reason });
      if (useSavepoint) await repo.q(`RELEASE SAVEPOINT ${sp}`);
      approved.push({ proposal_id: id, entity_id: r.data.created?.id, name: r.data.created?.name });
    } catch (e) {
      if (useSavepoint) {
        try { await repo.q(`ROLLBACK TO SAVEPOINT ${sp}`); } catch { /* ignore */ }
      }
      skipped.push({ proposal_id: id, error: e?.message || 'Không thể duyệt' });
    }
  }
  return {
    status: 200,
    data: { approved_count: approved.length, skipped_count: skipped.length, approved, skipped, published: publishNow },
    audit: {
      action: 'BATCH_APPROVE_AI_PROPOSALS',
      target: 'ai_proposals',
      before: { requested_ids: ids },
      after: { approved_count: approved.length, entity_ids: approved.map(a => a.entity_id) },
      reason
    }
  };
}
