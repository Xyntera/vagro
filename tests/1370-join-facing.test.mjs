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
assert.ok(/cam\.yaw = Math\.atan2\(r\.x - player\.x, r\.z - player\.z\)/.test(before), 'and the camera turns to face them');

/* the same formula the "N m that way" line uses, so the two cannot disagree about which way is which */
assert.ok(/cam\.yaw = Math\.atan2\(p\.x - player\.x, p\.z - player\.z\)/.test(app), 'the bearing formula matches the existing one');
