// allergen-fix (12/2026): DISH-105 Canh chua cá lóc had no 'fish' flag and reached fish-allergic users.
// 1) The catalogue audit (scripts/audit-allergens.mjs) finds no dish missing a flag its recipe implies.
// 2) The runtime guard (effectiveAllergens: declared ∪ ingredient/name-implied) keeps a dish whose flag
//    is missing out of EVERY suggestion path: Hôm nay, spin, M11 thực đơn tuần, chat Măm, tủ lạnh,
//    Sắp hết hạn, by-ingredients, Explore safe_only, Hỏi Măm thay thế.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { applyDemoCatalog } from '../src/data/demoCatalog.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest } from './helpers/auth.js';
import { auditAllergens } from '../scripts/audit-allergens.mjs';
import { effectiveAllergens, inferredDishAllergens, withEffectiveAllergens, allergensForIngredient } from '../src/services/allergenLexicon.js';

const q = (s = '') => new URLSearchParams(s);
const noLlm = () => { const k = process.env.LLM_API_KEY; delete process.env.LLM_API_KEY; return () => { if (k !== undefined) process.env.LLM_API_KEY = k; }; };

test('audit: no catalogue dish is missing an allergen flag its recipe implies; every text-only hit reviewed', () => {
  const r = auditAllergens();
  assert.ok(r.total >= 168, `audits the whole catalogue (${r.total})`);
  assert.deepEqual(r.missing.map(m => `${m.id}:${m.missing}`), []);
  assert.deepEqual(r.unreviewed.map(x => `${x.id}:${x.tag}`), []);
});

test('fixed flags: DISH-105 fish; every dish with nước mắm / cá carries fish', () => {
  const store = createInitialStore();
  applyDemoCatalog(store);
  const by = new Map(store.dishes.map(d => [d.id, d]));
  assert.ok(by.get('DISH-105').allergen_tags.includes('fish'));
  for (const [id, tags] of Object.entries({ 'DISH-102': ['fish'], 'DISH-103': ['shrimp_paste', 'shrimp', 'shellfish'], 'DISH-106': ['shellfish', 'soy'],
    'DISH-107': ['shellfish'], 'DISH-108': ['gluten'], 'DISH-109': ['shellfish', 'fish'], 'DISH-111': ['peanut'],
    'DISH-D074': ['peanut'], 'DISH-D075': ['shrimp_paste'], 'DISH-DR006': ['peanut'] })) {
    for (const t of tags) assert.ok(by.get(id).allergen_tags.includes(t), `${id} ${t}`);
  }
  for (const d of store.dishes) {
    const fishy = (d.ingredients || []).some(i => allergensForIngredient(i.name || i).includes('fish'));
    if (fishy) assert.ok(d.allergen_tags.includes('fish'), `${d.id} ${d.name}`);
  }
});

test('guard: inferred from ingredient names + dish name, only adds, undeclared stays undeclared', () => {
  const stale = { id: 'X', name: 'Canh Chua Cá Lóc Miền Tây', allergen_tags: [], ingredients: [{ name: 'Me vắt' }] };
  assert.deepEqual(inferredDishAllergens(stale), ['fish']);
  assert.deepEqual(effectiveAllergens(stale), ['fish']);
  const nm = { name: 'Rau muống luộc', allergen_tags: ['egg'], ingredients: [{ name: 'Rau muống' }, { name: 'Nước mắm' }] };
  assert.deepEqual(effectiveAllergens(nm), ['egg', 'fish']);
  assert.deepEqual(nm.allergen_tags, ['egg'], 'input not mutated');
  assert.deepEqual(withEffectiveAllergens(nm).allergen_tags, ['egg', 'fish']);
  const ok = { name: 'Cải thìa xào tỏi', allergen_tags: ['soy'], ingredients: [{ name: 'Cải thìa' }, { name: 'Tỏi' }] };
  assert.equal(withEffectiveAllergens(ok), ok, 'same object when nothing is added');
  assert.deepEqual(effectiveAllergens({ name: 'Nước mắm chay', allergen_tags: [], ingredients: [{ name: 'Nước mắm chay' }, { name: 'Cà chua' }, { name: '1 muỗng cà phê muối' }] }), []);
  const undeclared = { name: 'Canh cá', ingredients: [{ name: 'Cá' }] };
  assert.equal(withEffectiveAllergens(undeclared), undeclared);
});

// ── every suggestion path, with the flags made stale again (as on a database before migration 019) ──
const FISHY = ['DISH-105', 'DISH-TEST-NM'];
function staleStore() {
  const store = createInitialStore();
  applyDemoCatalog(store);
  store.dishes.find(d => d.id === 'DISH-105').allergen_tags = [];               // the reported bug
  const rau = store.dishes.find(d => d.id === 'DISH-D107');                    // Rau muống luộc (nước mắm)
  store.dishes.push({ ...structuredClone(rau), id: 'DISH-TEST-NM', name: 'Rau lang luộc chấm mắm', allergen_tags: [] });
  return store;
}
/** Every DISH-… id in a response body (dish_id, id, dish_ids …), recursively. */
function dishIds(x, out = new Set()) {
  if (Array.isArray(x)) x.forEach(v => dishIds(v, out));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) {
    if (typeof v === 'string' && /^DISH-/.test(v) && /(^|_)ids?$|dish/.test(k)) out.add(v);
    else dishIds(v, out);
  }
  return out;
}

