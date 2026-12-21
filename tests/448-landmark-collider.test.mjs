/* The landmark collider is the box the player can see, and the arrival ring is a separate number.

   Measured before this change, walking the spawn's forward line: Lima stopped at z = -16.0 with the nearest visible surface
   6.6 m further on, because the cathedral's collider was the circumscribing disc of a 17.6 by 6.8 base (r 9.5). Paris stopped
   4.0 m short for the same reason, and only that far because a tower's disc is proportionate to its base - which is why the
   defect was invisible in every city with a tower. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* 1. what a source scan is good for here: an absence. The positive facts about the collider - that it is measured from the
   base's geometry, that the shape comes from the base's own vertices, that a square box is a box - are asserted on built worlds
   in tests/465-landmark-shape.test.mjs and tests/468-base-shape-box.test.mjs, which is where a behaviour belongs. Reviewer,
   10:57pm: "the positive assertions are now duplicated by 465 and can go." */
assert.ok(!/colliders\.push\(\{ x: 0, z: -26, r: lr, h: 999 \}\)/.test(cities), 'the circumscribing disc is gone');
assert.ok(!/discArea \/ boxArea > \.72/.test(cities), 'and the AABB test that could not tell a square from a circle is gone');

/* 2. the arrival ring is its own value, carried on the world */
assert.match(cities, /const landmarkArrivalR = lr;/, 'the trigger keeps the builder\'s own radius');
assert.match(cities, /landmarkArrivalR: typeof landmarkArrivalR === 'number' \? landmarkArrivalR : 8,/, 'and the world carries it');

/* 3. and nothing reads the trigger off the collider list any more - the coupling is what let a collider change move a ring */
/* #476 state._lmR was dead after #475 moved the trigger onto the landmark's footprint, so it is deleted; the arrival check now
   reads the base through gapToBase, and the ring stays a placement rule for the first-run spawn */
/* #1424y the clearance is the named constant the chip subtracts as well, so the number a player reads reaches 0 at the arrival.
   The property is unchanged: 1.5 m of clearance from the collider. */
assert.match(app, /const STAMP_RING = 1\.5;/, 'the clearance is 1.5 m and it has a name');
assert.match(app, /gapToBase\(player\.x, player\.z, worldData && worldData\.landmarkBase\) <= STAMP_RING/, 'the arrival check reads the landmark footprint');
assert.ok(!/state\._lmR/.test(app.replace(/\/\*[\s\S]*?\*\//g, '')), 'and the dead radius is gone from the code, comments aside');
assert.match(app, /const r = \(worldData && worldData\.landmarkArrivalR\) \|\| 0;/, 'so does the first-run spawn');
assert.ok(!/for \(const c of \(worldData\.colliders \|\| \[\]\)\) if \(c\.x === 0 && c\.z === -26/.test(app), 'no collider scan decides a ring');
