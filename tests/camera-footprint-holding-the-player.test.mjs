/* THE CAMERA MUST NOT BE PULLED IN BY THE FOOTPRINT THE PLAYER IS STANDING IN.
   Measured on the live build, not reasoned about: a new player walks from the spawn to the X Layer Spire to stamp it, the
   stamp completes, and the last fifteen seconds of the first minute show a wall. The player stands inside the spire's own
   collider (a 5.6u cylinder at 0,-26, 999 tall - the rig read it off worldData.camColliders while he stood there), the
   ground-footprint test reported a block at the near end of the camera line, and the camera came to rest 0.39u from the
   look target with the monument's geometry filling the screen. The player could not see the thing the card was telling him
   to pick up.

   WHAT THIS PINS: the rule the occluder ray already had ("with the target inside the occluder it would drag the camera
   inside too") applied to the ground test as well - a footprint the target stands in is not an entry, so it cannot pull
   the camera in - AND that a wall the line really passes through still does. A pin that only proved the first half would
   pass a change that turned camera collision off entirely. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cameraFootprintFraction, footprintHolds } from '../public/camera-footprint.js';

/* the spire as the live build has it */
const spire = { x: 0, z: -26, r: 5.6, h: 999 };
const player = { x: 1.65, z: -25.02 };
const camAt = { x: 1.65, z: -18.4 }; /* 8.85u behind him, where the camera belongs */
const y0 = 2.17, y1 = 3.23;

assert.equal(footprintHolds(spire, player.x, player.z), true, 'the player stands inside the spire footprint');
assert.equal(footprintHolds(spire, 1.65, -10), false, 'a point down the street is not inside it');
assert.equal(footprintHolds({ x: 0, z: 0, hw: 2, hd: 3 }, 1, 2), true, 'a box footprint holds the point inside it');
assert.equal(footprintHolds({ x: 0, z: 0, hw: 2, hd: 3 }, 3, 2), false, 'and not one outside it');

/* the defect itself, on the function that caused it: the line is blocked at its own start */
assert.equal(cameraFootprintFraction(player.x, player.z, camAt.x, camAt.z, [spire], .25, y0, y1), 0,
  'a footprint the target stands in reports a block at the near end - this is what pulled the camera in');

/* the rule: drop the footprints he is standing in, and the same line is clear */
const entered = [spire].filter(c => !footprintHolds(c, player.x, player.z));
assert.equal(cameraFootprintFraction(player.x, player.z, camAt.x, camAt.z, entered, .25, y0, y1), 1,
  'with that footprint dropped the line is clear and the camera keeps its distance');

/* AND THE PULL-IN STILL WORKS: a building the line passes through still blocks it */
const wall = { x: 1.65, z: -22, hw: 6, hd: .5, h: 12 };
const blocked = cameraFootprintFraction(player.x, player.z, camAt.x, camAt.z,
  [spire, wall].filter(c => !footprintHolds(c, player.x, player.z)), .25, y0, y1);
assert.ok(blocked > 0 && blocked < 1, 'a building the line passes through still pulls the camera in, got ' + blocked);

/* the served code applies the rule where the camera is placed */
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(app, /_camList = _camCols\.filter\(c => !footprintHolds\(c, tx, tz\)\)/,
  'the camera ground test skips the colliders the look target stands in');
assert.match(app, /for \(let _i = 0; _i < _camCols\.length; _i\+\+\) \{ if \(footprintHolds\(_camCols\[_i\], tx, tz\)\)/,
  'and the filtered list is built only when a footprint actually holds the target, so an ordinary frame allocates nothing');
console.log('camera footprint holding the player: ok');
