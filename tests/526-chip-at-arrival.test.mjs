/* The chip kept the crossing line after the crossing was over.

   Measured on a 4x-throttled phone viewport arriving into Auckland: the brand pill named "Auckland" at 7442 ms and the chip
   still read "Flight to Auckland · 0 m to the beacon · schematic crossing, just you out here" until 9469 ms, when the frame
   loop next wrote "Stamp · Sky Tower · 37 m". The per-frame sampler showed why: arriveTransit() clears state.transit and then
   awaits enterPlace(), which is the whole city build. The build blocks the frame loop, so the chip cannot be rewritten until
   it finishes - and #523 writes the brand pill inside that build, which is why the pill got there first.

   So the fix is the same phase boundary #523 fixed, on the other writer: the chip is hidden in the same step that clears
   transit, and the next frame writes the line that belongs there. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const hide = "{ const lh = $('landmark-hint'); if (lh) lh.hidden = true; }";
for (const fn of ['async function arriveTransit() {', 'async function abortTransit() {']) {
  const at = app.indexOf(fn);
  assert.ok(at > 0, `${fn} is still there`);
  const body = app.slice(at, at + 900);
  const cleared = body.indexOf('state.transit = null;');
  const hid = body.indexOf(hide);
  assert.ok(cleared > 0, 'it still clears the transit state');
  assert.ok(hid > cleared, 'and hides the crossing chip in the same step, before the build it waits on');
}
/* the frame loop still owns the chip: it unhides it whenever it has a line to write, so hiding it here cannot leave a
   blank slot after the build */
assert.ok(app.includes("lh.hidden = false; lh.classList.remove('is-share');"), 'the transit/proto branches unhide it');
assert.ok(app.includes('if (stampedHere) { lh.hidden = false;'), 'and so does the stamped branch');
console.log('chip at arrival: ok');
