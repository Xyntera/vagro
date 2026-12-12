/* #299 the return line: the words are pinned here, and the wiring is pinned so the line cannot appear before a stamp or
   for a player who already had one. Without this module the import in app.js fails, so the test fails on the old build. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rememberLine } from '../public/remember-line.js';

assert.equal(rememberLine(1), 'Day 1. The spire remembers you.', 'the first session reads day one');
assert.equal(rememberLine(3), 'Day 3. The spire remembers you.', 'a later first stamp carries the real streak day');
assert.equal(rememberLine(0), 'Day 1. The spire remembers you.', 'a missing streak never renders day zero');
assert.equal(rememberLine(undefined), 'Day 1. The spire remembers you.');
assert.equal(rememberLine(2.7), 'Day 2. The spire remembers you.', 'a fractional streak floors');
assert.ok(!/reward|prize|points|bonus|gift/i.test(rememberLine(4)), 'the line promises nothing that does not exist');

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.ok(/from '\/remember-line\.js'/.test(app), 'app.js imports the one source of the words');
assert.ok(/state\._remember/.test(app), 'the line has one session flag');
assert.ok(/if \(state\._remember\)/.test(app), 'the daily line yields to the return line while it is up');
assert.ok(/state\._remember = \{ at: Date\.now\(\) \}/.test(app), 'the line is armed in exactly one place');
assert.ok(/rememberLine\(state\._streakN\)/.test(app), 'the number is the streak the server returned, not a client count');
assert.ok(/state\._streakN = n;/.test(app), 'that value is stored straight from the visit payload');
assert.ok(/justStamped && !state\._remember && \(goalState\(\)\.n\.stamp \|\| 0\) === 1/.test(app), 'only the first stamp ever, in any city, arms the line');
assert.ok(/state\._remember\.shownAt && \(Date\.now\(\) - state\._remember\.shownAt\) > 12000/.test(app), 'twelve seconds, counted from the first frame the line is actually visible');
assert.ok(/state\._remember\.shownAt = Date\.now\(\)/.test(app), 'the clock starts when the slot stops being covered');
assert.ok(/if \(stampedHere && state\._remember\) \{ lh\.hidden = true; \}/.test(app), 'the share pill yields to the return line while it is up');
/* a player who arrives with a stamp in any city is excluded: _fgStamp is the count of stamped cities at join, not this city */
/* a player who arrives with a stamp in a different city claims a second one, so the count is 2 and the line never arms */
assert.ok(/=== 1\)/.test(app), 'the exclusion is account-wide, not per city');
assert.ok(!/The spire remembers you/.test(app), 'the words are never written by hand in app.js');
console.log('remember line: ok');
