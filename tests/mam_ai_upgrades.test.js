import test from 'node:test';
import assert from 'node:assert/strict';
import { localExtras, runMamChat, profileContextSummary } from '../src/services/mamAi.js';
import { computeDishPopularity, dedupeCandidatesByName, isDishVerifiedBadge } from '../src/services/mamPopularity.js';
import { validateTalkReply } from '../src/services/mamTalk.js';
import { suggestFromIngredients, visionReply } from '../src/services/mamVision.js';
import { LLM_PROVIDER_PRESETS } from '../src/services/llmClient.js';
import { runDishImageAccuracyAudit } from '../src/services/agentIngestion.js';
import { createInitialStore } from '../src/data/seed.js';
import { getRepository } from '../src/db/repository.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest } from './helpers/auth.js';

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

test('Măm AI ingredient query ("có thịt heo làm món gì") strictly prioritizes pork main dishes over snacks/unrelated meats', async () => {
  const porkView = {
    ...mockView,
    dishes: [
      ...mockView.dishes,
      {
        id: 'MCP-M036', name: 'Thịt kho trứng', region: 'nam', category: 'dish', is_soup: false,
        meal_slots: ['lunch', 'dinner'], ref_price: 0, market_cost_base: 0, base_servings: 2, prep_minutes: 45, spice_level: 0,
        allergen_tags: ['egg', 'fish'], diet_flags: ['balanced'], safety_status: 'approved',
        ingredients: [{ name: 'Thịt ba chỉ', amount: 400, unit: 'g' }, { name: 'Trứng cút', amount: 10, unit: 'quả' }],
        steps: [{ step: 1, title: 'Kho thịt', text: 'Kho thịt ba chỉ với trứng', duration_min: 40 }],
      },
      {
        id: 'MCP-M005', name: 'Bún chả', region: 'bac', category: 'dish', is_soup: false,
        meal_slots: ['lunch', 'dinner'], ref_price: 0, market_cost_base: 0, base_servings: 2, prep_minutes: 40, spice_level: 0,
        allergen_tags: ['fish'], diet_flags: ['balanced'], safety_status: 'approved',
        ingredients: [{ name: 'Thịt ba rọi thái mỏng', amount: 300, unit: 'g' }, { name: 'Thịt xay', amount: 200, unit: 'g' }],
        steps: [{ step: 1, title: 'Nướng thịt', text: 'Nướng thịt chả', duration_min: 30 }],
      },
      {
        id: 'MCP-A001', name: 'Nem chua rán', region: 'bac', category: 'dish', is_soup: false,
        meal_slots: ['snack'], ref_price: 0, market_cost_base: 0, base_servings: 2, prep_minutes: 60, spice_level: 0,
        allergen_tags: [], diet_flags: ['balanced'], safety_status: 'approved',
        ingredients: [{ name: 'Thịt nạc vai xay', amount: 200, unit: 'g' }, { name: 'Bì heo', amount: 100, unit: 'g' }],
        steps: [{ step: 1, title: 'Rán nem', text: 'Rán giòn', duration_min: 15 }],
      },
    ],
  };
  // Even with a stale previous session wanting soup+popular, asking "có thịt heo làm món gì" must start fresh and pick pork main dishes!
  const staleSession = {
    turns: [{
      query: 'Món nước nhiều người chọn nhất',
      intent: { party_size: 1, per_person_budget_vnd: 50000, meal_slot: 'breakfast', mode: 'both', soup: true, wants_popular: true },
      option_dish_ids: ['MCP-M002'], exclude_dish_ids: [], talk: { kind: 'food_request' }, at: new Date().toISOString()
    }]
  };
  const res = await runMamChat(porkView, 'anh đang có thịt heo khổ làm món gì đây em', { session: staleSession, llmBudget: 0 });
  assert.ok(res.options.length >= 2);
  assert.equal(res.options[0].dish_id, 'MCP-M036', 'Thịt kho trứng must rank #1 for raw pork');
  assert.equal(res.options.some((o) => o.dish_id === 'MCP-M002'), false, 'must NOT suggest chicken Phở gà for pork query');
  assert.ok(res.understood_filters.some((f) => f.includes('Thịt heo')));
});

