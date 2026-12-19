/* #1361 #1338 made the offered goal set grow when company arrives, so a returning player who finished their goals alone could
   read "All of today's goals done" and then see "Welcome back. 1 daily goal left" reappear when someone joined the city - a
   greeting for an arrival already greeted.

   The property: a greeting retires for the session once the goals it counts are done, and does not come back because the set
   grew. Fails on 1360. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function fgWelcome(');
assert.ok(at > 0, 'fgWelcome exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);

/* run the real function against stubs: returning, one goal left, and the session flag */
const build = (state, left) => new Function('state', 'goalsLeft', body + '\nreturn fgWelcome;')(state, () => left)();

assert.ok(build({ _returning: 1 }, 1), 'a returning player with goals left is greeted');
assert.equal(build({ _returning: 1, _fgWelcomeDone: 1 }, 1), null, 'but not after the greeting retired for the session');
assert.equal(build({ _returning: 0 }, 1), null, 'and never on a first visit');

/* the mark is written where the day closes, not by the pill's render - #1362 moved it there because the pill is hidden
   during a crossing and the city goal, which closes the day most often, completes during one */
assert.ok(/state\._returning\) state\._fgWelcomeDone = 1/.test(app), 'the day closing marks the session, for returners');
