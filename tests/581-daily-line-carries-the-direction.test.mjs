/* The count without the direction is the bug.

   Measured on a fresh player at 393x873, live 1284: from 37 s to the end of a six-minute session the only thing on screen
   was the daily line "Collect X Layer shard 2/5". In those five minutes the player walked 85 m in a straight line to the map
   edge and the points froze at 145. The mission pill retires after the first session (#209) and this line takes over, so a
   second-session player was getting less direction than a first-timer.

   So the collect step on this line now carries the nearest item's distance, from the same missionTarget() the chip and the
   world beam use. The test pins three things: the distance is composed for the collect step, it comes from missionTarget()
   rather than a hardcoded place, and it is not gated on the first session - a returning player must never be less guided.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

function dailyBody() {
  const i = app.indexOf('function syncDailyLine');
  assert.ok(i > 0, 'syncDailyLine exists');
  const j = app.indexOf('setInterval(() => { try { syncDailyLine(); }', i);
  assert.ok(j > i, 'and ends before its interval');
  return app.slice(i, j);
}

test('the collect step on the daily line carries the nearest distance', () => {
  const b = dailyBody();
  assert.match(b, /if \(pick\[0\] === 'collect' && missionStep\(\) === 'collect'\)/, 'only the collect step gets a distance');
  assert.match(b, /const t = missionTarget\(\);/, 'the target is the mission target, the same one the chip and beam use');
  assert.match(b, /cs \+= ' · ' \+ d \+ ' m'/, 'the distance goes in the count slot');
});

test('the distance is not gated on the first session', () => {
  const b = dailyBody();
  const i = b.indexOf("pick[0] === 'collect'");
  assert.ok(i > 0);
  const around = b.slice(Math.max(0, i - 300), i + 300);
  assert.ok(!/_fgStamp|prefGet\('fgoal'/.test(around), 'no first-session flag decides whether the direction shows');
});

test('a target that is already under the player adds no number', () => {
  const b = dailyBody();
  assert.match(b, /if \(d > 1\) cs \+=/, 'a distance of one metre or less is not printed');
});
