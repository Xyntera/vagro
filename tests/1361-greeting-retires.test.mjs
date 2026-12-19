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

/* the retirement is what sets it */
assert.ok(/state\._fgWelcomeDone = 1/.test(app), 'the retirement marks the session');
const retire = app.slice(app.indexOf("el.dataset.welcome === '1'"), app.indexOf("el.dataset.welcome === '1'") + 160);
assert.ok(/_fgWelcomeDone = 1/.test(retire), 'and it is set on the line that retires the pill');
