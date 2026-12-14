/* Placement is deterministic, fits the spot, and respects the city's triangle budget. */
import assert from 'node:assert/strict';
import { planPlacements, pickFor, hash32 } from '../public/assets/place.js';

const pool = [
  { id: 'bench', triangles: 100, categories: ['Street furniture'] },
  { id: 'bench2', triangles: 120, categories: ['Street furniture'] },
  { id: 'block', triangles: 500, categories: ['Buildings'] },
  { id: 'taxi', triangles: 1584, categories: ['Vehicles'] },
  { id: 'sign', triangles: 40, categories: ['Signage'] },
];
const spots = [
  { x: 5.6, z: -12, kind: 'bench' }, { x: 5.6, z: 12, kind: 'bench' },
  { x: -30, z: 40, kind: 'building' }, { x: 9, z: 0, kind: 'vehicle' },
  { x: 2, z: 2, kind: 'unknown-kind' },
];

/* the same spot gives the same model every time, and a different spot may give a different one */
const a = pickFor(spots[0], pool, 'lima'), b = pickFor(spots[0], pool, 'lima');
assert.equal(a.id, b.id, 'the same spot in the same city picks the same model');
const ids = new Set(spots.slice(0, 2).map(s => pickFor(s, pool, 'lima').id));
assert.ok([...ids].every(id => id.startsWith('bench')), 'a bench spot only takes street furniture');
assert.equal(pickFor(spots[2], pool, 'lima').id, 'block', 'a building plot takes a building');
assert.equal(pickFor(spots[3], pool, 'lima').id, 'taxi', 'a road spot takes a vehicle');
assert.equal(pickFor(spots[4], pool, 'lima'), null, 'an unknown kind takes nothing');

/* the city is part of the hash, so the same spot in another city can differ without being random */
assert.equal(typeof hash32('lima|bench|5.60|-12.00'), 'number');
const other = pickFor(spots[0], pool, 'paris');
assert.ok(other && other.id.startsWith('bench'), 'another city still gets a bench');

/* the budget is a ceiling on what the city draws, not a target */
const full = planPlacements('lima', spots, pool, 100000);
assert.equal(full.placements.length, 4, 'every fitting spot is filled when the budget allows');
assert.equal(full.placements.find(p => p.kind === 'unknown-kind'), undefined, 'and the unfitting one is not');
const tight = planPlacements('lima', spots, pool, 600);
assert.ok(tight.triangles <= 600, 'a tight budget is not exceeded, got ' + tight.triangles);
assert.ok(tight.placements.length < full.placements.length, 'and it costs some spots');
assert.ok(tight.placements.every(p => p.modelId && p.triangles >= 0), 'every placement names its model');
