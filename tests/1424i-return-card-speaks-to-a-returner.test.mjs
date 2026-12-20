/* #1424i a card that opens on a walk-back should know it is a walk-back.

   The card is one surface used two ways: showArrival opens it because the player has just arrived and stamped, and
   reopenStampCard opens it because the player walked back (or asked for it from the passport). syncCardNext then filled #la-next
   with "Next: collect the glowing items here" from missionStep, whatever opened the card - so a returning player, whose passport
   line above already says the line is theirs, was told to do the first-visit thing again.

   THE CHANGE: reopenStampCard marks the card as a return, showArrival clears the mark, hideArrival clears it when the card
   closes, and syncCardNext does not write the arrival's next step while the mark is set. The trail line is unaffected - it is
   about a trail the player is on, not about arriving.

   WHAT THIS TEST CANNOT SEE: it reads the source. The reading that settles it is a walk-back on a built page: stamp, leave a
   line, step away, walk back, and check the card says the passport line and not the collect instruction. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the arrival next-step line is gated on the card not being a return', () => {
  const at = app.indexOf('function syncCardNext()');
  assert.ok(at > 0, 'syncCardNext is where this test reads it');
  const block = app.slice(at, app.indexOf('\n}', at));
  assert.match(block, /if \(!state\._cardReturn\) \{/, 'the whole next-step block sits behind the return flag');
  assert.match(block, /if \(!\(state\._trailLine && state\._trailCity === state\.city\)\)/, 'and the trail line still wins inside it, in the shape 572 reads');
  assert.match(block, /Next: collect the glowing items here/, 'and the collect line is still there for a real arrival');
});

test('the flag is set where the card is reopened and cleared where it is opened by an arrival or closed', () => {
  const reopen = app.slice(app.indexOf('function reopenStampCard()'), app.indexOf('function reopenStampCard()') + 1400);
  assert.match(reopen, /state\._cardReturn = true;/, 'reopening marks the card as a return');
  assert.match(reopen, /const nx = \$\('la-next'\); if \(nx\) \{ nx\.textContent = ''; nx\.hidden = true; \}/, 'and clears the line an earlier arrival wrote - the flag stops new writes, it does not erase an old one');
  const arrival = app.slice(app.indexOf('function showArrival(nm)'), app.indexOf('function showArrival(nm)') + 200);
  assert.match(arrival, /state\._cardReturn = false;/, 'an arrival clears the mark');
  const hideAt = app.indexOf('function hideArrival()');
  const hide = app.slice(hideAt, app.indexOf('\n}', hideAt));
  assert.match(hide, /state\._cardReturn = false;/, 'and closing the card clears it, so the next open decides for itself');
  assert.match(hide, /const nx = \$\('la-next'\); if \(nx\) \{ nx\.textContent = ''; nx\.hidden = true; \}/, 'and the next-step line leaves with the card, so the blank on the reopen path is not load-bearing');
});
