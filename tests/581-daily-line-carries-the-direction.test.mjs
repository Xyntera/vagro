/* The count without the direction is the bug.

   Measured on a fresh player at 393x873, live 1284: from 37 s to the end of a six-minute session the only thing on screen
   was the daily line "Collect Elysium shard 2/5". In those five minutes the player walked 85 m in a straight line to the map
   edge and the points froze at 145. The mission pill retires after the first session (#209) and this line takes over, so a
   second-session player was getting less direction than a first-timer.

   The line is drawn in two places - the early branch that runs while the mission queue is on collect, and the fall-through
   branch that runs when the queue has nothing to say - and the first version of this fix only reached the second one, which
   is why the live sample still showed a bare count. Both call sites now go through one helper, and this test pins that.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

function helper() {
  const i = app.indexOf('function collectCountText(');
  assert.ok(i > 0, 'the helper exists');
  return app.slice(i, app.indexOf('\n}', i) + 2);
}

test('the count carries the nearest live item distance', () => {
  const h = helper();
  assert.match(h, /const n = nearestPickupPoint\(\);/, 'the count reads the shared nearest-pickup reader');
  assert.match(h, /cs \+= ' · ' \+ d \+ ' m'/, 'the distance goes in the count slot');
  assert.match(h, /if \(d > 1\)/, 'a target already under the player prints no number');
});

test('both places that draw the line use the helper', () => {
  const draws = app.match(/collectCountText\(/g) || [];
  assert.equal(draws.length, 3, 'one definition and two call sites, got ' + draws.length);
  assert.match(app, /const cntTxt = collectCountText\(have, cg \? cg\[2\] : 5\);/, 'the branch the player actually sees while the queue is on collect');
  assert.match(app, /pick\[0\] === 'collect' \? collectCountText\(n, pick\[2\]\) : n \+ '\/' \+ pick\[2\]/, 'and the fall-through branch');
});

test('the distance is not gated on the first session', () => {
  const h = helper();
  assert.ok(!/_fgStamp|prefGet\('fgoal'/.test(h), 'no first-session flag decides whether the direction shows');
});

test('the tap turns the camera, and not only when the mission queue says collect', () => {
  /* The line's own goal decides, because the state where this line is alone on screen is the state where the queue is on
     something else: measured live, a player with two items collected and no stamp had the queue on stamp, and the old test
     sent the tap to the goals panel instead of turning the camera. */
  const i = app.indexOf("dl.addEventListener('click'");
  assert.ok(i > 0, 'the tap handler exists');
  const tap = app.slice(i, i + 1200);
  assert.match(tap, /state\._dailyKey === 'collect' \|\| missionStep\(\) === 'collect'/, 'the line own goal decides');
  assert.match(tap, /const p = nearestPickupPoint\(\)/, 'the target is the same nearest live pickup the count reads');
  assert.match(tap, /cam\.yaw = Math\.atan2\(p\.x - player\.x, p\.z - player\.z\)/, 'one shot yaw, no easing target');
  assert.match(tap, /pushToast\(Math\.round\(p\.d\) \+ ' m that way'/, 'and it says how far');
});

test('the count and the tap read one source', () => {
  const h = app.slice(app.indexOf('function nearestPickupPoint('), app.indexOf('function syncDailyLine'));
  assert.match(h, /for \(const q of pickups\) \{ if \(!q\.alive\) continue;/, 'the shared nearest-pickup reader');
  assert.match(h, /const n = nearestPickupPoint\(\);/, 'and the count uses it rather than its own loop');
});
