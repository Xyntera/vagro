/* Placement: a spot kind names its record, a kind with nothing right for it places nothing, and the same spot in the same
   city always gets the same object. The first version of this filled a bench spot from the whole "Street furniture"
   category, which put a streetlight where a bench belongs - the library made the place worse than the city already had it. */
import assert from 'node:assert/strict';
import { planPlacements, pickFor, recordFor, SPOT_RECORD, hash32 } from '../public/assets/place.js';

const pool = [
  { id: 'kaykit-city-builder-bits/bench', triangles: 44, categories: ['Street furniture'] },
  { id: 'kaykit-city-builder-bits/streetlight', triangles: 176, categories: ['Street furniture'] },
  { id: 'kaykit-city-builder-bits/dumpster', triangles: 126, categories: ['Street furniture'] },
  { id: 'publictransport/publictransport__Taxi', triangles: 1584, categories: ['Vehicles'] },
];

/* every kind that maps, maps to an id, and the kinds that cannot are explicit nulls rather than silent category matches */
assert.deepEqual(recordFor({ kind: 'bench' }), ['kaykit-city-builder-bits/bench']);
assert.deepEqual(recordFor({ kind: 'lamp' }), ['kaykit-city-builder-bits/streetlight']);
assert.deepEqual(recordFor({ kind: 'vehicle' }), ['publictransport/publictransport__Taxi']);
assert.equal(recordFor({ kind: 'tree' }), null, 'nothing in the library is a tree, so the city keeps its own');
assert.ok(recordFor({ kind: 'prop' }).length > 3, 'a prop spot offers the small clutter records');
assert.equal(recordFor({ kind: 'not-a-kind' }), null, 'an unknown kind places nothing');
assert.equal(pickFor({ kind: 'tree' }, pool, 'lima'), null, 'a tree spot is left to the city');
assert.equal(pickFor({ kind: 'bench' }, pool, 'lima').id, 'kaykit-city-builder-bits/bench', 'a bench spot gets the bench');
assert.equal(pickFor({ kind: 'bench' }, [{ id: 'x', categories: ['Street furniture'] }], 'lima'), null,
  'if the bench record is not loaded, the city keeps its own bench rather than a stand-in');

/* a spot is never filled from a category: the record id decides, so two cities agree and nothing is substituted */
assert.equal(pickFor({ kind: 'bin' }, pool.filter(m => !m.id.includes('dumpster')), 'paris'), null, 'a bin spot with no dumpster loaded places nothing');
assert.equal(pickFor({ kind: 'bin' }, pool.concat([{ id: 'kaykit-city-builder-bits/dumpster', triangles: 126 }]), 'paris').id,
  'kaykit-city-builder-bits/dumpster');

/* the plan fills only what fits, and the budget is a ceiling */
const spots = [{ x: 5.6, z: -90, kind: 'bench' }, { x: -90, z: -5.6, kind: 'bench' }, { x: 0, z: 0, kind: 'tree' },
  { x: 9, z: 0, kind: 'vehicle' }, { x: 2, z: 2, kind: 'unknown' }];
const full = planPlacements('lima', spots, pool, 100000);
assert.equal(full.placements.length, 3, 'three of the five spots have something right for them');
assert.deepEqual(full.placements.map(p => p.modelId).sort(),
  ['kaykit-city-builder-bits/bench', 'kaykit-city-builder-bits/bench', 'publictransport/publictransport__Taxi'].sort());
assert.equal(full.triangles, 44 + 44 + 1584);
const tight = planPlacements('lima', spots, pool, 100);
assert.ok(tight.triangles <= 100, 'a tight budget is not exceeded, got ' + tight.triangles);
assert.ok(tight.placements.length < full.placements.length, 'and it costs some spots');
assert.equal(typeof hash32('lima|bench'), 'number');
assert.ok(Object.keys(SPOT_RECORD).includes('tree'), 'the unmapped kinds are listed, not omitted');
