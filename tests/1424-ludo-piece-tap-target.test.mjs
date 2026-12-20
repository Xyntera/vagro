/* #1424 The most important control in the game was hard to tap, twice over.

   Found by a rig that could not click a Ludo piece. Two causes, both read out of the code and both real for a finger:

   1. The board's labels swallow taps. An SVG <text> is painted, so it receives pointer events by default, and the names,
      "Home" and the score are drawn AFTER the pieces - so any piece whose centre sits under one of those words had its tap
      taken by the word on top. That is exactly what puppeteer reported: "Node is covered by <text> at the click point".
   2. The piece itself is small. A movable piece is a circle of r=10 in a 300-unit viewBox, drawn at up to 340 px wide, so on
      a phone it is about 22 px across - half the 44 px target this UI holds itself to everywhere else. Even with nothing on
      top, the natural tap on a glowing piece is a near miss.

   The fix: the board's text is pointer-events: none, and each movable piece gets a transparent 40-unit hit circle drawn on
   top, carrying the same handler. The visible circle keeps its role, tabindex and aria-label, so the keyboard path and the
   screen reader are unchanged; the hit circle is aria-hidden because the visible one is already the button.

   WHAT THIS TEST CANNOT SEE: it reads the source. It cannot prove a tap lands - that is a real pointer click in the rig - and
   it cannot measure the rendered size of the hit area on a given phone, which depends on the board's width. It also cannot
   see whether 40 units is enough for every piece position; it is a floor chosen against the 44 px rule at the widest the
   board gets, and the rig check is what confirms it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../public/style.css', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

test('the board labels cannot swallow a tap', () => {
  assert.match(css, /#ludo-board text \{ pointer-events: none; \}/, 'the labels are not controls');
});

test('a movable piece carries a hit area bigger than the piece', () => {
  const at = app.indexOf("const hit = el('circle'");
  assert.ok(at > 0, 'the hit circle is drawn');
  const line = app.slice(at, app.indexOf('\n', at));
  const r = Number((line.match(/r: (\d+)/) || [])[1]);
  assert.ok(r >= 19, 'the hit radius is at least 19 viewBox units, about 44 px at the widest the board gets (was ' + r + ')');
  assert.match(line, /fill: 'transparent'/, 'and it is invisible');
  const MARK = "hit.addEventListener('click', go); }";
  const block = app.slice(at, app.indexOf(MARK, at) + MARK.length);
  assert.match(block, /hit\.style\.pointerEvents = 'all'/, 'and it takes the pointer even where it is transparent');
  assert.match(block, /hit\.addEventListener\('click', go\)/, 'and it runs the same move');
});

test('the visible piece is still the button for a screen reader and a keyboard', () => {
  /* the label line, the movable branch and the hit circle, each read from its own marker */
  const label = app.slice(app.indexOf("c.setAttribute('aria-label', (pl === g.you"), app.indexOf("if (movable) { c.setAttribute('role', 'button')"));
  assert.ok(label.length > 0, 'the piece label is written before the movable branch');
  assert.match(label, /can move/, 'and says whether the piece can move');
  const branch = app.slice(app.indexOf("if (movable) { c.setAttribute('role', 'button')"), app.indexOf("const T = (x, y, t, fill)"));
  assert.ok(branch.length > 0, 'the movable branch is bounded by the next drawing step');
  assert.match(branch, /setAttribute\('role', 'button'\)/, 'the visible circle is the button');
  assert.match(branch, /setAttribute\('tabindex', '0'\)/, 'and is focusable');
  assert.match(branch, /'aria-hidden': 'true'/, 'while the hit circle is hidden from a screen reader');
});
