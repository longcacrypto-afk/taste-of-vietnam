import test from 'node:test';
import assert from 'node:assert/strict';
import { localExtras, runMamChat, profileContextSummary } from '../src/services/mamAi.js';
import { computeDishPopularity } from '../src/services/mamPopularity.js';
import { validateTalkReply } from '../src/services/mamTalk.js';
import { suggestFromIngredients, visionReply } from '../src/services/mamVision.js';
import { LLM_PROVIDER_PRESETS } from '../src/services/llmClient.js';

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

test('Măm AI popularity intelligence ranks real community picks & attaches popularity badge (never fabricates)', async () => {
  const fakeRepo = {
    listPopularDishPicks: async () => [
      { dish_id: 'MCP-A054', eaten_count: 5, liked_count: 3 },
      { dish_id: 'MCP-M002', eaten_count: 1, liked_count: 0 },
    ],
  };
  const fakeMs = {
    list: async (mod, kind) => {
      if (mod === 'M12' && kind === 'dish_rating') return [{ dish_id: 'MCP-A054', rating: 5 }, { dish_id: 'MCP-A054', rating: 4 }];
      if (mod === 'M2' && kind === 'cook_log') return [{ dish_id: 'MCP-A054' }];
      return [];
    },
  };
  const pop = await computeDishPopularity(fakeRepo, fakeMs);
  assert.equal(pop.get('MCP-A054').picks_count, 9);
  assert.equal(pop.get('MCP-A054').avg_rating, 4.5);
  assert.equal(pop.get('MCP-A054').is_popular, true);
  assert.equal(pop.get('MCP-B001'), undefined, 'unpicked dishes get zero/no fabricated counts');

  assert.equal(localExtras('Món nào đang được nhiều người chọn nhất?').wants_popular, true);
  const res = await runMamChat(mockView, 'Món nào đang được nhiều người chọn nhất?', {
    llmBudget: 0,
    popularity: pop,
  });
  assert.equal(res.options[0].dish_id, 'MCP-A054', 'most-picked dish ranks #1 when wants_popular is true');
  assert.equal(res.options[0].popularity.picks_count, 9);
  assert.equal(res.options[0].popularity.avg_rating, 4.5);
  assert.ok(res.understood_filters.some((f) => f.includes('nhiều người chọn')));
});

test('Măm AI deep profile personalization: PII-free summary & household eating-together allergy hard filter', async () => {
  const hhView = {
    ...mockView,
    userProfile: {
      ...mockView.userProfile,
      name: 'Anh Long Bí Mật',
      phone: '0901234567',
      regions: ['bac'],
      diet_mode: 'eat_clean',
      cook_max_minutes: 30,
      household: [
        { id: 'hh-kid1', name: 'Bé Na', age_group: 'child', eats_with: true, allergies: ['fish'], allergy_consent: true },
      ],
    },
  };
  const ctx = profileContextSummary(hhView.userProfile);
  assert.equal(JSON.stringify(ctx).includes('Long'), false, 'never leaks user name');
  assert.equal(JSON.stringify(ctx).includes('0901234567'), false, 'never leaks phone');
  assert.equal(ctx.household_has_kids, true);
  assert.ok(ctx.hard_allergies.includes('fish'));
  assert.ok(ctx.preferred_regions.includes('miền Bắc'));

  // MCP-M002 (Phở gà) has allergen_tags: ['fish'] → MUST be hard-filtered because household kid eats together!
  const res = await runMamChat(hhView, 'Tự nấu ăn vặt hoặc món tối nay', { llmBudget: 0 });
  assert.equal(res.options.some((o) => o.dish_id === 'MCP-M002'), false, 'household allergy must hard-filter dish');
});

test('Măm AI multi-turn conversation compares last suggested dishes & validateTalkReply permits contextDishes', async () => {
  const session = {
    turns: [
      {
        query: 'Gợi ý món hôm nay',
        intent: { party_size: 2, per_person_budget_vnd: 60000, meal_slot: 'lunch', mode: 'cook' },
        option_dish_ids: ['MCP-M002', 'MCP-A054'],
        exclude_dish_ids: [],
        reply: 'Măm gợi ý Phở gà và Chuối nếp nướng.',
        talk: { kind: 'food_request' },
        at: new Date().toISOString(),
      },
    ],
  };
  const res = await runMamChat(mockView, 'So sánh các món vừa gợi ý giúp mình chọn với', { session, llmBudget: 0 });
  assert.equal(res.kind, 'food_question');
  assert.match(res.assistant_message, /Phở gà/);
  assert.match(res.assistant_message, /Chuối nếp nướng/);

  // validateTalkReply allows discussing multiple contextDishes & ordinals 1..3, still blocks prices/places
  const okReply = validateTalkReply(
    'Món 1 là Phở gà (20 phút, không cay) nhẹ bụng hơn, còn món 2 Chuối nếp nướng (15 phút) hợp ăn xế nhé!',
    {
      view: mockView,
      facts: null,
      contextDishes: [
        { dish_id: 'MCP-M002', dish_name: 'Phở gà', prep_minutes: 20 },
        { dish_id: 'MCP-A054', dish_name: 'Chuối nếp nướng', prep_minutes: 15 },
      ],
    }
  );
  assert.equal(okReply.ok, true);
  const badPrice = validateTalkReply('Phở gà chỉ 45.000đ thôi!', {
    view: mockView,
    contextDishes: [{ dish_id: 'MCP-M002', dish_name: 'Phở gà' }],
  });
  assert.equal(badPrice.ok, false);
});

test('Măm AI ingredient photo excludes base sauces (MCP-B*), matches aliases, and previews dishes before confirm', () => {
  // User photo has Đường + Đùi gà (alias -> Thịt gà): must match Phở gà, MUST NOT suggest Nước màu (MCP-B001)
  const res = suggestFromIngredients(mockView, ['Đường', 'Đùi gà']);
  assert.ok(res.suggestions.some((s) => s.dish_id === 'MCP-M002'), 'alias Đùi gà matches Thịt gà in Phở gà');
  assert.equal(res.suggestions.some((s) => s.dish_id === 'MCP-B001'), false, 'never suggests base sauce MCP-B001');

  const vr = visionReply(
    { type: 'ingredients', items: [{ name_vi: 'Đùi gà', qty_estimate: 2, unit: 'miếng' }], summary: 'Nguyên liệu bếp' },
    mockView
  );
  assert.equal(vr.vision.needs_confirm, true);
  assert.ok(Array.isArray(vr.vision.preview_suggestions) && vr.vision.preview_suggestions.some((s) => s.dish_id === 'MCP-M002'));
});

test('River AI preset exists in LLM_PROVIDER_PRESETS with zero hardcoded secrets', () => {
  const river = LLM_PROVIDER_PRESETS.find((p) => p.id === 'river');
  assert.ok(river);
  assert.equal(river.base_url, 'https://api.river.ai/v1');
  assert.equal(river.api_format, 'openai');
  assert.equal('api_key' in river, false, 'preset must never contain an API key');
});
