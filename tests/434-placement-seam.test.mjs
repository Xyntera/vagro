/* The invariant across the seam, not inside one module: after the slice has been placed and the background half has filled
   what the slice left empty, every spot carries exactly one model. This is the shape of test that would have caught the
   double fill - box_A and trash_A were categorised Street furniture, so they were in the slice AND offered by a prop spot, and
   the slice filled every prop spot before play while the background half then placed a second model on each. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planLibrary, forCity } from '../public/assets/plan.js';
import { planPlacements, recordsForKind } from '../public/assets/place.js';

const manifest = JSON.parse(readFileSync(new URL('../public/assets/manifest.json', import.meta.url), 'utf8'));
const plan = forCity(planLibrary(manifest), 'lima');

/* the spots a city publishes, of every kind it uses */
const spots = [];
for (let i = 0; i < 9; i++) spots.push({ x: 5.6, z: -90 + i * 27, kind: 'bench', yaw: 0 });
for (let i = 0; i < 3; i++) spots.push({ x: -5.6, z: -76 + i * 54, kind: 'lamp', yaw: 0 });
for (let i = 0; i < 4; i++) spots.push({ x: 4 + i, z: -87.8, kind: 'prop', yaw: 0 });
spots.push({ x: 7.4, z: -90, kind: 'vehicle', yaw: 0 });

/* 1. the slice, placed before play */
const slice = planPlacements('lima', spots, plan.slice, 24000);

/* 2. the background half, modelled on what app.js does: the prop spots it fills and the records it is allowed to ask for.
   The point of the test is that this must not be able to collide with the slice, whatever order the two run in. */
const propSpots = spots.filter(s => s.kind === 'prop');
const propIds = new Set(recordsForKind('prop'));
const bgPool = plan.rest.filter(r => propIds.has(r.id)).slice(0, propSpots.length);
const bg = planPlacements('lima', propSpots, bgPool, 24000);

/* 3. the invariant: one model per coordinate, whatever half placed it */
const count = new Map();
for (const p of [...slice.placements, ...bg.placements]) {
  const k = p.x + '|' + p.z;
  count.set(k, (count.get(k) || 0) + 1);
}
const doubled = [...count.entries()].filter(([, n]) => n > 1);
assert.deepEqual(doubled, [], 'no spot carries two models, got ' + JSON.stringify(doubled));
assert.ok(slice.placements.length > 0 && bg.placements.length > 0, 'and both halves placed something, so the test is not vacuous');

/* and the structural reason: no record a prop spot can offer may be in the slice at all */
const offered = new Set(recordsForKind('prop'));
const overlap = plan.slice.filter(a => offered.has(a.id)).map(a => a.id);
assert.deepEqual(overlap, [], 'no record offered by a prop spot is also in the slice: ' + JSON.stringify(overlap));
