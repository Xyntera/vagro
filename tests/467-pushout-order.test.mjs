/* The probed spawn is applied before the push-out, not after it.

   Reviewer, 10:27pm on #449: "If the player is inside a collider at the provisional spawn, the push can move him more than the
   0.8 m the spawn correction tests, so the correction then skips and he stays at the pushed point rather than the probed spawn.
   Both are free points, so it is cosmetic, but the order is backwards: correct the spawn first, then push out."

   Source assertion: it can see which block comes first in loadCityBody and cannot see a player standing in either place. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const spawnAt = app.indexOf('window.__spawnMoved');
const pushAt = app.indexOf('window.__pushOutErr');
assert.ok(spawnAt > 0 && pushAt > 0, 'both blocks are still in app.js');
assert.ok(spawnAt < pushAt, 'the probed spawn is applied before the push-out runs: spawn at ' + spawnAt + ', push-out at ' + pushAt);
