/* The landmark collider is the box the player can see, and the arrival ring is a separate number.

   Measured before this change, walking the spawn's forward line: Lima stopped at z = -16.0 with the nearest visible surface
   6.6 m further on, because the cathedral's collider was the circumscribing disc of a 17.6 by 6.8 base (r 9.5). Paris stopped
   4.0 m short for the same reason, and only that far because a tower's disc is proportionate to its base - which is why the
   defect was invisible in every city with a tower. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* 1. the landmark collider comes from the built geometry, as a box */
assert.match(cities, /lm\.traverse\(o => \{ if \(!o\.isMesh\) return; tmp\.setFromObject\(o\); if \(tmp\.min\.y <= 2\.4\) \{ bb\.union\(tmp\);/,
  'the collider is measured from the geometry of the landmark the builder made, at its base');
assert.match(cities, /if \(bb\.isEmpty\(\)\) bb\.setFromObject\(lm\)/, 'and falls back to the whole build rather than to no collider');
assert.match(cities, /const hw = Math\.max\(\.6, \(bb\.max\.x - bb\.min\.x\) \/ 2\), hd = Math\.max\(\.6, \(bb\.max\.z - bb\.min\.z\) \/ 2\);/, 'half-width and half-depth from the built base');
/* #458 the cap reads the whole silhouette, the footprint reads the base - two boxes, because they answer different questions */
assert.match(cities, /const hgt = bbFull\.max\.y - bbFull\.min\.y;/, 'the height cap reads the whole silhouette');
/* #465 the shape is decided from the base's own vertices, not from its AABB: the AABB test this line used to pin answered
   "round" for any square base (PI/4 = .785 > .72) and pushed the inscribed disc, leaving the corners outside the collider.
   The behaviour is asserted in tests/465-landmark-shape.test.mjs, on a synthetic square and on Athens and Lima's built worlds. */
assert.match(cities, /const \{ round, roundness \} = baseShape\(radii\);/, 'a round base gets a disc rather than the circumscribing square, decided from the base geometry');
assert.match(cities, /export function baseShape\(radii\)/, 'and the decision is one function, testable on its own');
assert.ok(!/colliders\.push\(\{ x: 0, z: -26, r: lr, h: 999 \}\)/.test(cities), 'the circumscribing disc is gone');

/* 2. the arrival ring is its own value, carried on the world */
assert.match(cities, /const landmarkArrivalR = lr;/, 'the trigger keeps the builder\'s own radius');
assert.match(cities, /landmarkArrivalR: typeof landmarkArrivalR === 'number' \? landmarkArrivalR : 8,/, 'and the world carries it');

/* 3. and nothing reads the trigger off the collider list any more - the coupling is what let a collider change move a ring */
assert.match(app, /state\._lmR = \(worldData && worldData\.landmarkArrivalR\) \|\| 8/, 'the arrival check reads the explicit radius');
assert.match(app, /const r = \(worldData && worldData\.landmarkArrivalR\) \|\| 0;/, 'so does the first-run spawn');
assert.ok(!/for \(const c of \(worldData\.colliders \|\| \[\]\)\) if \(c\.x === 0 && c\.z === -26/.test(app), 'no collider scan decides a ring');
