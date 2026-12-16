/* #600 two players arriving in the same city landed on the identical standing point, 0.1 m apart: the first second of a
   meeting was one body with a stranger's name on it.

   The rule: a player who has not moved yet steps aside once, away from a player standing in the same square metre, and only
   the player with the larger id steps. That way exactly one of a pair moves, the first arrival keeps the point the spawn probe
   cleared, and two clients can never chase each other across the plaza.

   Fails on the pre-change file: stepAside does not exist there, so this file cannot even import it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stepAside } from '../public/spawn-ring.js';

const me = { x: 1.6, z: -16.8 };

/* nobody else in the city: the player does not move at all, so a solo arrival is byte-identical to before */
assert.equal(stepAside(me, [], 'p_b'), null, 'a lone arrival keeps the spawn probe point');
assert.equal(stepAside(me, [{ id: 'p_a', x: 40, z: 40 }], 'p_b'), null, 'a player across the plaza is not a reason to move');

/* the same square metre: the larger id steps aside by the gap, the smaller one stays where it is */
const sameTile = [{ id: 'p_a', x: 1.6, z: -16.8 }];
assert.equal(stepAside(me, sameTile, 'p_a'), null, 'the smaller id keeps its ground');
const aside = stepAside(me, sameTile, 'p_b');
assert.ok(aside, 'the larger id steps aside');
assert.ok(Math.hypot(aside.x - 1.6, aside.z + 16.8) > 1.8, 'and moves a body length, not a hair: ' + JSON.stringify(aside));
assert.ok(Number.isFinite(aside.x) && Number.isFinite(aside.z), 'the step is a real point');

/* 0.1 m apart, the case measured live: it steps away from the other player rather than along a fallback */
const close = [{ id: 'p_a', x: 1.6, z: -16.9 }];
const back = stepAside(me, close, 'p_b');
assert.ok(back, 'a player 0.1 m away is stepped away from');
assert.ok(back.z > -16.8, 'away from them, not through them: ' + JSON.stringify(back));
assert.ok(Math.hypot(back.x - close[0].x, back.z - close[0].z) > 1.8, 'and the two end up a body length apart');

/* only the nearest one matters, and only if it is within reach */
assert.equal(stepAside(me, [{ id: 'p_a', x: 1.6, z: -15 }], 'p_b'), null, '1.8 m away is outside the 1.6 m reach');

/* the pass is in the world poll and is once-only, guarded on the player not having moved */
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(app, /import \{ standingPoint, gapToBase, stepAside \} from '\/spawn-ring\.js'/, 'the rule is the shared one');
assert.ok(app.includes('if (!state._spawnNudged && !state._moved && player) {'), 'it runs once, and only before the player has walked');
assert.ok(app.includes('const aside = stepAside(player, others, state.account && state.account.playerId);'), 'and it reads the player it is about');

/* two players escaping the same neighbour do not land on each other: this is what happened when four stood on one tile */
{
  const crowd = [{ id: 'p_a', x: 1.6, z: -16.8 }];
  const e1 = stepAside({ x: 1.6, z: -16.8 }, crowd, 'p_m');
  const e2 = stepAside({ x: 1.6, z: -16.8 }, crowd, 'p_z');
  assert.ok(e1 && e2, 'both step');
  assert.ok(Math.hypot(e1.x - e2.x, e1.z - e2.z) > 1.2, 'and they do not land on each other: ' + JSON.stringify([e1, e2]));
  assert.ok(Math.hypot(e1.x - 1.6, e1.z + 16.8) > 1.8, 'each is still a body length from the player they stepped away from');
}

console.log('two arrivals do not land in each other: ok');
