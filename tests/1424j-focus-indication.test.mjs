/* #1424j the board's keyboard focus indication, and the guard that keeps it from going quiet.

   The board is a [tabindex] element, so #90's catch-all (style.css:2181, html body [tabindex]:focus-visible) painted it with a
   3px #ff8a2a rectangle and a 5px dark halo. The board's box is a square larger than the play circle, so that read as a frame
   around the play area rather than as the board being live, and the same rule drew a rectangle around every movable piece - a
   23px disc with a box round it, on the element a keyboard player reaches next.

   THE CHANGE: the board stands the catch-all down and lights up the disc it already draws, whose edge is at the play area's own
   radius; a movable piece stands the catch-all down too and keeps the glow and the 5px stroke it already had.

   WHY THE GUARD BELOW EXISTS: the stand-down is unconditional and the substitute depends on a class name set in ludoRender. A
   rename on either side would leave the board with no visible focus and nothing failing anywhere, which is the one outcome worse
   than an ugly ring. So the two strings are asserted to be the same string.

   WHAT THIS TEST CANNOT SEE: it reads the source. Whether the ring is legible is a picture question, taken with a real key. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('the class the render puts on the disc is the class the focus rule targets', () => {
  const at = app.indexOf("el('circle', { cx: 150, cy: 150, r: 128,");
  assert.ok(at > 0, 'the play disc is still drawn where this test reads it');
  const line = app.slice(at, app.indexOf('\n', at));
  const cls = (line.match(/class: '([\w-]+)'/) || [])[1];
  assert.ok(cls, 'the disc carries a class the stylesheet can target');
  const rule = css.match(/#ludo-board:focus-visible \.([\w-]+) \{/);
  assert.ok(rule, 'and a focus rule targets a class on the board');
  assert.equal(rule[1], cls, 'the two strings are the same string, so a rename on one side cannot silence the ring');
  assert.match(css, new RegExp('#ludo-board:focus-visible \\.' + cls + ' \\{[^}]*stroke: rgba\\(255, ?138, ?42'), 'and that rule is what brightens the disc');
});

test('the board stands the global rectangle down', () => {
  const at = css.indexOf('html body #ludo-board:focus-visible {');
  assert.ok(at > 0, 'the board has its own focus rule');
  const block = css.slice(at, css.indexOf('}', at));
  assert.match(block, /outline: none !important;/, 'no rectangle');
  assert.match(block, /box-shadow: none !important;/, 'and no halo');
});

test('a movable piece stands the global rectangle down too, keeping the glow it already has', () => {
  const at = css.indexOf('html body #ludo-board circle[tabindex]:focus-visible {');
  assert.ok(at > 0, 'movable pieces have their own focus rule');
  const block = css.slice(at, css.indexOf('}', at));
  assert.match(block, /outline: none !important;/, 'no box around a 23px disc');
  assert.match(block, /box-shadow: none !important;/, 'and no halo');
  assert.match(block, /stroke: #ffffff !important;/, 'the focused piece gets its own ring, because the glow marks every movable piece');
  assert.match(block, /stroke-width: 4\.5 !important;/, 'and thicker than the 3-unit one a movable piece carries');
  assert.match(app, /stroke: movable \? '#ffd23f' : '#fff'/, 'the piece still carries its own stroke while it can move');
  assert.match(css, /\.ludo-movable[^{]*\{[^}]*filter: ?drop-shadow/, 'and the glow that marks it is in the stylesheet');
});
