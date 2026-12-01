// M18 units: "lon", "chai", "hộp" in the server list (GET /fridge/inventory `units`), the UI
// fallback list, and vision units; a "2 lon" item round-trips.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest } from './helpers/auth.js';
import { UNITS } from '../src/modules/m18.js';
import { VISION_UNITS } from '../src/services/mamVision.js';

const q = (s = '') => new URLSearchParams(s);

test('M18 units API includes lon, chai, hộp; item in "lon" saves', async () => {
  for (const u of ['lon', 'chai', 'hộp']) { assert.ok(UNITS.includes(u), u); assert.ok(VISION_UNITS.includes(u), u); }
  const store = createInitialStore();
  const a = await guest(store);
  const inv = await handleApiRequest(store, 'GET', '/api/v1/fridge/inventory', q(), undefined, a.headers);
  assert.deepEqual(inv.data.units, UNITS);
  const r = await handleApiRequest(store, 'POST', '/api/v1/fridge/inventory', q(), { name: 'Nước dừa', quantity: 2, unit: 'lon', compartment: 'door' }, a.headers);
  assert.ok(r.status === 200 || r.status === 201, JSON.stringify(r.data));
  const after = await handleApiRequest(store, 'GET', '/api/v1/fridge/inventory', q(), undefined, a.headers);
  const it = after.data.items.find(i => i.name === 'Nước dừa');
  assert.equal(it.unit, 'lon'); assert.equal(it.quantity_label, '2 lon');
});

test('UI M18 unit select: fallback has lon/chai/hộp and adopts the server list', () => {
  const src = fs.readFileSync(new URL('../ui-design/src/live/m18.js', import.meta.url), 'utf8');
  const fallback = JSON.parse(src.match(/let UNITS = (\[[^\]]+\])/)[1]);
  for (const u of ['lon', 'chai', 'hộp']) assert.ok(fallback.includes(u), u);
  assert.deepEqual([...fallback].sort(), [...UNITS].sort(), 'UI fallback = server list');
  assert.match(src, /adoptUnits\(d\)/);
  assert.match(src, /adoptUnits\(inv\)/);
});
