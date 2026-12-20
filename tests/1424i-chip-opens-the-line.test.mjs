/* #1424i The card comes back when a player walks back to a landmark they left a line at.

   The first version of this gave the landmark chip a data-reopen state so a tap on it reopened the card. Main's read found it
   dead by construction: when the player is stamped the chip's writer hides the meet-link button, and #landmark-hint-text is
   display:none whenever the goal surfaces are up (style.css:1586 keys on #first-goal:not([hidden]), 1587 on
   #daily-line:not([hidden]), #327). The chip's border box is 0 wide by 44 tall, so it contains no point, elementFromPoint at
   its centre returns the canvas, and hidden:false with pointer-events:auto proved nothing at all.

   THE CHANGE: the state is deleted rather than repaired - no data-reopen, no CSS rule, no extra clause in the click handler.
   The door already exists; what stopped it firing on a walk-back is that _lmArrived is set on entry and never cleared. So a
   re-entry to a landmark the player has stamped, where they have a line of their own, reopens the stamp card - the card, not
   the whole arrival - once per crossing, and only when no other panel is up.

   WHAT THIS TEST CANNOT SEE: it reads the source. That the card appears on a real walk back is a rig that stamps, writes a
   line, steps off and walks in again, and the probe that settles whether something can be tapped at all is
   getBoundingClientRect().width > 0 plus elementFromPoint at its centre returning the element meant - not an attribute read. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

const blockOf = () => { const at = app.indexOf('const lmGap = gapToBase('); return app.slice(at, app.indexOf('if (state._fgDist !== dist', at)); };

test('the dead chip state is gone, not repaired', () => {
  assert.ok(!app.includes('data-reopen'), 'no attribute write survives in the client');
  assert.ok(!css.includes('data-reopen'), 'and no rule styles it');
  assert.ok(!/dataset\.reopen/.test(app), 'and nothing reads it');
});

test('a re-entry with a line of their own opens the card, once per crossing', () => {
  const at = app.indexOf('const lmGap = gapToBase(');
  const block = blockOf();
  assert.ok(at > 0 && block.length > 0, 'the re-entry check sits where the landmark gap is known');
  assert.match(block, /if \(lmGap > 2\.5\) state\._lmBack = false;/, 'stepping well off the footprint arms it again');
  assert.match(block, /lmGap <= 1\.5 && stampedHere && !state\._lmBack && state\._lineHere === true && state\._lineCity === state\.city/, 'only on the footprint, only stamped, only with a line known for this city, only once');
  assert.match(block, /reopenStampCard\(\)/, 'and it opens the card, not the whole arrival');
  assert.ok(!/showArrival\(/.test(block), 'the arrival - which stamps, awards and announces - is not re-run');
});

test('the arrival itself counts as a crossing, so one walk in cannot open the card twice', () => {
  assert.match(app, /state\._lmArrived = true; state\._lmBack = true; showArrival\(nm\)/, 'the arrival frame marks the crossing');
});

test('the line fact is asked once per city and recorded on send', () => {
  const block = blockOf();
  assert.match(block, /state\._lineCity !== state\.city\) \{ state\._lineCity = state\.city; state\._lineHere = null; myLineHere\(state\.city\);/, 'asked once per city, the old city\'s answer cleared before the read');
  assert.match(app, /state\._lineHere = true; state\._lineCity = state\.city;/, 'and set the moment a line is written');
});

test('the chip keeps its one way in', () => {
  assert.match(app, /lh\.addEventListener\('click', \(\) => \{ if \(lh\.classList\.contains\('is-share'\)\) reopenStampCard\(\); \}\)/, 'share mode is the only chip click path again');
});
