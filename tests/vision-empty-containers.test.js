// Sweep ops 12/2026: empty bottles / cans are not usable food. The vision prompt tells the model to
// skip clearly empty containers and to flag unsure ones (maybe_empty); the flag survives validation,
// the fridge row starts unticked with a note, and no second AI call is made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VISION_SYSTEM, validateVision, isNonFoodItem, mapFridgeItem, fridgeItemsFromVision, visionReply } from '../src/services/mamVision.js';

test('prompt: empty containers skipped, unsure ones flagged maybe_empty', () => {
  assert.match(VISION_SYSTEM, /"maybe_empty":boolean/);
  assert.match(VISION_SYSTEM, /Lon đã khui\/bóp méo/);
  assert.match(VISION_SYSTEM, /chai trong suốt không thấy chất lỏng/);
  assert.match(VISION_SYSTEM, /"maybe_empty": true/);
});

test('empty / crushed containers are dropped by the server filter too', () => {
  for (const n of ['Chai nước rỗng', 'Vỏ lon bia', 'Lon nước ngọt bóp méo', 'Vỏ lọ tương ớt', 'Lon bia bị bẹp']) assert.equal(isNonFoodItem(n), true, n);
  for (const n of ['Lon nước ngọt', 'Chai nước mắm', 'Rong biển', 'Hộp sữa']) assert.equal(isNonFoodItem(n), false, n);
});

test('maybe_empty survives validation only as true on food photos, row starts unticked', () => {
  const v = validateVision({ type: 'fridge', items: [
    { name_vi: 'Nước ngọt', qty_estimate: 2, unit: 'lon', maybe_empty: true },
    { name_vi: 'Trứng gà', qty_estimate: 6, unit: 'quả', maybe_empty: 'yes' },
    { name_vi: 'Bia đã khui', unit: 'lon' },
    { name_vi: 'Chai nước rỗng' },
  ], summary_vi: 'Tủ lạnh' });
  assert.deepEqual(v.items.map(i => [i.name_vi, !!i.maybe_empty]), [['Nước ngọt', true], ['Trứng gà', false], ['Bia đã khui', true]]);
  assert.deepEqual(v.dropped_non_food, ['Chai nước rỗng']);
  const rows = fridgeItemsFromVision(v);
  const soda = rows.find(r => r.name === 'Nước ngọt' || r.detected_name === 'Nước ngọt');
  assert.equal(soda.selected, false);
  assert.match(soda.check_note, /đã hết/);
  assert.equal(rows.find(r => /Trứng/.test(r.name)).selected, true);
  assert.equal(mapFridgeItem({ name_vi: 'Cà chua' }).maybe_empty, undefined);
  const reply = visionReply(v, { dishes: [], userProfile: {} });
  assert.match(reply.reply, /Có thể đã hết/);
  assert.ok(reply.vision.items.some(i => i.maybe_empty === true));
});

test('menu / dish photos never carry maybe_empty', () => {
  const v = validateVision({ type: 'menu', items: [{ name_vi: 'Trà đá', maybe_empty: true }] });
  assert.equal(v.items[0].maybe_empty, undefined);
});
