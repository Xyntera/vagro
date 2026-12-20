/* #1424b The tap target I added could move the wrong piece, and the check I ran could not see it.

   Main's second read: the board's ring is 52 squares at radius 118, so adjacent piece centres are 14.3 units apart, and the
   hit circle from #1424 had r = 20. Any two of a player's pieces within two squares of each other therefore overlapped, and
   because the circles were drawn in piece-index order the later one covered the earlier piece's centre; pieces sharing a
   square have identical coordinates, so the highest index always won. The move lands because both are legal, so the server
   accepts it and the player is never told why their piece went somewhere else.

   My verification was `document.elementFromPoint` at a centre returning *a* circle.ludo-hit - true even when it is the wrong
   one. The property is "the hit area at A's centre belongs to A", and this change makes the question unaskable in that form:
   there are no per-piece hit circles any more.

   THE FIX: one tap handler on the board. It converts the tap to viewBox units and takes the NEAREST movable centre within 22
   units - the 44 px radius at the widest the board gets. A lone piece still gets its 44 px, and a tie breaks on distance
   rather than paint order. A tap that is not within 22 units of any movable piece now does nothing, instead of moving
   whichever piece happened to be painted last.

   WHAT THIS TEST CANNOT SEE: it reads the source. It cannot prove the nearest-centre resolution picks the piece a finger
   meant when two are 14 units apart - both are within 22 of each other's centres, and the resolution is by distance from the
   tap, which is the best available rule but not a proof. The rig check for this one has to tap between two adjacent pieces
   and confirm which piece moved, and that is a run, not an assertion. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

test('no per-piece hit circle survives', () => {
  assert.ok(!app.includes('ludo-hit'), 'the overlapping hit circles are gone');
  assert.ok(!app.includes("hit.style.pointerEvents"), 'and so is the element that carried them');
});

test('movable pieces record their centres for one board-level resolution', () => {
  assert.match(app, /let ludoHitPoints=\[\];/, 'the list exists');
  assert.match(app, /ludoHitPoints = \[\];/, 'and is cleared on every render, so a stale centre cannot be tapped');
  assert.match(app, /ludoHitPoints\.push\(\{ idx, x, y \}\)/, 'and every movable piece adds its own centre');
});

test('the board resolves a tap to the nearest movable centre', () => {
  const at = app.indexOf("svg.addEventListener('click'");
  assert.ok(at > 0, 'one handler on the board');
  const body = app.slice(at, app.indexOf('}); } }', at));
  assert.match(body, /\/ r\.width \* 300/, 'the tap is converted to viewBox units');
  assert.match(body, /Math\.hypot\(p\.x - vx, p\.y - vy\)/, 'and measured against each movable centre');
  assert.match(body, /let best = null, bestD = 22;/, 'with a 22-unit radius - about 44 px at the widest the board gets');
  assert.match(body, /if \(best\) ludoCall\('\/move', \{ piece: best\.idx \}\)/, 'and moves only the nearest, or nothing at all');
});

test('the visible piece is still the keyboard button', () => {
  assert.match(app, /setAttribute\('role', 'button'\)/, 'the piece is still a button');
  assert.match(app, /setAttribute\('tabindex', '0'\)/, 'and still focusable');
  assert.match(app, /c\.addEventListener\('keydown', e => \{ if \(e\.key === 'Enter'/, 'with the same Enter and Space path');
});
