/* The station pill's slot, and the ride bar it has to clear.

   Two defects, both small and both found by the reviewer in 1283:

   1. The pill's bottom was `calc(env(safe-area-inset-bottom) + 84 + barH + 8)`, but the bar it sits above is at a plain
      `bottom: 84px`. This page sets `viewport-fit=cover`, so the layout viewport covers the whole screen and env() is about
      34 px on a notched phone - which put the pill about 34 px higher than the bar it belongs to. The pill is measured from
      the same edge as the bar now.
   2. When the ride bar could not be measured, `barH` fell back to 0 and the pill was written at 92 px, which is BELOW the
      stylesheet's own 238 px fallback - so an unmeasurable bar moved the pill down rather than leaving it where the CSS put
      it. Now an unmeasurable bar writes no inline bottom at all and the stylesheet's value stands.

   Measured at a hub station with a car parked 5.4 m away, 320x568: the bar is 146 px tall, the pill 90x44 at y 286..330, the
   bar's top edge at 338 - an 8 px gap, which is the gap the layout is meant to have.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const css = readFileSync(fileURLToPath(new URL('../public/style.css', import.meta.url)), 'utf8');

function slot() {
  const i = app.indexOf('const want = barH > 0');
  assert.ok(i > 0, 'the pill slot is computed here');
  return app.slice(i, app.indexOf('}', i) + 1);
}

test('the pill is measured from the same edge as the ride bar, with no safe-area term of its own', () => {
  const s = slot();
  assert.match(s, /84 \+ barH \+ 8/, 'the bar is 84 px off the bottom and grows by its own height');
  assert.ok(!/env\(/.test(s), 'no env(safe-area-inset-bottom) in the pill slot: the bar has none either');
  assert.ok(!/calc\(/.test(s), 'a plain px value, not a calc with a second edge in it');
});

test('an unmeasurable bar leaves the stylesheet fallback alone instead of writing a lower slot', () => {
  const s = slot();
  assert.match(s, /barH > 0 \? \(84 \+ barH \+ 8\) \+ 'px' : ''/, 'no inline bottom when the bar cannot be measured');
  assert.match(css, /#hub-act\{position:fixed;left:50%;transform:translateX\(-50%\);bottom:238px;/, 'the stylesheet fallback is a plain 238 px');
  assert.ok(!/bottom:calc\(env\(safe-area-inset-bottom,0px\) \+ 238px\)/.test(css), 'and it no longer adds the inset either');
});

test('the label rule declares its white-space once', () => {
  const i = css.indexOf('#hub-act{');
  const rule = css.slice(i, css.indexOf('}', i) + 1);
  assert.equal((rule.match(/white-space:nowrap/g) || []).length, 1, 'the duplicate nowrap is gone from the pill rule');
  assert.match(css, /#hub-act>span\{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\}/, 'and the span still carries the ellipsis properties');
});

test('the pill still yields to the mission line when the band is too short', () => {
  assert.match(app, /if \(\(fgB && top < fgB \+ 4\) \|\| \(brandB && top < brandB \+ 4\)\) b\.hidden = true;/, 'the yield branch is untouched and now guards both edges');
  assert.match(app, /const top = window\.innerHeight - lift - b\.offsetHeight;|const top = window\.innerHeight - \(84 \+ barH \+ 8\)/, 'and it still measures from the pill slot');
});
