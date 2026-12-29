/* #1481 THE DAY THE GOALS BELONG TO IS THE SERVER'S, AND THE DEVICE'S DATE IS ONLY THE FIRST-FRAMES FALLBACK.

   The streak reads the server's record (#1480) and the pill compares two server values (#1477e), but the day's goal counts in
   localStorage were still keyed by `new Date()`: a phone a day out wrote its counts under a day the server does not call today, so
   the count and the pill described two different days.

   THIS TEST DRIVES THE FUNCTION with a device clock that disagrees with the server, rather than asserting that some identifier is
   absent from a file. `goalDayFrom` is pure for exactly this reason. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { goalDayFrom } from '../public/server-day.js';

test('the server day wins over a device clock that disagrees', () => {
  /* the device believes it is still the 29th; the server says the player's day is the 30th */
  const device = new Date(2026, 11, 29, 23, 50, 0);
  assert.equal(goalDayFrom('2026-12-30', device), '2026-12-30', 'the counts belong to the day the server named');
  /* and the other way round: a device a day ahead does not move the counts forward */
  assert.equal(goalDayFrom('2026-12-29', new Date(2027, 0, 1, 0, 10, 0)), '2026-12-29');
});

test('the device date is used only until the server has answered', () => {
  const device = new Date(2026, 11, 29, 8, 0, 0);
  assert.equal(goalDayFrom(undefined, device), '2026-12-29', 'no answer yet: the first frames still need a day');
  assert.equal(goalDayFrom(null, device), '2026-12-29');
  assert.equal(goalDayFrom('', device), '2026-12-29', 'an empty string is not an answer');
  assert.equal(goalDayFrom('not-a-day', device), '2026-12-29', 'and neither is anything that is not a date');
});

test('the game keys its goal counts to it', () => {
  /* the one source check in this file, and it is deliberately narrow: `goalDay()` is the single function `goalState` keys on, and
     it must be the server-aware one. The behaviour above is what is actually tested. */
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /function goalDay\(\) \{ return goalDayFrom\(state\._todayDay\); \}/, 'goalDay is the server-aware day');
  assert.ok(!/function goalDay\(\) \{ const d = new Date\(\);/.test(app), 'and the browser date is no longer the answer on its own');
});
