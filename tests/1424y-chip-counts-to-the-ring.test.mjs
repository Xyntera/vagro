/* #1424y the one distance a new player is given must reach zero when they can act.

   Measured with the stamp rig on a cold load (local build, real input): the arrival card opened and the stamp paid 10 points while
   the chip still read 6 m. The arrival fires within STAMP_RING of the landmark's BASE; the chip measured the distance to a point at
   the plaza centre, about six metres away from that base. So the number never completed and the reward arrived with no visible cause
   - in the first ninety seconds, which is the only ninety seconds a first-session question cares about.

   This pins the property rather than the arithmetic: inside the ring the chip reads 0, and outside it the chip reads the gap left to
   the ring, so walking towards the landmark counts the chip down to exactly the moment the card opens. Fails on 97250c95, where the
   chip was Math.hypot(x, z + 26) and could never read 0 at the base. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyAt } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const at = app.indexOf('function landmarkMetres(');
assert.ok(at > 0, 'landmarkMetres is in the bundle - the chip reads through one function');
const fnSrc = app.slice(at, app.indexOf('{', at)) + bodyAt(app, at, 'landmarkMetres');
const ring = (app.match(/const STAMP_RING = ([0-9.]+);/) || [])[1];
assert.ok(ring, 'STAMP_RING is a named constant');

/* the same shape the module has: the constant, then the function, then a caller */
const build = (worldData, gapToBase) => new Function('worldData', 'gapToBase',
  'const STAMP_RING = ' + ring + ';\n' + fnSrc + '\nreturn { landmarkMetres, STAMP_RING };')(worldData, gapToBase);
const { landmarkMetres, STAMP_RING } = build({ landmarkBase: { x: 0, z: -20 } }, (x, z, b) => Math.hypot(x - b.x, z - b.z));

assert.equal(STAMP_RING, 1.5, 'the ring the arrival tests is 1.5 m');
/* inside the ring the chip reads zero - this is the whole point: the number completes when the player can act */
assert.equal(landmarkMetres(0, -20), 0, 'standing on the base reads 0');
assert.equal(landmarkMetres(0, -18.7), 0, 'standing inside the ring reads 0, not 1');
/* outside it, the chip counts the distance LEFT TO THE RING, so it reaches 0 exactly at the arrival */
assert.equal(landmarkMetres(0, -16), 3, 'four metres from the base is three to the ring once the ring is taken off');
assert.ok(landmarkMetres(0, -10) > landmarkMetres(0, -16), 'and it falls as the player walks in');
/* no base in this world (transit, preview): the old centre estimate, so the chip never prints NaN */
assert.ok(Number.isFinite(build({}, () => 0).landmarkMetres(3, -20)), 'a world with no landmark base still yields a finite number');

/* and the two callers agree by construction: the arrival compares against the same constant the chip subtracts */
/* bounded by the next statement, not by a guessed length - the suite's own ratchet (tests/1400) caught the first version of this
   line doing exactly what it forbids */
const arrivalAt = app.indexOf('if (!state._lmArrived');
const arrivalEnd = app.indexOf('\n', arrivalAt);
assert.match(app.slice(arrivalAt, arrivalEnd), /gapToBase\(player\.x, player\.z, worldData && worldData\.landmarkBase\) <= STAMP_RING/, 'the arrival tests the ring constant, not a literal');
assert.match(app, /const dist = landmarkMetres\(player\.x, player\.z\);/, 'and the chip reads through the same function');

console.log('chip counts to the ring: 0 inside the arrival ring, the gap left to it outside');
