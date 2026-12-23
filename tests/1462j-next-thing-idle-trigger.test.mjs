/* #1462j The card was built for the fourth minute and fired at the last second of the day.

   showNextThing had one call site, inside bumpGoal, guarded by "every offered goal is complete". At that moment nextThingNow()
   returns the streak branch, nextThingGo('streak') is null and the Go button hides itself - so the goal card, the one with a
   destination, could not appear at all, and #1462d/e/i were correct code waiting for a trigger nobody had written.

   This pins the second trigger and the second mark: in the world, no panel open, at least one offered goal with work left, and no
   movement and no goal progress for 90 seconds.

   WHAT THIS CANNOT SEE: it runs the function against stubs, not a world. It cannot prove state._lastMoveAt is updated where the
   comment says, that 90 s is the right number for a real player, or that the card is legible on screen - that is a frame. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

function harness({ goalsLeft = ['chat'], panel = 'none', stage = 'play', movedAgo = null, shown = {} } = {}) {
  const calls = [];
  const state = { stage, panel, transit: null, _lastMoveAt: movedAgo == null ? 0 : Date.now() - movedAgo, _nextThingShown: { ...shown } };
  const GOALS = [['collect', 'Collect 5 items', 5], ['chat', 'Say hello in chat', 1], ['stamp', 'Stamp a landmark', 1]];
  const goalsOffered = () => GOALS.filter((g) => goalsLeft.includes(g[0]) || g[0] === 'collect');
  const done = goalsLeft.length === 0;
  const goalState = () => ({ day: 'x', n: done ? { collect: 5, chat: 1 } : { collect: 0, chat: 0 }, cities: [] });
  /* mirrors the real showNextThing's contract: showing it marks the variant, which is what stops a second offer */
  const showNextThing = (v) => { calls.push(v); state._nextThingShown[v] = true; };
  /* the real one refuses over a panel; the stub mirrors that so the tick's behaviour is what is under test */
  const showGuarded = (v) => { if (state.panel !== 'none') return; showNextThing(v); };
  const fn = new Function('state', 'goalsOffered', 'goalState', 'nextThingAlreadyShown', 'showNextThing',
    'const NEXT_THING_IDLE_MS = ' + /const NEXT_THING_IDLE_MS = (\d+);/.exec(app)[1] + ';\n'
    + 'function maybeOfferNextThing() ' + bodyOf(app, 'function maybeOfferNextThing()')
    + '\nreturn maybeOfferNextThing;')(state, goalsOffered, goalState, () => false, showGuarded);
  return { fn, state, calls };
}

/* the first call only starts the idle clock; the second, a long idle later, offers the card */
const settle = (h) => { h.fn(); h.state._idleSince = Date.now() - 120000; h.fn(); };

test('an idle player with work left is offered the goal card', () => {
  const h = harness();
  settle(h);
  assert.deepEqual(h.calls, ['idle'], 'the card is offered once, as the idle variant');
});

test('a panel on screen is not the moment', () => {
  const h = harness({ panel: 'chat' });
  settle(h);
  assert.deepEqual(h.calls, [], 'a card over an open panel is a second thing to dismiss');
});

test('no work left is the close card\'s moment, delivered rather than dropped', () => {
  /* #1462w the close card fires from bumpGoal, where a panel may be open - the chat goal closes the day from inside the chat panel.
     This tick offers it on the first pass after the panel closes, so refusing over a panel does not mean never. */
  const h = harness({ goalsLeft: [] });
  h.fn();
  assert.deepEqual(h.calls, ['close'], 'the tick offers the close card');
});

test('neither variant shows over an open panel', () => {
  const h = harness({ goalsLeft: [], panel: 'chat' });
  h.fn();
  assert.deepEqual(h.calls, [], 'a card over the panel the player is typing in is the same defect one variant along');
});

test('a player who is moving is not idle', () => {
  const h = harness({ movedAgo: 5000 });
  h.fn(); h.state._idleSince = Date.now() - 120000; h.fn();
  assert.deepEqual(h.calls, [], 'movement resets the clock');
});

test('movement after the clock started resets it', () => {
  const h = harness();
  h.fn();
  h.state._lastMoveAt = Date.now(); /* the player moved */
  h.fn(); /* sees new activity, resets the clock */
  assert.deepEqual(h.calls, [], 'a moving player is not offered a card about goals');
});

test('the card is not offered twice', () => {
  const h = harness({ shown: { idle: true } });
  settle(h);
  assert.deepEqual(h.calls, [], 'the in-memory mark holds for the session');
});

test('the two variants carry separate marks', () => {
  const key = /function nextThingKey\(variant\) \{ try \{ return ([^;]+);/.exec(app);
  assert.ok(key, 'the key builder takes the variant');
  assert.match(key[1], /variant/, 'and puts it in the key, so one card cannot suppress the other');
  const idle = bodyOf(app, 'function maybeOfferNextThing()');
  assert.match(idle, /nextThingAlreadyShown\('idle'\)/, 'the idle trigger asks about its own variant');
  assert.match(app, /showNextThing\('close'\)/, 'and the day close names its own');
});
