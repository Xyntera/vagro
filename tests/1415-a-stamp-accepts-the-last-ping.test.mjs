/* #1415 the edge the reviewer found in #1413: the arrivals window is refreshed by every ping, so an active player never ages
   out - but a laptop that wakes after half an hour and taps Stamp before its first ping lands would be refused while standing
   at the spire. player.city is written by the same ping, so it is neither fresher nor staler than the row: it is accepted as
   the same evidence rather than the window being widened.

   Fails on the tree before it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const stamp = bodyOf(server, "if (action === 'stamp')");

test('the stamp route was read', () => {
  canary(stamp.length, 600, 'stamp route body');
});

test('the city the last ping recorded is accepted as the same evidence', () => {
  assert.match(stamp, /const here = player\.city === city \|\| await store\.citySeenSince\(/, 'the waking-laptop case is refused again');
  assert.ok(stamp.indexOf('player.city === city') < stamp.indexOf('claimStampPaid'), 'the fallback has to be before the payout');
});

test('the window was not simply widened to cover it', () => {
  const m = /STAMP_CITY_WINDOW_MS = (\d+) \* (\d+) \* (\d+)/.exec(stamp);
  assert.ok(m, 'the window is gone');
  assert.equal(Number(m[1]) * Number(m[2]) * Number(m[3]), 30 * 60 * 1000, 'the window moved instead of the edge being closed');
});
