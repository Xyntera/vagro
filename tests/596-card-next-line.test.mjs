/* #596 a card that is up has to stay true.

   1299 stopped a pickup dismissing the stamp card, which lets the card live its full eight seconds. That is long enough for the
   player to finish the step the card names: measured on the live build, collecting the last item with the card open left "Next:
   collect the glowing items here" on screen for the rest of the card's life, telling the player to do a thing they had just done.

   The line has one writer, `syncCardNext`, called when the card opens and from the frame loop when the mission step moves under a
   card that is still up. Fails on the pre-change file: the line was written inline in showArrival and never redrawn. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '');

assert.ok(/function syncCardNext\(\) \{/.test(code), 'one writer for the line');
assert.ok(code.includes('syncCardNext();'), 'and it is called');
const show = code.slice(code.indexOf('function showArrival('), code.indexOf('function showArrival(') + 6000);
assert.ok(!/nx\.textContent = line;/.test(show), 'showArrival no longer writes the line itself');

assert.ok(code.includes('if (el && !el.hidden) { const st = missionStep(); if (state._cardStep !== st) { state._cardStep = st;'),
  'the frame loop compares the live step to the step the card was drawn with');
assert.ok(code.includes('state._cardStep = missionStep();'), 'the card records the step it opened with');
const at = code.indexOf('state._cardStep !== st');
const guard = code.slice(Math.max(0, at - 200), at);
assert.ok(/el && !el\.hidden/.test(guard), 'and it only runs while a card is up');

console.log('the card redraws its next line when the step moves: ok');
