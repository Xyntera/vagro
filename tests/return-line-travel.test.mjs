/* #321 a player who stamps the spire and travels inside the return line's twelve seconds arrived in the new city with BOTH
   the pill (stand-down keyed on the line) and the chip (!state._remember) hidden until the line expired - up to about
   fifteen seconds with no instruction at all in a city they had never seen. The line now ends when the city changes: it is
   about the spire the player just stamped, not about where they land next. Fails on the build that shipped: the line had
   no city of its own and nothing ended it on travel. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.ok(app.includes("state._remember = { at: Date.now(), city };"), 'the line remembers which city it started in, taken from the stamp it belongs to');
assert.ok(app.includes("if (state._remember && state._remember.city && state._remember.city !== state.city) state._remember = null;"), 'and ends when the city changes');
/* the two hides it was leaving behind are still the two hides: no third state was added */
/* #511 the chip still keys on the return line being up - that is the !state._remember in the condition - but no longer on a collect */
assert.ok(app.includes("if (phoneHud && !state._remember) {"), 'the chip still keys on the line being up');
assert.ok(app.includes("const phoneInstr = phoneHud && !state._remember;"), 'and so does the phone instruction');
/* the existing ends (a panel, the twelve seconds) are untouched */
assert.ok(app.includes("if (state._remember && state.panel && state.panel !== 'none') state._remember = null;"), 'a panel still ends it');
assert.ok(app.includes("(Date.now() - state._remember.shownAt) > 12000"), 'and so does the twelve seconds on screen');
console.log('return line travel: ok');
