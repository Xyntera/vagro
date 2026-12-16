/* #594 the station pill's slot guard is two-sided.

   The guard only ever looked down at the mission pill. Measured on the live build at 390x300 with the ride bar 130 px tall, the
   station pill landed at 34..78 and sat under the brand pill, which draws around 24..70 - the pill ran off the top of the screen
   because nothing checked the top edge. The band it has to fit into is between the brand pill's bottom and the mission pill's
   top; if the slot does not clear both, the pill hides.

   Fails on the pre-change file: the guard read `if (fgB && top < fgB + 4) b.hidden = true;` and never measured the brand pill. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the station tick, comments stripped: the fix's own comment quotes the old one-sided guard */
const block = (() => {
  const i = app.indexOf("b.id = 'hub-act'");
  assert.ok(i > 0, 'the station pill block exists');
  return app.slice(i, app.indexOf('}, 500);', i)).replace(/\/\*[\s\S]*?\*\//g, '');
})();

assert.ok(/const brand = document\.querySelector\('\.lk-brand'\);/.test(block), 'the top edge measured is the brand pill');
assert.ok(/const brandB = \(brand && brand\.getBoundingClientRect\(\)\.height\) \? brand\.getBoundingClientRect\(\)\.bottom : 0;/.test(block),
  'its bottom is read, and reads 0 when there is no brand pill to measure');
assert.ok(/if \(\(fgB && top < fgB \+ 4\) \|\| \(brandB && top < brandB \+ 4\)\) b\.hidden = true;/.test(block),
  'the pill hides when it would reach either edge');
assert.ok(!/if \(fgB && top < fgB \+ 4\) b\.hidden = true;/.test(block), 'the one-sided guard is gone');
assert.ok(/b\.hidden = true;/.test(block), 'the branch still hides the pill');
assert.ok(/84 is the ride bar's own offset from the bottom of the layout viewport - a floor, not a typical bar height/.test(app),
  'the constant says what it is');

console.log('the station pill clears the mission pill and the brand pill: ok');
