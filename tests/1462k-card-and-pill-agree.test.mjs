/* #1462k Two prompts, one screen, different sentences.

   The in-world frame showed the card reading "Next: Visit 2 cities · 4 left today" with the mission pill at the top reading
   "Stamp · 2m". Both are instructions, they disagreed, and the card's whole premise is "here is the one next thing". The standing
   design rule for this UI is one mission-style line.

   The card now adopts the pill's goal when it still has work left (`opts.prefer`), and the pill stands down while the card is up,
   so there is never more than one instruction on screen.

   WHAT THIS CANNOT SEE: it drives the pure line chooser and reads the client source. It cannot prove the pill's step and the card's
   goal agree on a real screen - that is a frame - and it cannot prove the pill hides on every path, only that syncFirstGoal
   returns early while the card is up. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GOALS, nextThing } from '../public/next-thing.js';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const offered = () => true;
const fresh = { collect: 0, stamp: 0, chat: 0, city: 0, route: 0 };

test('the card takes the pill\'s goal when it still has work left', () => {
  const card = nextThing(GOALS, fresh, { offered, prefer: 'city' });
  assert.equal(card.key, 'city', 'the pill says the city goal, so the card does too: ' + card.line);
});

test('without a preference the closest-to-done goal still decides', () => {
  const card = nextThing(GOALS, fresh, { offered });
  assert.equal(card.key, 'collect', 'unchanged when the pill has nothing to say');
});

test('a preference with no work left does not force a finished goal', () => {
  const card = nextThing(GOALS, { ...fresh, city: 2 }, { offered, prefer: 'city' });
  assert.notEqual(card.key, 'city', 'a completed goal cannot be the next thing');
});

test('the app passes the pill\'s step as the preference', () => {
  const fn = bodyOf(app, 'function nextThingNow()');
  assert.match(fn, /missionStep\(\)/, 'it asks the same queue the pill draws from');
  assert.match(fn, /prefer/, 'and passes it to the chooser');
  assert.match(fn, /traveler: 'city'/, 'the traveller step is the city goal');
});

test('the pill stands down while the card is up', () => {
  const sync = bodyOf(app, 'function syncFirstGoal(dist)');
  assert.match(sync, /if \(state\._nextThingUp\) \{ el\.hidden = true; return; \}/, 'one instruction at a time');
  const show = bodyOf(app, 'function showNextThing(variant)');
  assert.match(show, /state\._nextThingUp = true/, 'the card claims the instruction when it shows');
  assert.match(show, /state\._nextThingUp = false/, 'and gives it back when it closes');
});