test('Duplicate same-name dishes prioritize the highest-rated version first', async () => {
  const dupView = {
    ...mockView,
    dishes: [
      {
        id: 'DISH-DUP-LOW', name: 'Thịt kho tàu', region: 'nam', category: 'dish', is_soup: false,
        meal_slots: ['lunch', 'dinner'], ref_price: 45000, market_cost_base: 80000, base_servings: 2, prep_minutes: 45, spice_level: 0,
        allergen_tags: ['egg', 'fish'], diet_flags: ['balanced'], safety_status: 'approved',
        ingredients: [{ name: 'Thịt ba chỉ', amount: 400, unit: 'g' }],
        steps: [{ step: 1, title: 'Kho', text: 'Kho thịt', duration_min: 40 }],
      },
      {
        id: 'DISH-DUP-HIGH', name: 'Thịt kho tàu', region: 'nam', category: 'dish', is_soup: false,
        meal_slots: ['lunch', 'dinner'], ref_price: 45000, market_cost_base: 80000, base_servings: 2, prep_minutes: 45, spice_level: 0,
        allergen_tags: ['egg', 'fish'], diet_flags: ['balanced'], safety_status: 'approved',
        cms: { status: 'published', verified_badge: true, image_verified: true, verified_at: '2026-12-18T00:00:00Z', verified_by: 'admin-1' },
        ingredients: [{ name: 'Thịt ba chỉ', amount: 400, unit: 'g' }],
        steps: [{ step: 1, title: 'Kho', text: 'Kho thịt ngon', duration_min: 40 }],
      },
    ],
  };
  const pop = new Map([
    ['DISH-DUP-LOW', { dish_id: 'DISH-DUP-LOW', avg_rating: 2.5, ratings_count: 4, picks_count: 1, popularity_score: 3 }],
    ['DISH-DUP-HIGH', { dish_id: 'DISH-DUP-HIGH', avg_rating: 4.9, ratings_count: 8, picks_count: 6, popularity_score: 20, is_popular: true }],
  ]);
  const res = await runMamChat(dupView, 'Gợi ý món thịt kho tàu tự nấu', { llmBudget: 0, popularity: pop });
  assert.equal(res.options.length, 1, 'duplicate name is deduplicated to 1 winning variant');
  assert.equal(res.options[0].dish_id, 'DISH-DUP-HIGH', 'highest-rated version wins');
  assert.equal(res.options[0].verified_badge, true);
  assert.equal(isDishVerifiedBadge(dupView.dishes[1]), true);
});

test('Admin AI Image Accuracy Audit verifies matching images, grants verified badge, & catches mismatches', async () => {
  const store = createInitialStore();
  const repo = getRepository(store);
  const actor = { id: 'admin-1', role: 'super_admin' };
  const fakeFetch = async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({
      model: 'mock-vision',
      choices: [{
        message: {
          content: JSON.stringify({
            matches_dish: true,
            accuracy_score: 94,
            detected_subject_vi: 'Tô phở bò tái nạm hành lá',
            issue_vi: null,
            recommendation: 'approve',
          }),
        },
      }],
    }),
  });
  const savedKey = process.env.LLM_API_KEY;
  process.env.LLM_API_KEY = 'test-key-mock';
  try {
    const out = await runDishImageAccuracyAudit(repo, actor, { dish_id: 'DISH-101', apply_verified: true, _fetch: fakeFetch });
    assert.equal(out.summary.matched, 1);
    assert.equal(out.summary.verified_badge_granted, 1);
    assert.equal(out.items[0].accuracy_score, 94);
    assert.equal(out.items[0].verified_badge, true);
    const updated = await repo.getDish('DISH-101');
    assert.equal(updated.cms.verified_badge, true);
    assert.equal(updated.cms.image_verified, true);
  } finally {
    if (savedKey === undefined) delete process.env.LLM_API_KEY;
    else process.env.LLM_API_KEY = savedKey;
  }
});

