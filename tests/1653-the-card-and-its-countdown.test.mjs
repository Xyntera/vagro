/* TWO LATCHES IN THE WALK CARD, FOUND READING #1166-#1172 BACK.
   1. The one-second countdown tick cleared on `state._mvSeen`, which means "has moved ever" - so it died at the player's first
      step, and the card #1640 brings back after six seconds of stillness could never count down. It is drawn once and frozen.
      The states where the number cannot change are "the card is gone" and "the player is moving now"; those are what stop it.
   2. `_stopShown` was set before the card was actually shown, so a first six-second check that landed with the target inside
      three metres (or with no element) latched the block for as long as the player kept standing.

   The comment above the tick said "it keeps counting while the card is up", which was false from the moment the player took
   their first step. A comment that describes behaviour the code no longer has is the thing this pins against. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const lines = app.split('\n');

test('the countdown stops for the two states where the number cannot change', () => {
  const tick = lines.findIndex((l) => l.includes('if (!el2 || el2.hidden'));
  assert.ok(tick > -1, 'the tick is still there');
  assert.match(lines[tick], /!player \|\| player\.moving/, 'and it stops on moving now, with the null guard #1186 added for the same variable: ' + lines[tick].trim());
  assert.ok(!/_mvSeen/.test(lines[tick]), 'not on "has moved ever", which is what killed it at the first step');
});

test('the card marks itself shown only when it is shown', () => {
  const guard = lines.findIndex((l) => l.includes('if (el && el.hidden && d != null && d > 3) {'));
  const flag = lines.findIndex((l) => l.includes('state._stopShown = true;'));
  assert.ok(guard > -1 && flag > -1, 'both lines exist');
  assert.ok(flag > guard, 'the flag is set inside the branch that shows it, not before the test');
  assert.ok(flag - guard <= 2, 'and immediately, so a later edit cannot drift it back above the guard');
});
