/* #1424c The board-level tap resolution was shadowed by the handler it replaced.

   Main's second read found the line: the visible circle still carried c.addEventListener('click', go). That fires on the
   target, before the board's handler on the ancestor, and ludoCall sets ludoBusy at its first await-free step - so the board
   handler still ran, still found the nearest centre, and its ludoCall returned at `if (ludoBusy) return;`. Nearest-centre
   therefore only ever governed taps OUTSIDE every disc: the near-miss case it was written for. Inside a disc, the piece whose
   circle was hit moved, whatever the distance, which is the paint-order rule #1424b set out to remove.

   The numbers: adjacent ring centres are 14.26 units apart, 16.2 px on a 340 px board. A movable disc is r = 10 units, so the
   outer part of a disc on the side facing its neighbour is nearer that neighbour while still inside the disc - and the wrong
   piece moved there. Two squares apart was clean, which is why the tap that shipped looked right.

   THE FIX: delete the click listener. The board is the only pointer path; keydown, role, tabindex and aria stay on the circle,
   because a keyboard user is focusing that piece and does not need a distance rule.

   WHAT THIS TEST CANNOT SEE: it reads the source, and the property it pins is the absence of a handler, which is the shape of
   the bug rather than a proof of the fix. That the nearest centre is the piece a finger meant is still a run: a rig tap 3 px
   and 6 px from one piece's centre toward its neighbour, reporting which piece actually left its square. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

const branch = app.slice(app.indexOf("if (movable) { c.setAttribute('role', 'button')"), app.indexOf("const T = (x, y, t, fill)"));

test('the piece render branch is bounded and still exists', () => {
  assert.ok(branch.length > 0, 'the movable branch is bounded by the next drawing step');
  assert.match(branch, /ludoHitPoints\.push\(\{ idx, x, y \}\)/, 'and still records the centre the board resolves against');
});

test('a movable piece attaches no pointer handler of its own', () => {
  assert.ok(!/addEventListener\('(click|pointerdown|pointerup|touchstart)'/.test(branch),
    'the board handler is the only pointer path: a per-piece one fires first and drops the board call at ludoBusy');
});

test('the board keeps its single tap handler and the keyboard path stays on the piece', () => {
  assert.match(app, /svg\.addEventListener\('click', ev => \{/, 'the board resolves the tap');
  assert.match(app, /const d = Math\.hypot\(p\.x - vx, p\.y - vy\); if \(d <= bestD\)/, 'to the nearest movable centre');
  assert.match(branch, /addEventListener\('keydown'/, 'a keyboard user still acts on the piece they focused');
  assert.match(branch, /setAttribute\('role', 'button'\)/, 'and it is still announced as a button');
  assert.match(branch, /setAttribute\('tabindex', '0'\)/, 'and still focusable');
});
