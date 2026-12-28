/* After a first stamp the goal bar kept pointing at the landmark you had just stamped.

   Measured end to end on the live build: fresh identity, card URL, Paris, walked to 4.7 m, the card fired
   "+120 points · first stamp here", points 15 -> 135, and with the card closed the bar still read
   "Eiffel Tower (Paris) · 5 m away · nearby" while the line below had moved on to "Capital Explorer 1 of 3 · next London".

   The clear is narrow: only when the selected stop sits on this city's landmark base, so a taxi, a free bay or a discovery
   selection is never cleared by a stamp. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bodyOf } from './support/read-source.mjs';

const map = readFileSync(fileURLToPath(new URL('../public/localmap.js', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

assert.match(map, /clearStampedLandmark\(\)\{/, 'the clear exists');
assert.match(map, /const byName=!!\(nm&&String\(selected\.name\|\|''\)\.indexOf\(nm\)===0\)/, 'it matches the landmark by its own name: the landmark stop is a place, not the base');
assert.match(map, /const byRing=!!\(lb&&!selected\.vehicle&&!selected\.discovery&&!selected\.taxiArrival&&!selected\.pickup&&Math\.hypot\(selected\.x-lb\.x,selected\.z-lb\.z\)<=ring\+4\)/, /* #566 taxis and discoveries are spared */ 'with the base ring as the fallback');
assert.match(map, /if\(byName\|\|byRing\)clear\(\);/, 'and it clears only when one of those matches');
assert.match(app, /try \{ localMap\.clearStampedLandmark\(\); \} catch/, 'a successful stamp clears it');
/* THE WINDOW IS GONE (#1463). This read `app.slice(at, at + 300)` from the award line, which is a guess at how long the block is -
   the exact failure tests/support/read-source.mjs was written about. A stamp that fails at the transport added two lines between
   the award and the clear and the guess came up 40 characters short, so the test failed on a property that still held. The
   property is the order inside the function: the clear is on the stamp response, after the award, and not in the catch. */
const claim = bodyOf(app, 'async function claimStamp(');
const awardAt = claim.search(/\.textContent = '\+' \+ r\.awarded \+ ' points/);
const clearAt = claim.indexOf('clearStampedLandmark');
const failAt = claim.indexOf('if (e && e.status)'); /* the failure branch, which is where a clear must NOT be: nothing was stamped */
assert.ok(awardAt > 0, 'the award line is written on the stamp response');
assert.ok(clearAt > awardAt && failAt > clearAt, 'and it is cleared on the stamp response, after the award and before the failure branch - not on arrival');
console.log('547 stamped landmark: the nav bar stops pointing at a landmark already in the passport');