test('User can report wrong dish image via /api/v1/dishes/:id/suggest-edit', async () => {
  const store = createInitialStore();
  const g = await guest(store);
  const r = await handleApiRequest(
    store,
    'POST',
    '/api/v1/dishes/DISH-101/suggest-edit',
    new URLSearchParams(),
    { feedback_type: 'wrong_image', wrong_image: true, note: 'Ảnh đang hiển thị không khớp món' },
    g.headers
  );
  assert.equal(r.status, 201);
  assert.equal(r.data.status, 'pending_review');
});

test('Măm AI consult-first: casual openers & consultation chat first (0 dish cards), then carry context into suggestions', async () => {
  // 1. Casual opener / mood / consultation MUST NOT dump 3 dish cards immediately
  for (const opener of [
    'Chào em, nay trời mưa anh hơi ngán cơm quá',
    'Anh muốn trao đổi tư vấn bữa tối chút em ơi',
    'Nhà anh có 2 bé nhỏ, tối nay chưa biết ăn kiểu gì',
    'Đói bụng quá em ơi',
  ]) {
    const res = await runMamChat(mockView, opener, { llmBudget: 0 });
    assert.equal(res.kind, 'consult', `opener "${opener}" should consult first, got ${res.kind}`);
    assert.equal(res.options.length, 0, `opener "${opener}" must not dump dish cards prematurely`);
    assert.ok(res.quick_replies.length >= 2);
  }

  // 2. Follow-up after consult carries kids/no-spice context straight into real recommendations
  const t1 = await runMamChat(mockView, 'Nhà anh có 2 bé nhỏ, tối nay chưa biết ăn kiểu gì', { llmBudget: 0 });
  assert.equal(t1.kind, 'consult');
  assert.equal(t1.options.length, 0);
  const session = { turns: [t1.turn] };
  const t2 = await runMamChat(mockView, 'Tự nấu tại nhà tầm 150k nhé', { session, llmBudget: 0 });
  assert.equal(t2.kind, 'food_request');
  assert.ok(t2.options.length > 0);
  assert.equal(t2.intent.has_kids, true, 'must carry has_kids from consult turn');
  assert.equal(t2.intent.spice_max, 0, 'must carry spice_max=0 for kids from consult turn');

  // 3. Casual ingredient mention without asking "làm món gì" consults first, then carries ingredient on Turn 2
  const ing1 = await runMamChat(mockView, 'Nhà anh đang có thịt heo với trứng gà', { llmBudget: 0 });
  assert.equal(ing1.kind, 'consult');
  assert.equal(ing1.options.length, 0);
  assert.ok((ing1.turn.intent?.detected_ingredients || []).some(x => /thịt heo/i.test(x)));
  const ing2 = await runMamChat(mockView, 'Gợi ý món tự nấu tầm 100k nhé', { session: { turns: [ing1.turn] }, llmBudget: 0 });
  assert.equal(ing2.kind, 'food_request');
  assert.ok((ing2.intent.detected_ingredients || []).some(x => /thịt heo/i.test(x)));
  assert.equal(ing2.intent.is_ingredient_query, true);
});

