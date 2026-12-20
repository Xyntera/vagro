/* #1424j A keyboard player loses the piece they are standing on, about once a second.

   The board is rebuilt on every render (svg.innerHTML = ''), and gameFocusSwap runs at the top of the render - before the
   rebuild - so it sees the piece still active and inside the panel and does nothing. The rebuild then destroys that node,
   focus drops to the body, and only the NEXT render's swap puts it on the panel container. So a keyboard player gets the
   panel back a second later and Tabs into the board again for every single move.

   THE CHANGE: remember which piece had focus before the wipe, by its own aria-label (which names the piece, not its position),
   and put focus back on the node that replaced it once the board is drawn. If that piece is no longer on the board - it went
   home, or the game ended - the panel takes focus instead of the body, so Tab continues inside it.

   WHAT THIS TEST CANNOT SEE: it reads the source. That focus actually survives a move is a rig with a real keyboard: Tab to a
   piece, press Enter, then read document.activeElement right after the render and again after the next poll. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const render = app.slice(app.indexOf('function ludoRender()'), app.indexOf("$('ludo-dice').textContent"));

test('the focused piece is recorded before the board is wiped', () => {
  const wipe = render.indexOf("svg.innerHTML = ''");
  const record = render.indexOf('const focusLabel');
  assert.ok(record > 0 && wipe > record, 'the label is taken before the wipe, not after');
  assert.match(render.slice(record, wipe), /svg\.contains\(a\)/, 'and only for something inside the board');
});

test('the same piece gets focus back once the board is drawn', () => {
  const restore = render.indexOf('if (focusLabel)');
  assert.ok(restore > render.indexOf('svg.innerHTML = \'\''), 'the restore happens after the rebuild');
  const block = render.slice(restore, render.indexOf('const T = (x, y, t, fill)'));
  assert.match(block, /querySelectorAll\('circle\[aria-label\]'\)/, 'it finds the node that replaced the old one');
  assert.ok(block.includes(".replace(/,.*$/, '') === focusLabel"), 'by the stable part of the label: the piece, not its progress, because a piece that moved carries the same "Your red piece 3" and a different tail');
  assert.ok(block.includes("again && again.getAttribute('tabindex') !== null"), 'only a movable piece can take focus: the piece you just moved usually cannot, and focus() on a node without a tabindex does nothing at all');
  assert.match(block, /const target = .*: \$\('panel-ludo'\);/, 'so the panel is the fallback, never the body');
});
