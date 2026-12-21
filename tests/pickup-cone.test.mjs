/* #301 the first frame has to contain something to walk to. These numbers are measured, not invented: the four hub spots
   and their screen positions come from a live rig on a 390 px phone screen, and the camera constants from the same frame.
   Without pickup-cone.js this test cannot even import, so it fails on the old build. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { frameNdc, inFirstFrame, frameScore } = require('../pickup-cone.js');
const SPAWN = [0, -16.6]; /* elysiumhub, from SPAWN_AT in server.js */

/* measured on the live build at 390x844: px 195, 90, 300 were on screen; 462, 637 and 1181 were not */
const measured = [
  { x: 0, z: -19, px: 195, on: true },
  { x: -1.8, z: -20.4, px: 90, on: true },
  { x: 1.8, z: -20.4, px: 300, on: true },
  { x: 9.6, z: -35.5, px: 462, on: false },
  { x: 3.5, z: -13, px: 637, on: false },
  { x: 4.3, z: -10.1, px: 1181, on: false },
];
for (const s of measured) {
  assert.equal(inFirstFrame(s.x, s.z, SPAWN), s.on, `spot at (${s.x}, ${s.z}) should be ${s.on ? 'in' : 'out of'} the first frame`);
  /* the model has to agree with the screen where it decides anything: inside the frame, within 0.12 NDC of the measured
     pixel. Beyond the frame edge the model drifts a few percent, which cannot change a verdict that is already "out". */
  const want = (s.px / 390) * 2 - 1;
  const got = frameNdc(s.x, s.z, SPAWN);
  if (s.on && Number.isFinite(got)) assert.ok(Math.abs(got - want) < 0.12, `(${s.x}, ${s.z}) projects to ${got.toFixed(2)} NDC, the screen said ${want.toFixed(2)}`);
}
/* a spot behind the player is never in the first frame, however close it is */
assert.equal(inFirstFrame(0, -10, SPAWN), false);
/* and a spot under the camera is not ahead of it */
assert.equal(inFirstFrame(0, -6.6, SPAWN), false);
/* the ranking puts a visible spot ahead of a nearer invisible one */
const near = frameScore(3.5, -13, SPAWN, 3.6);
const ahead = frameScore(0, -19, SPAWN, 2.4);
assert.ok(ahead[0] === 0 && near[0] === 1, 'visible first, distance second');
console.log('pickup cone: ok');
