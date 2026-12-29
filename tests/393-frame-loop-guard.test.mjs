/* #393 the second half of the Dec 14 failure path. Keeping `worldData` readable fixed the case where a build that had a
   previous world failed; it did not cover a first-ever build that fails, where there is no previous world at all and every
   world updater in the frame loop would throw on the first frame. The guard sits on the updaters that need a world, so the
   renderer, the camera and the labels keep running and the failure screen sits over a live page rather than a frozen one.
   The screen also has to say what Retry does, because it no longer looks like the dead page it replaced. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const loopAt = app.indexOf('updateCamera(dt);'); /* #1510 the camera runs on the same dt as the player, so this is the anchor */
assert.ok(loopAt > 0, 'the frame loop was found');
/* the guard is written just above the updaters, so read the window that starts at it */
const loop = app.slice(loopAt - 1400, loopAt + 1400); /* #1510 the window has to reach past the camera line, which now carries the reason it runs on one clock */

/* every updater that reads worldData.colliders or worldData.groundY is inside the world guard */
for (const fn of ['updateCamera(dt)', 'updateBalls(dt)', 'updateWaves(dt)', 'updateBoatWake(dt)', 'updateDustPuffs(dt)']) {
  assert.ok(loop.includes(fn), fn + ' is still called from the loop');
}
const guard = loop.slice(loop.indexOf('if (worldData) {'), loop.indexOf('updateRemotes(dtRaw)'));
assert.ok(/if \(worldData\) \{/.test(guard), 'the world-dependent updaters are behind an if (worldData) guard');
for (const fn of ['updateCamera(dt)', 'updateBalls(dt)', 'updateWaves(dt)', 'updateBoatWake(dt)', 'updateDustPuffs(dt)']) {
  assert.ok(guard.indexOf(fn) > guard.indexOf('if (worldData) {'), fn + ' runs inside the guard, not before it');
}
/* and the loop still re-arms itself before it does any work, so a throw cannot end rendering */
const arm = app.indexOf('requestAnimationFrame(loop);');
assert.ok(arm > 0 && arm < loopAt, 'the loop re-arms before the frame work');
/* updateRemotes touches only the remote roster, which exists without a world */
assert.ok(loop.includes('updateRemotes(dtRaw)'), 'the remotes still update with no world, and on real frame time since #531');

/* the failure screen tells the player what Retry does */
assert.ok(/Retry reloads this page/.test(app), 'the failure copy says what Retry does');
