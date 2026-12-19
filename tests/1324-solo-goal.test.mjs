/* #1324 the daily line offered "Say hello in chat 0/1" to a player alone in a city. It is a social goal with no one to hear
   it, in a world where the presence pill itself hides below two explorers (#367), so the line asked for something the words
   could not deliver and it held the slot that the daily line and the share invite compete for.

   The property this pins: a goal that needs someone else is offered only when someone else is there, and the two places that
   choose the day's goal both consult it - the held goal and the rotation. Everything else stays offered, so a solo player
   always has a goal they can finish alone.

   It fails on 1323: there is no goalOffered and both pickers take any unfinished goal. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function goalOffered(');
assert.ok(at > 0, 'goalOffered exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
const offered = (g, online) => new Function('state', body + '\nreturn goalOffered;')({ _online: online })(g);

/* the social goal: only with company */
assert.equal(offered(['chat', 'Say hello in chat', 1], 1), false, 'alone: chat is not offered');
assert.equal(offered(['chat', 'Say hello in chat', 1], undefined), false, 'and before the first world poll the count is 1, so still alone');
assert.equal(offered(['chat', 'Say hello in chat', 1], 0), false, 'a zero count is not company either');
assert.equal(offered(['chat', 'Say hello in chat', 1], 2), true, 'two explorers: offered');
assert.equal(offered(['chat', 'Say hello in chat', 1], 7), true, 'and with a crowd');

/* everything else is a solo goal and stays offered */
for (const g of [['collect', 'Collect 5 items', 5], ['stamp', 'Stamp a landmark', 1], ['city', 'Visit 2 cities', 2], ['route', 'Travel 400 m on a vehicle', 400]]) {
  assert.equal(offered(g, 1), true, g[0] + ' is offered alone');
  assert.equal(offered(g, undefined), true, g[0] + ' is offered before the first poll');
}

/* a state that throws does not take the line away: the failure direction is the solo goals, not a blank slot */
assert.equal(new Function('state', body + '\nreturn goalOffered;')(null)(['collect', 'Collect 5 items', 5]), true, 'no state still offers a solo goal');
assert.equal(new Function('state', body + '\nreturn goalOffered;')(null)(['chat', 'Say hello in chat', 1]), false, 'and never the social one');

/* both pickers consult it: the held goal can be released, and the rotation cannot land on chat alone */
assert.ok(/if \(held && \(s\.n\[held\[0\]\] \|\| 0\) < held\[2\] && goalOffered\(held\)\) pick = held;/.test(app),
  'the held goal is dropped when it stops being offered');
assert.ok(/for \(const g of order\) if \(\(s\.n\[g\[0\]\] \|\| 0\) < g\[2\] && goalOffered\(g\)\) \{ pick = g; break; \}/.test(app),
  'the rotation skips a goal that needs company');
