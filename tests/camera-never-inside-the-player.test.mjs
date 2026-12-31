/* #1583f THE CAMERA MUST NOT END UP INSIDE THE PLAYER. His 75-second recording shows the character filling the frame for
   seconds at a time. Measured with ops/rig/camera-clearance.mjs - 720 samples, the player standing against a wall, twelve
   yaws each - the shipped build reached 0.45u from the look target (the head) and put 18 of 720 samples inside the body.
   The fix is a real minimum distance plus a climb over the obstruction instead of a pull-in through the avatar.

   WHAT THIS TEST IS AND IS NOT: it is a structural guard, not the measurement. It fails if either pull-in path goes back
   to a sub-body floor or if the floor is removed, which is the exact regression. The behavioural number comes from the rig,
   because this suite has no browser in it and a test that silently skipped would be worse than no test. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.match(app, /const MIN_CAM_D = 2\.6;/, 'the camera has a named minimum distance from the look target');
/* both pull-in paths use it */
const floorUses = app.match(/Math\.max\(MIN_CAM_D, seg\.d - \.6\)|Math\.max\(MIN_CAM_D, seg2\.d - \.6\)/g) || [];
assert.equal(floorUses.length, 2, 'both pull-in paths floor at the minimum distance, not at a sub-body one');
/* and the old floors are gone: 0.45u and 1.1u from the head are inside the model */
assert.ok(!/Math\.max\(\.45, seg2\.d - \.6\)/.test(app), 'the 0.45u transition-clamp floor is gone');
assert.ok(!/Math\.max\(1\.1, seg\.d - \.6\)/.test(app), 'the 1.1u occluder-ray floor is gone');
/* going over instead of in */
assert.match(app, /camera\.position\.y \+= \.35; dy \+= \.35;/, 'when the floor distance is still blocked the camera climbs');
console.log('camera never inside the player: ok');
