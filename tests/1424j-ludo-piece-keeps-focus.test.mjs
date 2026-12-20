/* #1424j A keyboard player loses the piece they are standing on, about once a second.

   The board is rebuilt on every render (svg.innerHTML = ''), and gameFocusSwap runs at the top of the render - before the
   rebuild - so it sees the piece still active and inside the panel and does nothing. The rebuild destroys that node, focus
   drops to the body, and only the NEXT render's swap puts it on the panel container. A keyboard player gets the panel back a
   second later and Tabs into the board again for every move.

   THE CHANGE, after three attempts and a read that caught the third: remember which piece had focus before the wipe, by the
   stable part of its aria-label (the piece, not its progress, because a piece that has just moved carries the same
   "Your red piece 3" and a different tail), then after the rebuild call focus on the node that replaced it and CHECK WHERE
   FOCUS LANDED. The piece you just moved is usually not movable any more, so it cannot take focus at all - focus() on such a
   node does nothing, silently - and the board takes it instead of the panel.

   The board rather than the panel, for three reasons the read gave: the board is inside the dialog, so the Tab trap wraps from
   it; the next Tab reaches the first movable piece rather than the Close button, which #245 already ruled out as a landing
   spot; and nothing shifts under a screen reader that is reading the log.

   THE TRAP FIX: dialog.contains(active) is true when the active element IS the dialog, so focus resting on the panel fired
   neither branch and native Shift+Tab walked focus out of the document. The container counts as outside for wrapping now.

   WHAT THIS TEST CANNOT SEE: it reads the source. That focus lands on the board after a real Enter, and that Shift+Tab wraps
   instead of escaping, are rig readings with a real keyboard. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const render = app.slice(app.indexOf('function ludoRender()'), app.indexOf("$('ludo-dice').textContent"));

test('the focused piece is recorded before the board is wiped, by the stable part of its label', () => {
  const wipe = render.indexOf("svg.innerHTML = ''");
  const record = render.indexOf('const focusLabel');
  assert.ok(record > 0 && wipe > record, 'the label is taken before the wipe, not after');
  const block = render.slice(record, wipe);
  assert.ok(block.includes('svg.contains(a)'), 'and only for something inside the board');
  assert.ok(block.includes(".replace(/,.*$/, '')"), 'keyed on the piece, not its progress');
});

test('focus is put back on the board when it does not land on the piece', () => {
  const restore = render.indexOf('if (focusLabel)');
  assert.ok(restore > render.indexOf("svg.innerHTML = ''"), 'the restore happens after the rebuild');
  const block = render.slice(restore, render.indexOf('const T = (x, y, t, fill)'));
  assert.ok(block.includes("c.getAttribute('aria-label')"), 'it finds the node that replaced the old one');
  assert.ok(block.includes("again.focus({ preventScroll: true })"), 'tries the piece first');
  assert.ok(block.includes("document.activeElement !== again"), 'and checks where focus actually landed, rather than whether an attribute exists');
  assert.ok(block.includes("$('ludo-board').focus({ preventScroll: true })"), 'the board is the fallback, never the panel and never the body');
});

test('the board can take focus and the trap wraps from it', () => {
  assert.match(html, /<svg id="ludo-board"[^>]*tabindex="-1"/, 'the board is a focusable landing spot');
  assert.match(app, /const inside=active&&active!==dialog&&dialog\.contains\(active\);/, 'the dialog is not inside itself for wrapping');
  assert.match(app, /if\(e\.shiftKey&&\(active===first\|\|!inside\)\)/, 'Shift+Tab wraps from it');
  assert.match(app, /else if\(!e\.shiftKey&&\(active===last\|\|!inside\)\)/, 'and so does Tab');
});
