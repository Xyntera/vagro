/* The station pill in the hub is a tap target, and a tap target is 44 px.

   Measured on the live build at 393x873 with the real label ("Open the Launchpad"): the pill laid out 205x41 - 12 px of
   padding top and bottom, a 15.4 px line, and a 1 px border, with height:auto. The house rule is 44 px, so the pill was
   3 px short of it on every phone, and it is the only control the player has at a station.

   The fix is a min-height on the border box, not more padding: box-sizing is already border-box here, so 44 px is the
   whole target. Flex centering keeps the label on the middle line when the min-height takes over from the padding.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

function rule(selector) {
  const i = css.indexOf(selector + '{');
  assert.ok(i >= 0, selector + ' rule exists');
  const j = css.indexOf('}', i);
  return css.slice(i, j + 1);
}

test('the station pill is at least 44 px tall on its border box', () => {
  const r = rule('#hub-act');
  assert.match(r, /box-sizing:\s*border-box/, 'the min-height measures the whole tap target');
  const m = /min-height:\s*(\d+)px/.exec(r);
  assert.ok(m, '#hub-act declares a min-height');
  assert.ok(Number(m[1]) >= 44, 'the tap target is 44 px or more, got ' + m[1]);
});

test('the label stays on the middle line when the min-height sets the height', () => {
  const r = rule('#hub-act');
  assert.match(r, /display:\s*(inline-)?flex/, 'the pill centers its label as a flex box');
  assert.match(r, /align-items:\s*center/, 'vertically centered');
});

test('the station pill is still the one the game hides and shows', () => {
  assert.match(css, /#hub-act\[hidden\]\{display:none\}/, 'hidden still wins over the new display value');
});
