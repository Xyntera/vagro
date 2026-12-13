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
assert.ok(/if \(state\._remember && \(!collectHasTarget\(\) \|\| heldTooLong\)\)/.test(app), 'the daily line yields to the return line while it is up, and the return line yields in turn while the collect step has a target to point at - capped at ten seconds, so a live pickup cannot starve it (#329/#333)');
assert.ok(/state\._remember = \{ at: Date\.now\(\), city \}/.test(app), 'the line is armed in exactly one place, and it records the STAMPED city it belongs to (#321/#322: state.city can already be the new city if the response lands after a travel)');
assert.ok(/rememberLine\(state\._streakN\)/.test(app), 'the number is the streak the server returned, not a client count');
assert.ok(/state\._streakN = n;/.test(app), 'that value is stored straight from the visit payload');
/* #303 incident 2: the daily goal store counts today, not ever, so the line arms on the server's lifetime count */
assert.ok(app.includes("if (r.stampsEver === 1 && Number(r.awarded) > 0 && !state._remember)"), 'the line arms on the server lifetime count, and only when the stamp itself was new');
assert.ok(!/justStamped && !state\._remember/.test(app), 'the daily goal store no longer arms it');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
assert.ok(server.includes('async stampsCount(playerId)'), 'the server counts lifetime stamps');
assert.ok(/stampsEver, points:/.test(server), 'the stamp route returns it');
assert.ok(/state\._remember\.shownAt && \(Date\.now\(\) - state\._remember\.shownAt\) > 12000/.test(app), 'twelve seconds, counted from the first frame the line is actually visible');
assert.ok(/if \(!state\._remember\.shownAt\) state\._remember\.shownAt = Date\.now\(\);/.test(app), 'the clock starts when the line first claims the slot, not when it is first laid out (#336: while the pill is up the line is CSS-hidden, so a visible-frame clock never started and the line never expired)');
assert.ok(!/getComputedStyle\(el\)\.display !== 'none'\) state\._remember\.shownAt/.test(app), 'the visible-frame condition is gone');
assert.ok(/if \(stampedHere && state\._remember\) \{ lh\.hidden = true; \}/.test(app), 'the share pill yields to the return line while it is up');
/* a player who arrives with a stamp in any city is excluded: _fgStamp is the count of stamped cities at join, not this city */
/* a player who arrives with a stamp in a different city claims a second one, so the count is 2 and the line never arms */

assert.ok(!/The spire remembers you/.test(app), 'the words are never written by hand in app.js');
console.log('remember line: ok');
