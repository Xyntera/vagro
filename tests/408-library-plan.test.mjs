/* The slice is the only thing on the critical path, so it has to be defined by what a city needs rather than by whatever
   fits. These assertions are about the shape of the split, and the ceiling is the measured size of the slice it produces. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planLibrary, forCity, SLICE_CATEGORIES, SLICE_VEHICLE } from '../public/assets/plan.js';
import { SPOT_RECORD } from '../public/assets/place.js';

const manifest = JSON.parse(readFileSync(new URL('../public/assets/manifest.json', import.meta.url), 'utf8'));
const plan = planLibrary(manifest);

assert.equal(plan.slice.length + plan.rest.length, manifest.assets.length, 'every shipped asset lands in exactly one half');
const seen = new Set();
for (const a of [...plan.slice, ...plan.rest]) { assert.ok(!seen.has(a.id), 'no asset is in both halves: ' + a.id); seen.add(a.id); }

/* what a city is made of loads first */
for (const a of manifest.assets) {
  const offeredByProp = SPOT_RECORD.prop.includes(a.id);
  const wanted = !offeredByProp && (SLICE_CATEGORIES.some(c => (a.categories || []).includes(c)) || a.name === SLICE_VEHICLE);
  assert.equal(plan.slice.includes(a), wanted, 'the slice is decided by category, less anything a prop spot can offer: ' + a.id);
}
for (const c of SLICE_CATEGORIES) assert.ok(plan.slice.some(a => (a.categories || []).includes(c)), 'the slice carries ' + c);

/* exactly one vehicle, and not a character or a person: those are the T-posed and the still ones, and neither belongs on
   the critical path */
const vehicles = plan.slice.filter(a => (a.categories || []).includes('Vehicles'));
assert.equal(vehicles.length, 1, 'one vehicle in the slice, got ' + vehicles.length);
assert.equal(vehicles[0].name, SLICE_VEHICLE);
for (const a of plan.slice) {
  assert.ok(!(a.categories || []).includes('Characters'), 'no character in the slice: ' + a.id);
  assert.ok(!(a.categories || []).includes('People'), 'no person in the slice: ' + a.id);
  /* #427 nothing on the critical path that no spot can place: buildings have no plot seam yet */
  assert.ok(!(a.categories || []).includes('Buildings'), 'no building in the slice until a plot seam exists: ' + a.id);
}
/* the category guard above catches the idea vanishing; this catches one record going, which is the likelier accident.
   THE NUMBERS BELOW ARE THE CURRENT LIBRARY, not a law: when the library legitimately grows (a shelter record, a new building),
   update the four numbers here in the same commit and say what was added. Do not delete the assertions - they are the only
   thing that fails when a record quietly disappears. */
const buildingsInManifest = manifest.assets.filter(a => (a.categories || []).includes('Buildings'));
const buildingsInRest = plan.rest.filter(a => (a.categories || []).includes('Buildings'));
assert.equal(buildingsInManifest.length, 8, 'the manifest carries eight building records, got ' + buildingsInManifest.length);
assert.equal(buildingsInRest.length, 8, 'and all eight are in the background set rather than dropped, got ' + buildingsInRest.length);
assert.equal(plan.rest.length, 36, 'the background set is 36 records, got ' + plan.rest.length);
assert.equal(plan.slice.length, 10, 'the slice is 10 records, got ' + plan.slice.length);

/* the ceiling. 330,000 raw bytes is about 150KB gzipped for this library (measured 0.45 gzip ratio across the set), and it
   is the slice's real size plus a little room, not a round number chosen first. */
assert.ok(plan.sliceBytes <= 130000, 'the slice is ' + plan.sliceBytes + ' raw bytes, over the 130,000 ceiling');
assert.ok(plan.restBytes > 0, 'and something is left for the background');

/* a city that declares nothing gets everything; a city that declares itself gets only its own landmarks on top */
const none = forCity(plan, 'lima');
assert.equal(none.slice.length, plan.slice.length, 'a city with no landmarks of its own carries the whole slice');
const one = forCity({ slice: [...plan.slice, { id: 'x', cities: ['paris'] }], rest: [] }, 'paris');
assert.equal(one.slice.length, plan.slice.length + 1, 'a landmark declared for a city reaches it');
const other = forCity({ slice: [...plan.slice, { id: 'x', cities: ['paris'] }], rest: [] }, 'lima');
assert.equal(other.slice.length, plan.slice.length, 'and does not reach another');
