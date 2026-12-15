/* The count without the direction is the bug.

   Measured on a fresh player at 393x873, live 1284: from 37 s to the end of a six-minute session the only thing on screen
   was the daily line "Collect X Layer shard 2/5". In those five minutes the player walked 85 m in a straight line to the map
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
  assert.match(h, /for \(const q of pickups\) \{ if \(!q\.alive\) continue;/, 'the nearest live item, from the same pickups array the beam reads');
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
