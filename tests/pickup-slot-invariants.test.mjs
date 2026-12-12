/* #244 collect reads a slot by array index and replaces it by id, which is only safe while a slot's id equals its index and
   a collected slot comes back with a future ready time. Both held by accident before; now they are the contract. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { newSlot, buildCitySlots } = require('../pickup-slots.js');

test('a slot id is its index in the served array', () => {
  const slots = buildCitySlots(40, 12, 1000);
  assert.equal(slots.length, 12, 'never more slots than the city has spots');
  slots.forEach((sl, i) => assert.equal(sl.id, i, 'slot ' + i + ' must carry id ' + i));
});

test('no two slots in one city share a spot', () => {
  const slots = buildCitySlots(40, 12, 1000);
  assert.equal(new Set(slots.map(s => s.spot)).size, slots.length, 'every slot must own a different spot');
});

test('a fresh city is ready immediately', () => {
  for (const sl of buildCitySlots(40, 12, 1000)) assert.equal(sl.ready, 1000);
});

test('a collected slot is replaced in place with a future ready time', () => {
  const now = 5000, delay = 16000;
  const slots = buildCitySlots(40, 12, now);
  const i = 3, before = slots[i];
  slots[i] = newSlot(i, now, delay, 12, new Set(slots.filter((_, k) => k !== i).map(s => s.spot)));
  assert.equal(slots.length, 12, 'the array keeps its length');
  assert.equal(slots[i].id, i, 'the replacement keeps the index as its id');
  assert.ok(slots[i].ready > now, 'an immediate second collect of the same index must be refused');
  assert.ok(slots[i].spot >= 0 && slots[i].spot < 12, 'the replacement points at a real spot in this city');
  assert.equal(typeof before.spot, 'number', 'the collected slot really had a spot');
});

test('a city with no spots yields no slots rather than a broken one', () => {
  assert.deepEqual(buildCitySlots(40, 0, 1000), []);
});

test('a fixed roll still produces unique spots', () => {
  /* the roll is injectable so the invariant is tested without depending on luck */
  let n = 0; const roll = () => ((n++ % 5) / 5);
  const slots = buildCitySlots(40, 5, 1000, roll);
  assert.equal(new Set(slots.map(s => s.spot)).size, slots.length);
});
