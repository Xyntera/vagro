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

/* The branch is a fixed window: from the movable guard to the next drawing step, the const T = (x, y, t, fill) needle. If that
   line ever moves above the pieces loop the slice comes back empty and the first test goes red - it fails loudly, in the safe
   direction, which is why a fixed window can stay here. */
const branch = app.slice(app.indexOf("if (movable) { c.setAttribute('role', 'button')"), app.indexOf("const T = (x, y, t, fill)"));

test('the piece render branch is bounded and still exists', () => {
  assert.ok(branch.length > 0, 'the movable branch is bounded by the next drawing step');
  assert.match(branch, /ludoHitPoints\.push\(\{ idx, x, y \}\)/, 'and still records the centre the board resolves against');
});

test('the only listener a movable piece carries is the keyboard one', () => {
  /* the property is "no pointer path on the piece", so the test names the class rather than a list of event names: a future
     c.onclick = go, pointerenter or touchend would pass a four-name list and still shadow the board. Every addEventListener in
     the branch is collected and the set must be exactly ['keydown']. */
  /* the quote is a member too: a double-quoted or template-literal listener beside the single-quoted keydown used to give
     ['keydown'] and pass. Any quote character now counts. */
  const kinds = [...branch.matchAll(/addEventListener\(\s*['"`]([a-z]+)['"`]/g)].map(m => m[1]);
  assert.deepEqual([...new Set(kinds)], ['keydown'], 'a pointer listener on the piece fires first and drops the board call at ludoBusy');
  assert.ok(!/\bc\.on[a-z]+\s*=/.test(branch), 'and the on<event> property form is not a way round it either');
});

test('the board keeps its single tap handler and the keyboard path stays on the piece', () => {
  assert.match(app, /svg\.addEventListener\('click', ev => \{/, 'the board resolves the tap');
  assert.match(app, /const d = Math\.hypot\(p\.x - vx, p\.y - vy\); if \(d <= bestD\)/, 'to the nearest movable centre');
  assert.match(branch, /addEventListener\('keydown'/, 'a keyboard user still acts on the piece they focused');
  assert.match(branch, /setAttribute\('role', 'button'\)/, 'and it is still announced as a button');
  assert.match(branch, /setAttribute\('tabindex', '0'\)/, 'and still focusable');
});
