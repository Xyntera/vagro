/* #1370 a join link puts the player two and a half metres from their friend and leaves the camera on whatever yaw the tab
   loaded with, so the first thing they see is a wall and they have to turn round to find who they came for.

   The property: arriving somewhere for a reason means looking at the reason. Fails on 1369. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf("You joined your friend here.");
assert.ok(at > 0, 'the friend-join path still exists');
const before = app.slice(Math.max(0, at - 900), at);
assert.ok(/player\.x = r\.x \+ 2\.5/.test(before), 'the player is still placed beside them');
assert.ok(/cam\.yaw = bearingTo\(r\.x, r\.z\)/.test(before), 'and the camera turns to face them');

/* #1372 moved the bearing formula into bearingTo, which the clue view and the "N m that way" line now share. The old
   assertion here matched the same atan2 text twice, which is what let the two agree by luck rather than by construction;
   the formula itself is measured in tests/1372-one-bearing, and this one only has to see the camera turn. */
