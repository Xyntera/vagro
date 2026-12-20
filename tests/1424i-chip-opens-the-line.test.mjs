/* #1424i A player who reloads and walks back to the spire gets nothing from the chip.

   The card shows the line correctly on a real arrival - the stamp card calls postcardsShow as it opens - and after a reload it
   is reachable through Passport, current city, "Share this card". But "the line I left here" is exactly the thing someone
   would expect to find by going back to where they left it, and the chip is the player asking.

   THE CHANGE: when the player is standing on a landmark they have already stamped AND has a line of their own there, the chip
   opens the card. The fact is asked for once per city, the first time they are close enough - not every frame, and not on
   every arrival, because a card in the face every time they walk past is the opposite of what the chip is for. A failed read
   records the city with no line rather than retrying, so a dead request cannot become a request per frame.

   WHAT THIS TEST CANNOT SEE: it reads the source. It cannot prove the card opens on a tap - that is a rig walk back to the
   spire with a line already left - and it cannot see whether the chip is styled as tappable, which is CSS and a frame. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('the fact is asked for once per city, and only while standing on the landmark', () => {
  /* bounded by the next anchor in the frame loop, not by a guessed length */
  const at = app.indexOf('const lmGap = gapToBase(');
  const block = app.slice(at, app.indexOf('if (state._fgDist !== dist', at));
  assert.ok(at > 0 && block.includes('myLineHere(state.city)'), 'the read happens where the landmark gap is known');
  assert.match(block, /lmGap <= 1\.5 && stampedHere && state\.account && state\._lineCity !== state\.city/, 'only on the footprint, only when stamped, and only once per city');
  assert.match(block, /state\._lineCity = state\.city; myLineHere\(state\.city\);/, 'the city is marked before the read, so a failure cannot retry every frame');
});

test('the chip opens the card in that state as well as in share mode', () => {
  assert.match(app, /if \(lh\.classList\.contains\('is-share'\) \|\| lh\.dataset\.reopen === '1'\) reopenStampCard\(\)/, 'both ways in reach the same card');
  assert.match(app, /lh\.dataset\.reopen = reopen \? '1' : ''/, 'and the flag is cleared the moment the player steps off');
});

test('posting a line teaches the chip at once, without waiting for a later read', () => {
  /* the fact is cached per city, and a player who comes near the landmark before they have written anything caches a no.
     The send handler is the one place that knows the write succeeded, so it sets the fact there. */
  const at = app.indexOf("pushToast('Postcard left here')");
  const block = app.slice(at, app.indexOf('} catch (e)', at));
  assert.match(block, /state\._lineHere = true; state\._lineCity = state\.city;/, 'the send handler records the line it just left');
});

test('a failed read is a no, not a retry', () => {
  const fn = app.slice(app.indexOf('async function myLineHere(city)'), app.indexOf('function reopenStampCard()'));
  assert.match(fn, /catch \{ state\._lineHere = false; \}/, 'a dead request records no line');
  assert.ok(!/setTimeout|setInterval/.test(fn), 'and does not schedule itself again');
});

test('the chip is tappable in that state', () => {
  assert.match(css, /\.lk-landmark\[data-reopen="1"\] \{ pointer-events: auto; cursor: pointer;/, 'it has to receive the tap');
});
