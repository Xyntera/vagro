/* #1413 a stamp cost one request and paid 120 points, so 41 requests filled the whole passport from one spot - the second
   largest gain in the inventory, and the one that fills what the trail badges read. The route now requires the server's own
   arrivals row to name that city inside a window. That is still the client's word (the row is written from a ping body), but it
   makes a stamp cost a ping in that city first, on a second rate-limited route.

   Fails on the tree before it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const stamp = bodyOf(server, "if (action === 'stamp')");

test('the stamp route was actually read', () => {
  canary(stamp.length, 600, 'stamp route body');
});

test('the payout waits for the arrival record', () => {
  assert.match(stamp, /const here = player\.city === city \|\| await store\.citySeenSince\(player\.id, city, Date\.now\(\) - STAMP_CITY_WINDOW_MS\)/, 'the stamp no longer asks the arrival record, or no longer accepts the city the last ping recorded');
  assert.ok(stamp.indexOf('citySeenSince') < stamp.indexOf('claimStampPaid'), 'the check runs before the payout, not after it');
  assert.match(stamp, /if \(!here\) return send\(res, 409/, 'a stamp without an arrival is no longer refused');
});

test('the check fails open, so a store error never costs a stamp', () => {
  assert.match(stamp, /citySeenSince\(player\.id, city, Date\.now\(\) - STAMP_CITY_WINDOW_MS\)\.catch\(\(\) => true\)/, 'a store error would refuse an honest stamp');
});

test('the store answers it from the arrivals row the ping writes', () => {
  const store = bodyOf(server, 'async citySeenSince(playerId, city, sinceMs)');
  canary(store.length, 80, 'citySeenSince body');
  assert.match(store, /FROM arrivals WHERE session_id=\$1 AND city=\$2 AND updated_at > to_timestamp/, 'the check is not reading the arrival record');
});

test('the dev store still answers, so the route cannot throw without a database', () => {
  assert.match(server, /async citySeenSince\(\) \{ return true; \}/, 'the development store has no answer for the route');
});
