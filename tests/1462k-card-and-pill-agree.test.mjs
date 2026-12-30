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
const fresh = { collect: 0, stamp: 0, chat: 0, route: 0 }; /* #1526 the city goal left the set */

test('the card takes the pill\'s goal when it still has work left', () => {
  const card = nextThing(GOALS, fresh, { offered, prefer: 'route' });
  assert.equal(card.key, 'route', 'the pill says the route goal, so the card does too: ' + card.line);
});

test('without a preference the closest-to-done goal still decides', () => {
  const card = nextThing(GOALS, fresh, { offered });
  assert.equal(card.key, 'collect', 'unchanged when the pill has nothing to say');
});

test('a preference with no work left does not force a finished goal', () => {
  const card = nextThing(GOALS, { ...fresh, route: 400 }, { offered, prefer: 'route' });
  assert.notEqual(card.key, 'route', 'a completed goal cannot be the next thing');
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
  const hide = bodyOf(app, 'function hideNextThing()');
  assert.match(hide, /state\._nextThingUp = false/, 'and gives it back when it closes, through the one hide path');
});

test('the flag is set where it becomes true, and cleared if the card never makes it', () => {
  /* #1462m the flag suppresses the pill; set before the card rendered and before close was wired, a swallowed throw in that
     window would leave the pill hidden for the session with nothing on screen to explain it. */
  const show = bodyOf(app, 'function showNextThing(variant)');
  assert.ok(show.indexOf('state._nextThingUp = true') > show.indexOf('el.hidden = false'),
    'the flag is set once the card is actually visible');
  assert.ok(show.indexOf('el.hidden = false') > show.indexOf('const close ='),
    'and the card becomes visible last, after the dismissal handler is wired');
  assert.match(show, /if \(!c \|\| c\.hidden\) hideNextThing\(\);/, 'and the catch gives the pill its instruction back - and the published height - only when the card never became visible');
});

test('the pill standing down does not stop the clocks it shares', () => {
  /* #1462m the early return used to sit above the movement stamp, so _lastMoveAt stopped advancing while a card was up and the
     idle clock that reads it was frozen by the card it had just shown. */
  const sync = bodyOf(app, 'function syncFirstGoal(dist)');
  const guard = sync.indexOf('if (state._nextThingUp)');
  const move = sync.indexOf('state._lastMoveAt = now');
  const stampInit = sync.indexOf('state._fgStamp == null');
  assert.ok(guard > move, 'the guard sits below the movement stamp');
  assert.ok(guard > stampInit, 'and below the stamp flag it used to starve');
});

test('the distance travels with the instruction, because the pill that showed it is hidden', () => {
  /* #1462n the pill says "Stamp · 2m" and the pill stands down while the card is up, so the card has to carry the number or the
     player loses the one fact that says how far it is at the moment they are told to go. */
  const card = nextThing(GOALS, fresh, { offered, prefer: 'stamp', dist: 900 });
  /* #1462w the distance leads the SUB line: on a 390px phone it orphaned the title onto a second line as a stray "2 m" */
  assert.match(card.sub, /^900 m · /, 'the distance leads the sub: ' + card.sub);
  assert.match(card.sub, /left today/, 'and the count follows it: ' + card.sub);
  assert.equal(card.line, 'Next: ' + GOALS.find((g) => g[0] === 'stamp')[1], 'the title stays one clean instruction: ' + card.line);
  const near = nextThing(GOALS, fresh, { offered, prefer: 'stamp', dist: 1 });
  assert.equal(near.sub, '4 left today', 'a metre or less is not worth a number: ' + near.sub);
  const fn = bodyOf(app, 'function nextThingNow()');
  assert.match(fn, /landmarkMetres\(player\.x, player\.z\)/, 'the app measures the same distance the pill showed');
  assert.match(fn, /dist\b/, 'and passes it to the chooser');
});
