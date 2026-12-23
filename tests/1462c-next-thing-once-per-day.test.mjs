/* #1462c The card came back on every reload.

   #1462's rule is that the card is offered once and does not return: "a card that reappears is a nag and a nag is the last thing a
   player remembers". The flag that enforced it was `state._nextThingShown`, which lives in memory, so it meant once per PAGE LOAD -
   every reload after the day's goals closed showed the card again, to a player who had already dismissed it.

   The mark is now sessionStorage, keyed by the day the goals belong to (goalDay(), the same key goalState() uses), and it is written
   the moment the card is on screen rather than when it is dismissed: a reload between showing and dismissing must not count as a
   second offer.

   WHAT THIS TEST CANNOT SEE: it reads the client source, not a browser. It cannot prove sessionStorage accepts the write (private
   modes can refuse it - the code keeps the in-memory flag as the fallback for exactly that), it cannot prove the card's own trigger
   fires once a day, and it does not drive a reload. The reload check is a real session: finish the goals, dismiss, reload. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

function showNextThing() {
  const start = app.indexOf('function showNextThing()');
  assert.ok(start > 0, 'showNextThing is in the client source');
  return app.slice(start, start + 2600);
}

test('the card is suppressed by a session mark keyed by the day, not by an in-memory flag alone', () => {
  const fn = showNextThing();
  assert.match(fn, /nextThingAlreadyShown\(\)/, 'the card asks whether it has already been offered today');
  assert.match(fn, /state\._nextThingShown \|\| nextThingAlreadyShown\(\)/, 'the in-memory flag stays as the fallback, not as the rule');
});

test('the mark is keyed by the day the goals belong to', () => {
  const key = app.match(/function nextThingKey\(\)\s*\{[^}]*\}/);
  assert.ok(key, 'there is a key function');
  assert.match(key[0], /goalDay\(\)/, 'the key follows the day, so tomorrow offers the card again');
  assert.match(key[0], /sessionStorage|vagro\.nextthing\./, 'the key names its storage slot');
});

test('the mark is written when the card is shown, not when it is dismissed', () => {
  const fn = showNextThing();
  const shown = fn.indexOf('el.hidden = false');
  const marked = fn.indexOf('markNextThingShown()');
  const closed = fn.indexOf('const close =');
  assert.ok(shown > 0 && marked > shown, 'the mark is written after the card is on screen');
  assert.ok(closed > marked, 'and before the dismissal handler, which is not what writes it');
  assert.equal(fn.slice(closed).includes('markNextThingShown'), false, 'dismissal does not write the mark');
});

test('a storage refusal cannot stop the card from showing', () => {
  const mark = app.match(/function markNextThingShown\(\)\s*\{[^}]*\}[^}]*\}/);
  assert.ok(mark, 'there is a mark function');
  assert.match(mark[0], /catch/, 'the write is guarded: private modes refuse storage and the card still shows');
});
