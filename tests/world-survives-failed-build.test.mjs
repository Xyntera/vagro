/* Dec 14: a city that failed to build froze the page. loadCityBody nulled `worldData` at the start of every load and again
   in its catch, and the frame loop reads `worldData.colliders` and `worldData.groundY` every frame - so the loop threw and
   rendering stopped, leaving the player on the failure screen with a Retry button that had no live loop behind it.
   The previous world is already off the scene when a build starts, so keeping it readable costs nothing and the loop lives. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.equal(/worldData = null/.test(app), false, 'nothing nulls the world the frame loop reads');

/* the build body keeps the previous world from the moment it starts clearing the scene */
const body = app.slice(app.indexOf('async function loadCityBody'), app.indexOf('const PLACE_LL'));
assert.ok(body.length > 1000, 'loadCityBody was found');
/* #1585 SWEEP, deleted: this matched a COMMENT inside loadCityBody. What it used to claim: that the build explains why it keeps
   the previous world readable. The behaviour is pinned above and below on the code - nothing nulls worldData, and a failed build
   still shows the failure screen. */

/* a failed build still tells the player, and still offers the retry */
assert.ok(/showBuildFailure\(_fail\)/.test(body), 'a failed build still shows the failure screen');
assert.ok(/recordBuildFailure\(err, id, 'loadCityBody'\)/.test(body), 'and still records the failure');

/* the loop must keep its own guard too: one frame error must not end rendering for the session */
/* #1673 THE PROPERTY IS "BEFORE IT DOES ANY WORK", NOT "ADJACENT TO THE REVEAL CHECK". The old regex pinned the line after
   the re-arm, so adding a sampler between them - work that is not the loop's own guard - went red while the property still held.
   Read the first statement of the loop instead: whatever gets added after it, the frame is still requested before anything else. */
{
  const at = app.indexOf('function loop(t) {');
  assert.ok(at > -1, 'the loop is in the app');
  const firstStmt = app.slice(at, at + 600).split('\n').slice(1).map(l => l.trim()).find(l => l && !l.startsWith('/*') && !l.startsWith('*') && !l.startsWith('//'));
  assert.ok(/^requestAnimationFrame\(loop\);$/.test(firstStmt), 'the loop re-arms itself before it does any work: ' + firstStmt);
}