test('Măm AI long-conversation stress fixes: meat exclusions, allergy-not-ingredient, prep-time priority, no stale leak, smart talk validation', async () => {
  const { validateTalkReply } = await import('../src/services/mamTalk.js');
  const { extractVietnameseIntent } = await import('../src/services/intentParser.js');

  // 1. "dị ứng tôm" & "không ăn thịt bò" must NEVER be parsed as available ingredients
  const pAllergy = extractVietnameseIntent('Nhóm anh 6 người có 1 bạn dị ứng tôm và không ăn thịt bò');
  assert.equal(pAllergy.detected_ingredients.includes('Tôm'), false, 'allergy shrimp must not be an available ingredient');
  assert.equal(pAllergy.detected_ingredients.includes('Thịt bò'), false, 'excluded beef must not be an available ingredient');

  // 2. "không ăn thịt bò" must exclude Bún Bò & Phở Bò dishes
  const beefView = {
    ...mockView,
    dishes: [
      { id: 'D-BUNBO', name: 'Bún Bò Huế O Xuân', category: 'dish', safety_status: 'approved', allergen_tags: [], meal_slots: ['lunch', 'dinner'], spice_level: 1, prep_minutes: 30, region: 'trung', is_soup: true, base_servings: 2, market_cost_base: 80000, ingredients: [{ name: 'Bò bắp' }], steps: [{ text: 'Nấu' }] },
      { id: 'D-GA', name: 'Mì Quảng Gà Ta', category: 'dish', safety_status: 'approved', allergen_tags: [], meal_slots: ['lunch', 'dinner'], spice_level: 0, prep_minutes: 25, region: 'trung', is_soup: true, base_servings: 2, market_cost_base: 70000, ingredients: [{ name: 'Thịt gà ta' }], steps: [{ text: 'Nấu' }] },
      { id: 'D-CHAY', name: 'Chả Giò Nấm Hạt Sen Chay', category: 'dish', safety_status: 'approved', allergen_tags: [], meal_slots: ['lunch', 'dinner'], spice_level: 0, prep_minutes: 20, region: 'nam', is_soup: false, base_servings: 2, market_cost_base: 50000, ingredients: [{ name: 'Nấm hương' }], steps: [{ text: 'Chiên' }] },
    ],
  };
  const noBeef = await runMamChat(beefView, 'Tối nay ăn chính cho 2 người 150k, không ăn thịt bò nhé', { llmBudget: 0 });
  assert.ok(noBeef.options.length >= 1);
  assert.equal(noBeef.options.some(o => o.dish_id === 'D-BUNBO'), false, 'Bún Bò Huế must be excluded when user says không ăn thịt bò');

  // 3. "chưa biết nấu gì" with stressed mom mood enters consult first (0 cards)
  const mom1 = await runMamChat(mockView, 'Chào em, nay bé nhỏ nhà chị hơi biếng ăn, chị đau đầu quá chưa biết nấu gì', { llmBudget: 0 });
  assert.equal(mom1.kind, 'consult');
  assert.equal(mom1.options.length, 0);

  // 4. max_prep_min <= 20 ranks quick 15p dish STRICTLY above 120p dish even with shared ingredient, and switching to eat_out drops stale ingredients
  const speedView = {
    ...mockView,
    dishes: [
      { id: 'D-SLOW', name: 'Thịt kho trứng', category: 'dish', safety_status: 'approved', allergen_tags: [], meal_slots: ['lunch', 'dinner'], spice_level: 0, prep_minutes: 120, region: 'bac', is_soup: false, base_servings: 2, market_cost_base: null, ingredients: [{ name: 'Thịt heo ba chỉ' }, { name: 'Trứng cút' }], steps: [{ text: 'Kho' }] },
      { id: 'D-FAST', name: 'Bánh Mì Thịt Nướng Sài Gòn', category: 'dish', safety_status: 'approved', allergen_tags: [], meal_slots: ['lunch', 'dinner'], spice_level: 0, prep_minutes: 15, region: 'nam', is_soup: false, base_servings: 1, market_cost_base: 16000, ingredients: [{ name: 'Thịt heo nướng' }, { name: 'Bánh mì' }], steps: [{ text: 'Nướng' }] },
      { id: 'D-SOUP-FAST', name: 'Canh Cải Nấu Nấm', category: 'dish', safety_status: 'approved', allergen_tags: [], meal_slots: ['lunch', 'dinner'], spice_level: 0, prep_minutes: 15, region: 'bac', is_soup: true, base_servings: 2, market_cost_base: 30000, ingredients: [{ name: 'Cải ngọt' }, { name: 'Nấm' }], steps: [{ text: 'Nấu' }] },
    ],
    places: [
      { id: 'P-1', name: 'Quán Cơm Nhà Xanh', is_verified: true, is_open_override: true, open_hour: 6, close_hour: 23, closed_report_count: 0, lat: 10.9574, lng: 106.8426, menu: [{ dish_id: 'D-SOUP-FAST', name: 'Canh Cải Nấu Nấm', price: 35000, available: true }] },
    ],
  };
  const fastCook = await runMamChat(speedView, 'Anh có thịt heo, làm món gì nhanh tầm 20 phút thôi em', { llmBudget: 0 });
  assert.equal(fastCook.options[0]?.dish_id, 'D-FAST', '15-min dish must rank #1 over 120-min dish for <=20 min request');
  const switchOut = await runMamChat(speedView, 'Thôi chuyển sang tìm quán gần đang mở dưới 50k cho gọn', { session: { turns: [fastCook.turn] }, llmBudget: 0 });
  assert.equal(switchOut.intent.detected_ingredients.length, 0, 'switching to eat_out must clear stale pork ingredient');
  assert.equal(switchOut.options[0]?.dish_id, 'D-SOUP-FAST');

  // 5. validateTalkReply accepts user/session/profile numbers & longer 3-dish comparison, still rejects invented price
  const recapOk = validateTalkReply(
    'Dạ anh, nhóm mình có 6 người, ngân sách tổng 600k (100k/người), ăn chay và dị ứng tôm ạ!',
    {
      view: mockView,
      userMessage: 'nhắc lại giúp anh nhóm mình mấy người',
      previousIntent: { party_size: 6, total_budget_vnd: 600000, per_person_budget_vnd: 100000 },
    }
  );
  assert.equal(recapOk.ok, true, `recap with real session budget must pass, got ${recapOk.reason}`);
  const fakePrice = validateTalkReply('Món này ngoài quán bán giá 99.000đ rẻ lắm!', { view: mockView, userMessage: 'chào em' });
  assert.equal(fakePrice.ok, false);
  assert.equal(fakePrice.reason, 'price');

  // 6. "Măm nhớ rồi:" does NOT repeat facts already stored in memory
  const existingMem = { v: 1, facts: [{ k: 'habit', v: 'cook', t: 'Thường tự nấu ở nhà', src: 'chat', n: 1 }] };
  const repeatTurn = await runMamChat(mockView, 'Mình thường tự nấu ở nhà, gợi ý bữa tối 2 người 150k', { memory: existingMem, llmBudget: 0 });
  assert.doesNotMatch(repeatTurn.reply, /^Măm nhớ rồi:.*tự nấu/, 'must not repeat already-known memory fact');
});

