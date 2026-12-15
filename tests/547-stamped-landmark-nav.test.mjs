/* After a first stamp the goal bar kept pointing at the landmark you had just stamped.

   Measured end to end on the live build: fresh identity, card URL, Paris, walked to 4.7 m, the card fired
   "+120 points · first stamp here", points 15 -> 135, and with the card closed the bar still read
   "Eiffel Tower (Paris) · 5 m away · nearby" while the line below had moved on to "Capital Explorer 1 of 3 · next London".

   The clear is narrow: only when the selected stop sits on this city's landmark base, so a taxi, a free bay or a discovery
   selection is never cleared by a stamp. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const map = readFileSync(fileURLToPath(new URL('../public/localmap.js', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

assert.match(map, /clearStampedLandmark\(\)\{ const lb=\(getWorld\(\)\|\|\{\}\)\.landmarkBase; if\(selected&&lb&&Math\.hypot\(selected\.x-lb\.x,selected\.z-lb\.z\)<1\)clear\(\); \}/,
  'the clear is limited to a selection sitting on the landmark base');
assert.match(app, /try \{ localMap\.clearStampedLandmark\(\); \} catch/, 'a successful stamp clears it');
const at = app.indexOf("el.textContent = '+' + r.awarded + ' points");
assert.ok(at > 0 && app.slice(at, at + 300).includes('clearStampedLandmark'), 'and it is cleared on the stamp response, not on arrival');
console.log('547 stamped landmark: the nav bar stops pointing at a landmark already in the passport');
