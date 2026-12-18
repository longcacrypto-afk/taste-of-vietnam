import test from 'node:test';
import assert from 'node:assert/strict';
import { localExtras, runMamChat } from '../src/services/mamAi.js';

const mockView = {
  userProfile: {
    id: 'u-test',
    hard_allergies: ['peanut'],
    diet_mode: 'balanced',
    lat: 10.9574,
    lng: 106.8427,
    radius_m: 5000,
    budget_max: 200000,
  },
  dishes: [
    {
      id: 'MCP-B001',
      name: 'Nước màu',
      region: 'toan_quoc',
      category: 'dish',
      is_soup: false,
      meal_slots: ['snack', 'lunch', 'dinner'],
      ref_price: 0,
      market_cost_base: 0,
      base_servings: 2,
      prep_minutes: 10,
      spice_level: 0,
      allergen_tags: [],
      diet_flags: ['balanced'],
      safety_status: 'approved',
      ingredients: [{ name: 'Đường', amount: 100, unit: 'g' }],
      steps: [{ step: 1, title: 'Thắng đường', text: 'Thắng đường', duration_min: 5 }],
      recipe_meta: { group_type: 'ingredient_base' },
      tags: ['Nguyên liệu cơ bản'],
    },
    {
      id: 'MCP-M002',
      name: 'Phở gà',
      region: 'bac',
      category: 'dish',
      is_soup: true,
      meal_slots: ['breakfast', 'lunch', 'dinner'],
      ref_price: 0,
      market_cost_base: 0,
      base_servings: 2,
      prep_minutes: 20,
      spice_level: 0,
      allergen_tags: ['fish'],
      diet_flags: ['balanced'],
      safety_status: 'approved',
      ingredients: [{ name: 'Thịt gà', amount: 400, unit: 'g' }],
      steps: [{ step: 1, title: 'Luộc gà', text: 'Luộc gà', duration_min: 20 }],
      recipe_meta: { group_type: 'soup' },
      tags: ['Món nước'],
    },
    {
      id: 'MCP-A054',
      name: 'Chuối nếp nướng',
      region: 'nam',
      category: 'dish',
      is_soup: false,
      meal_slots: ['snack'],
      ref_price: 0,
      market_cost_base: 0,
      base_servings: 2,
      prep_minutes: 15,
      spice_level: 0,
      allergen_tags: [],
      diet_flags: ['balanced'],
      safety_status: 'approved',
      ingredients: [{ name: 'Chuối sứ', amount: 3, unit: 'trái' }],
      steps: [{ step: 1, title: 'Nướng chuối', text: 'Nướng chuối', duration_min: 15 }],
      recipe_meta: { group_type: 'snack' },
      tags: ['Ăn vặt'],
    },
    {
      id: 'MCP-N018',
      name: 'Cà phê muối',
      region: 'trung',
      category: 'drink',
      is_soup: false,
      meal_slots: ['snack'],
      ref_price: 0,
      market_cost_base: 0,
      base_servings: 2,
      prep_minutes: 5,
      spice_level: 0,
      allergen_tags: ['dairy'],
      diet_flags: ['balanced'],
      safety_status: 'approved',
      ingredients: [{ name: 'Cà phê', amount: 25, unit: 'g' }],
      steps: [{ step: 1, title: 'Pha cà phê', text: 'Pha cà phê', duration_min: 5 }],
      recipe_meta: { group_type: 'drink' },
      tags: ['Đồ uống'],
    },
  ],
  places: [],
  campaigns: [],
  suggestionHistory: [],
};

test('Măm AI localExtras detects snack intent and max prep minutes', () => {
  const e1 = localExtras('Chiều nay ăn vặt gì nấu nhanh 20 phút ở miền Nam?');
  assert.equal(e1.wants_snack, true);
  assert.equal(e1.max_prep_min, 20);
  assert.equal(e1.region, 'nam');

  const e2 = localExtras('Tối nay bận quá, món nào siêu nhanh?');
  assert.equal(e2.max_prep_min, 25);
});

test('Măm AI excludes base seasoning recipes (MCP-B*) from meal suggestions, never prints 0đ, and returns understood_filters', async () => {
  const res = await runMamChat(mockView, 'Tối nay tự nấu món nước miền Bắc nhanh 20 phút cho 2 người', {
    llmBudget: 0,
  });
  assert.ok(Array.isArray(res.understood_filters));
  assert.ok(res.understood_filters.some((f) => f.includes('2 người')));
  assert.ok(res.understood_filters.some((f) => f.includes('Món nước')));
  assert.ok(res.understood_filters.some((f) => f.includes('≤ 20 phút')));
  assert.ok(res.understood_filters.some((f) => f.includes('Lá Guard')));

  // Must include Phở gà, must NOT suggest Nước màu (base) or Cà phê muối (drink)
  assert.ok(res.options.some((o) => o.dish_id === 'MCP-M002'));
  assert.equal(res.options.some((o) => o.dish_id === 'MCP-B001'), false);
  assert.equal(res.options.some((o) => o.dish_id === 'MCP-N018'), false);

  // Must NEVER display literal "0đ" for unpriced MCP recipes
  assert.equal(/(?:^|[^\d.])0đ\b/.test(res.assistant_message), false);
  assert.equal(res.assistant_message.includes('~0đ'), false);
});
