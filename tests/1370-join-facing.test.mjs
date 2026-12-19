/* #1370 a join link puts the player two and a half metres from their friend and leaves the camera on whatever yaw the tab
   loaded with, so the first thing they see is a wall and they have to turn round to find who they came for.

   The property: arriving somewhere for a reason means looking at the reason. Fails on 1369. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf("You joined your friend here.");
assert.ok(at > 0, 'the friend-join path still exists');
const before = app.slice(Math.max(0, at - 900), at);
assert.ok(/inviteTeleport\(r\)/.test(before), 'the join link places the player through the one invite placement');

/* #1373 moved the placement and the camera turn into inviteTeleport, which the accept path shares; this test keeps only the
   join link's own claim - that it arrives through that placement rather than a second copy of it. The turn itself, the
   helper, and both callers are held by tests/1373-invite-teleport-turns, and the bearing formula is measured in
   tests/1372-one-bearing. */
