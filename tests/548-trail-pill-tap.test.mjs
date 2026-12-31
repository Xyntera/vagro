/* The trail pill says "Capital Explorer 1 of 3 · next London" and its tap answered with the wrong instruction.

   Measured after a first stamp in Paris: the pill carries the trail line, sets dataset.trail='1' and clears dataset.next, and the
   click handler has no trail branch - so the tap fell through to the final else, "Walk up to the landmark to stamp it", which is
   about a landmark in the city the player is standing in, not about the next city the pill is naming. The next stop is another
   city, so the tap opens travel, the same action the 'next' branch already takes. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

const at = app.indexOf("fg.addEventListener('click', () => {");
assert.ok(at > 0, 'the pill click handler is where the test thinks it is');
const handler = app.slice(at, at + 1200);
assert.match(handler, /if \(fg\.dataset\.trail === '1'\) \{ openTravelAt\(fg\.dataset\.trailNext\); return; \}/,
  'the trail pill opens travel on the next stop it names');
assert.ok(handler.indexOf("dataset.trail === '1'") < handler.indexOf("pushToast('Walk up to the landmark to stamp it')"),
  'and it does so before the stamp fallback can answer for it');
/* the trail branch still marks the pill, which is what the handler keys on, and records the city it names */
assert.match(app, /el\.dataset\.trail = '1'; el\.dataset\.trailNext = L\.next \|\| '';/, 'the trail branch sets the flag and the next city');
/* #554 the focus is consumed by one render, so a plain Travel open still starts at the top */
assert.match(app, /let travelFocus = '';/, 'the focus is one shot');
/* #560 the focus is taken into a local at the top of the render, so a superseded render cannot arm the next open */
assert.match(app, /const focus = travelFocus; travelFocus = '';/, 'the render consumes the focus up front');
assert.match(app, /if \(focus\) \{ const li = \[\.\.\.list\.children\]\.find\(x => x\.dataset\.placeId === focus\);/, 'the list finds the named row');
assert.match(app, /li\.scrollIntoView\(\{ block: 'center' \}\)/, 'and scrolls to it');
assert.match(app, /const focus = travelFocus; travelFocus = '';/, 'and clears the focus in the same step');
/* #554 the city points column says whose points they are */
/* #1585 SWEEP: the six-word clause became a bare number shown only when it is non-zero. The property #566 wanted - the row says
   points belong to the CITY, not to the player - is now carried by the number sitting in the city row beside "N online", which is
   what this pins instead of the sentence. */
assert.match(app, /\+ ' online' \+ \(\(c\.points \|\| 0\) > 0 \? ' · ' \+ Number\(c\.points\)\.toLocaleString\('en-US'\) \+ ' pts' : ''\)/,
  /* #566 the label names the group */ 'the travel row still carries the city points beside the online count');
console.log('548 trail pill: opens travel on the next stop, marks and scrolls to it, and the points column says what it counts');