test('Phase 1-3 upgrades: quick catalog, mixed veg group (1 veg + 2 savory), drink fallback, senior health memory & guard refinements', async () => {
  const { createInitialStore } = await import('../src/data/seed.js');
  const { PRACTICAL_DISHES, PRACTICAL_PLACES } = await import('../src/data/practicalCatalog.js');
  const { validateTalkReply } = await import('../src/services/mamTalk.js');
  const { extractLocalFacts } = await import('../src/services/mamMemory.js');
  const { effectiveAllergens } = await import('../src/services/allergenLexicon.js');

  const store = createInitialStore();
  const allDishes = [...store.dishes, ...PRACTICAL_DISHES];
  const allPlaces = [...store.places, ...PRACTICAL_PLACES];

  // 1. Phase 1 catalog: quick dishes (<=20p), accurate Lá Guard allergen flags, & new Biên Hòa places
  for (const d of PRACTICAL_DISHES) {
    assert.ok(d.prep_minutes <= 20, `${d.id} should be <= 20 min`);
    const inferred = effectiveAllergens(d);
    const missing = inferred.filter(a => !(d.allergen_tags || []).includes(a));
    assert.deepEqual(missing, [], `${d.id} missing Lá Guard allergen tags: ${missing.join(', ')}`);
  }
  for (const pid of ['PLACE-409', 'PLACE-410', 'PLACE-411']) {
    assert.ok(allPlaces.some(p => p.id === pid), `missing ${pid}`);
  }

  // 2. Phase 2 mixed dietary group: "6 người có 1 bạn ăn chay và 1 bạn dị ứng tôm" -> 1 veg + 2 savory, 0 shrimp leaks
  const mixedView = { dishes: allDishes, places: allPlaces, campaigns: [], userProfile: { lat: 10.9574, lng: 106.8426, radius_m: 5000, budget_max: 200000, hard_allergies: [] }, suggestionHistory: [] };
  const m1 = await runMamChat(mixedView, 'Tối nay nhóm anh 6 người định đi liên hoan, có 1 bạn ăn chay và 1 bạn dị ứng tôm', { llmBudget: 0 });
  assert.equal(m1.kind, 'consult');
  assert.equal(m1.turn.intent.mixed_veg_group, true);
  const m2 = await runMamChat(mixedView, 'Ngân sách cả nhóm 600k, gợi ý 3 quán gần đang mở nhé', { session: { turns: [m1.turn] }, llmBudget: 0 });
  assert.equal(m2.kind, 'food_request');
  assert.equal(m2.intent.mixed_veg_group, true);
  assert.equal(m2.options.length, 3);
  assert.ok(m2.understood_filters.some(f => f.includes('Nhóm hỗn hợp')));
  const firstDish = allDishes.find(d => d.id === m2.options[0].dish_id);
  assert.ok((firstDish?.diet_flags || []).some(f => f === 'vegetarian' || f === 'vegan'), 'option #1 must be vegetarian for the vegetarian friend');
  const restDishes = m2.options.slice(1).map(o => allDishes.find(d => d.id === o.dish_id));
  assert.ok(restDishes.some(d => !(d?.diet_flags || []).includes('vegetarian')), 'must include savory dishes for the rest of the group');
  for (const o of m2.options) {
    const d = allDishes.find(x => x.id === o.dish_id);
    assert.equal((d?.allergen_tags || []).includes('shrimp'), false, 'zero shrimp leaks for the group');
  }

  // 3. Phase 1 drink fallback works even when user has no nearby cafe in radius
  const drinkView = {
    ...mixedView,
    dishes: [...store.dishes, { id: 'MCP-N004', name: 'Trà chanh giã tay', category: 'drink', region: 'nam', meal_slots: ['snack'], spice_level: 0, allergen_tags: [], diet_flags: ['vegan'], prep_minutes: 5, base_servings: 1, market_cost_base: null, safety_status: 'approved', ingredients: [{ name: 'Trà xanh' }, { name: 'Chanh tươi' }], steps: [{ text: 'Giã chanh pha trà' }] }],
    places: [],
  };
  const dr = await runMamChat(drinkView, 'Buổi chiều buồn ngủ quá, gợi ý đồ uống gì cho tỉnh táo đi Măm', { llmBudget: 0 });
  assert.equal(dr.kind, 'food_request');
  assert.equal(dr.intent.wants_drink, true);
  assert.ok(dr.options.length >= 1 && dr.options.every(o => o.category === 'drink'));

  // 4. Phase 2 guards: base ingredient mention ("đồ chua", "nước màu") & derived budget recap ("480.000đ") pass validateTalkReply
  const baseIngView = { dishes: [...store.dishes, { id: 'MCP-B009', name: 'Đồ chua', recipe_meta: { group_type: 'ingredient_base' } }], places: store.places };
  const okBase = validateTalkReply(
    'Bánh Mì Thịt Nướng Sài Gòn ăn kèm đồ chua cà rốt củ cải rất giòn và dễ ăn cho người mới nấu!',
    { view: baseIngView, facts: { dish_name: 'Bánh Mì Thịt Nướng Sài Gòn', ingredients_preview: ['Ổ bánh mì giòn', 'Đồ chua cà rốt củ cải'] } }
  );
  assert.equal(okBase.ok, true, `base ingredient mention should not trigger rejected_dish, got ${okBase.reason}`);
  const okDerivedBudget = validateTalkReply(
    'Nhóm anh 6 người, ngân sách gần nhất khoảng 80k/người (tổng 480.000đ), có bạn ăn chay và kiêng tôm ạ!',
    { view: baseIngView, userMessage: 'nhắc lại ngân sách', previousIntent: { party_size: 6, per_person_budget_vnd: 80000, total_budget_vnd: 480000 } }
  );
  assert.equal(okDerivedBudget.ok, true, `derived budget recap should pass, got ${okDerivedBudget.reason}`);

  // 5. Phase 3 senior health conditions (tiểu đường, cao huyết áp, gout) captured cleanly as memory notes
  const healthFacts = extractLocalFacts('Chú năm nay 65 tuổi, chú bị tiểu đường, cao huyết áp và bị gout nên cần ăn nhạt', { kind: 'intro' });
  const keys = healthFacts.map(f => f.k);
  assert.ok(keys.includes('note:tieu_duong') && keys.includes('note:huyet_ap') && keys.includes('note:gout'));
});
