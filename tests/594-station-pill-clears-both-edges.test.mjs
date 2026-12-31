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
/* #1585 SWEEP, rewritten: this pin used to match a COMMENT ("84 is the ride bar's own offset..."), so it went red when someone
   edited the prose and stayed green when someone broke the code. Proven: with 84 changed to 96 in the sum, the old pin passed.
   The property that matters is that the constant is ADDED to the measured bar height rather than replaced by it, so the pin now
   asserts the shape of the sum. */
assert.ok(/const want = barH > 0 \? \(\d+ \+ barH \+ 8\) \+ 'px' : '';/.test(app),
  'the ride bar offset is a floor added to the measured height, not a replacement for it');
/* #1585 SWEEP: the NUMBER was unpinned. Proven before this line existed: with 84 changed to 96 the whole file still passed, so
   the guard above was decorative on its own. 84 is measured, not typical - the bar itself read 94, 146 and 130 px on three
   screens, which is why the constant is a floor added to the measurement rather than a height. */
assert.match(app, /const want = barH > 0 \? \(84 \+ barH \+ 8\) \+ 'px' : '';/, 'the ride bar floor is 84 px');

console.log('the station pill clears the mission pill and the brand pill: ok');
