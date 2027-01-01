/* #1462 WHAT THE GAME OFFERS WHEN A PLAYER HAS FINISHED - the line, decided without a browser.

   The one real first session (13 December 2026) ended with the goal done at 3 min 1 s and seventy-four seconds of a world with nothing
   open before the tab closed. The game offered nothing at the moment he had finished.

   THE FUNCTION IS DRIVEN WITH THE GAME'S OWN GOAL LIST, imported from the module app.js imports - a copy of the list in this file
   would agree with itself and with nothing else.

   THE LINE MUST BE TRUE. The card names the goal closest to done, not the first in the list, because that is the one most likely to
   be reachable in the minutes the player still has. Naming something unreachable is worse than saying nothing.

   A RED HERE MEANS: the card names nothing, names something already done, names an unreachable goal over a nearly-finished one, or
   returns no line at all when everything is complete. */
import assert from 'node:assert/strict';
import { nextThing, GOALS } from '../public/next-thing.js';

/* #1465 the default is the safe one: without a predicate there is no way to know what is offered, so the line is the streak */
const ANY = () => true;

/* the game's real list, so a change there shows up here */
assert.equal(GOALS.length, 4, 'the goal list is the four daily goals the server counts (#1526)');
assert.ok(GOALS.every((g) => typeof g[1] === 'string' && g[2] > 0));

/* a fresh day: the closest goal is named, with the count left */
{
  const t = nextThing(GOALS, { collect: 4, stamp: 0, chat: 0, route: 0 }, { offered: ANY });
  assert.equal(t.key, 'collect', 'the goal one item from done is the one named: ' + JSON.stringify(t));
  assert.match(t.line, /^Next: /);
  assert.match(t.line, /Collect 5 items/);
  assert.equal(t.left, 4, 'no goal is complete yet, so four are open');
}

/* the closest-to-done rule, not the list order: 'route' is three quarters walked and 'collect' is none, and collect comes first in
   the list. #1526 replaced the old city example with this one, which shows the same property on a key the server actually counts. */
{
  const t = nextThing(GOALS, { collect: 0, stamp: 0, chat: 0, route: 300 }, { offered: ANY });
  assert.equal(t.key, 'route', 'three-quarters beats nothing: ' + JSON.stringify(t));
  assert.match(t.sub, /left today/);
}

/* the last one open says so */
{
  const t = nextThing(GOALS, { collect: 5, stamp: 1, chat: 1, route: 0 }, { offered: ANY });
  assert.equal(t.key, 'route');
  assert.equal(t.sub, 'Last one today');
}

/* everything done: the streak, which is the only reason to come back the game can honestly make */
{
  const t = nextThing(GOALS, { collect: 5, stamp: 1, chat: 1, route: 400 }, { offered: ANY, streak: 3 });
  assert.equal(t.key, 'streak');
  assert.match(t.line, /^Tomorrow: /);
  assert.equal(t.sub, '3 days in a row');
}

/* and with no streak yet, it still says something true rather than inventing one */
{
  const t = nextThing(GOALS, { collect: 5, stamp: 1, chat: 1, route: 400 }, { offered: ANY });
  assert.match(t.sub, /start one/);
  assert.doesNotMatch(t.sub, /0 day/);
}

/* never empty: a caller cannot end up with a blank card */
{
  for (const n of [undefined, null, {}, { collect: 'x' }]) {
    const t = nextThing(GOALS, n, { offered: ANY });
    assert.ok(t && typeof t.line === 'string' && t.line.length > 3, 'a line for ' + JSON.stringify(n));
  }
}

/* #1464 NEVER NAME A GOAL THE PLAYER CANNOT FINISH TONIGHT: the offered predicate decides, and a filtered-out goal is never returned
   even when it is the closest to done */
{
  const n = { collect: 5, stamp: 1, chat: 0, route: 0 };
  const offered = (g) => g[0] !== 'chat'; /* no other player online: the chat goal is not in the day's set */
  for (let i = 0; i < 5; i++) {
    const t = nextThing(GOALS, n, { offered });
    assert.notEqual(t.key, 'chat', 'a goal that is not offered is never named: ' + JSON.stringify(t));
  }
  assert.equal(nextThing(GOALS, n, { offered }).key, 'route', 'the closest OFFERED goal is named: with chat filtered out, the route is the only one left open');
}

/* nothing offered at all: the streak, rather than a goal that cannot be done */
{
  const t = nextThing(GOALS, {}, { offered: () => false, streak: 2 });
  assert.equal(t.key, 'streak');
  assert.equal(t.sub, '2 days in a row');
}

/* a predicate that throws is a goal not offered, not a crash */
{
  const t = nextThing(GOALS, {}, { offered: () => { throw new Error('boom'); } });
  assert.equal(t.key, 'streak');
}

/* #1465 THE DEFAULT IS THE SAFE ONE: no predicate at all means the streak, never an unfiltered goal */
{
  const t = nextThing(GOALS, { collect: 4, stamp: 0, chat: 0, route: 0 });
  assert.equal(t.key, 'streak', 'without a predicate nothing is known to be offered, so the line is the streak: ' + JSON.stringify(t));
  assert.match(t.line, /^Tomorrow: /);
}

console.log('next thing names what is left: ok');