test('fish allergy: DISH-105 and unlabelled nước mắm dishes never reach any suggestion path', async () => {
  const restore = noLlm();
  try {
    const store = staleStore();
    const fishIds = new Set(store.dishes.filter(d => effectiveAllergens(d).includes('fish')).map(d => d.id));
    for (const id of FISHY) assert.ok(fishIds.has(id), id);
    const u = await guest(store);
    const api = (m, p, body, qs = '') => handleApiRequest(store, m, p, q(qs), body, u.headers);
    assert.equal((await api('PUT', '/api/v1/me/profile', { hard_allergies: ['fish'] })).status, 200);
    // fridge holding exactly what DISH-105 / the test dish use, expiring soon
    const inv = await api('GET', '/api/v1/fridge/inventory');
    for (const it of inv.data.items) await api('DELETE', `/api/v1/fridge/inventory/${it.id}`);
    for (const name of ['Cá lóc', 'Rau muống', 'Cà chua', 'Thơm', 'Đậu bắp', 'Giá đỗ', 'Thịt heo', 'Trứng gà'])
      await api('POST', '/api/v1/fridge/inventory', { name, quantity: 1, unit: 'kg', expires_at: new Date(Date.now() + 24 * 3600000).toISOString() });
    const paths = {
      'Hôm nay (trưa)': await api('GET', '/api/v1/suggestions/today', undefined, 'meal_slot=lunch'),
      'Hôm nay (tối)': await api('GET', '/api/v1/suggestions/today', undefined, 'meal_slot=dinner'),
      'Hôm nay (nấu)': await api('GET', '/api/v1/suggestions/today', undefined, 'meal_slot=dinner&mode=cook'),
      'Vòng quay': await api('GET', '/api/v1/suggestions/spin', undefined, 'meal_slot=dinner'),
      'M11 tạo tuần': await api('POST', '/api/v1/meal-plans/weekly', {}),
      'M11 xem tuần': await api('GET', '/api/v1/meal-plans/weekly'),
      'M11 bảng chọn món': await api('GET', '/api/v1/meal-plans/weekly/options', undefined, 'slot=dinner'),
      'M11 tủ lạnh': await api('GET', '/api/v1/meal-plans/fridge-suggestions'),
      'Theo nguyên liệu': await api('POST', '/api/v1/dishes/by-ingredients', { ingredients: ['cá lóc', 'rau muống', 'cà chua'] }),
      'Tủ lạnh gợi ý': await api('GET', '/api/v1/fridge/suggestions', undefined, 'limit=12'),
      'Sắp hết hạn': await api('GET', '/api/v1/fridge/inventory'),
      'Chat Măm canh chua': await api('POST', '/api/v1/chat', { query: 'Tối nay nấu canh chua cá lóc với rau muống luộc' }),
      'Chat Măm canh': await api('POST', '/api/v1/chat', { query: 'Gợi ý món canh và rau cho bữa tối' }),
      'Chat Măm tủ lạnh': await api('POST', '/api/v1/chat', { intent: 'use_fridge', query: 'Dùng đồ trong tủ' }),
      'Explore an toàn': await api('GET', '/api/v1/dishes', undefined, 'safe_only=true&limit=100')
    };
    let checked = 0;
    for (const [where, r] of Object.entries(paths)) {
      assert.equal(r.status, 200, `${where}: ${JSON.stringify(r.data).slice(0, 200)}`);
      const ids = dishIds(r.data);
      const bad = [...ids].filter(id => fishIds.has(id));
      assert.deepEqual(bad, [], `${where} offered a fish dish`);
      checked += ids.size;
    }
    assert.ok(checked > 0, 'paths returned dishes to check');
    for (const [where, r] of Object.entries(paths)) if (!/^Sắp hết hạn$/.test(where)) assert.ok(dishIds(r.data).size > 0, `${where} returned dishes`);
    assert.ok(dishIds(paths['M11 tạo tuần'].data).size > 0, 'M11 still builds a week');
    // Hỏi Măm thay thế (offline): the substitute for cá lóc names nothing from the fish group.
    const ask = await api('POST', '/api/v1/dishes/DISH-105/recipe/ask', { question: 'Thay cá lóc bằng gì?' });
    assert.equal(ask.status, 200);
    assert.deepEqual(ask.data.dish_allergy_conflicts, ['fish'], 'the dish itself is flagged for a fish-allergic user');
    assert.match(ask.data.reply, /Món này có cá — thuộc nhóm bạn khai dị ứng/);
    const sub = await api('POST', '/api/v1/dishes/DISH-TEST-NM/recipe/ask', { question: 'Thay nước mắm bằng gì?' });
    assert.equal(sub.status, 200);
    assert.deepEqual(sub.data.dish_allergy_conflicts, ['fish']);
    for (const line of sub.data.answer.split('\n')) {
      const offered = (line.match(/thay bằng ([^(]*)/) || [, ''])[1];
      assert.ok(!allergensForIngredient(offered).includes('fish'), `substitute stays fish-free: ${line}`);
    }
    // Dish detail flags the conflict even though the stored flag is missing.
    const det = await api('GET', '/api/v1/dishes/DISH-105');
    assert.ok(JSON.stringify(det.data).includes('fish'));
  } finally { restore(); }
});
