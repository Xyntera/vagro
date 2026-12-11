/* #430 the rule from tonight, as a test: every surface that shows one player to another must filter marked test accounts,
   the same way the number does. Three separate leaks shipped today (a share guard that never fired, a share class that
   outlived its city, and avatars standing in a city whose count said one), so this is a source check over the store's
   queries rather than a promise. A method listed here must carry a test_marker predicate in its SQL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');

/* methods that hand player-derived rows to another player */
const MUST_FILTER = [
  'findByName',        // friend request by name
  'findByHandle',      // friend request by handle
  'welcomeSince',      // "N people walked into your city"
  'recentArrival',     // the last person who arrived
  'recordReads',       // "someone read your line"
  'cityPostcardCount', // the number on the stamp card
  'cityPostcards',     // the lines themselves
  'seasonTop',         // the season leaderboard
  'activeCityCounts',  // "N online"
  'activePlayersInCity', // avatars, name tags, movement
];

function body(name) {
  const i = src.indexOf('async ' + name + '(');
  assert.ok(i > -1, name + ' is not in server.js any more - update this test');
  const j = src.indexOf('\n    async ', i + 10);
  return src.slice(i, j === -1 ? i + 2000 : j);
}

test('every surface that shows a player filters marked accounts', () => {
  const missing = MUST_FILTER.filter(n => !/test_marker/.test(body(n)));
  assert.deepEqual(missing, [], 'these surfaces do not filter test accounts: ' + missing.join(', '));
});

test('the same-kind escape is explicit, not accidental', () => {
  /* a marked viewer may see marked accounts, so the flag has to be a named parameter, not a hardcoded true */
  for (const n of ['findByName', 'findByHandle', 'cityPostcards', 'cityPostcardCount', 'activePlayersInCity']) {
    assert.ok(/includeMarked|viewerIsTest/.test(body(n)), n + ' must take the viewer kind as a parameter');
  }
});

test('the file store applies the same rule as the database', () => {
  /* the json-file store is development only, but a leak there still shows up in a rig and hides a production bug */
  const dev = src.slice(src.indexOf('function initJson'), src.indexOf('async function main'));
  assert.ok(/testMarker/.test(dev), 'the file store has no testMarker handling at all');
});

test('the nearby-players route derives the viewer kind from the viewer, never from a constant', () => {
  /* #441 the name tag and the avatar come from the same nearby list, so the filter is only as good as the flag the route
     passes. A marked viewer may see marked accounts (two rigs testing each other); an unmarked viewer must not. A literal
     true in that call would put every rig's name tag in front of players, which is the failure this pins shut. */
  const calls = src.match(/activePlayersInCity\([^)]*\)/g) || [];
  assert.ok(calls.length >= 1, 'the nearby-players call is gone - update this test');
  for (const c of calls) assert.ok(!/,\s*true\s*\)/.test(c), 'activePlayersInCity must not be called with a literal true: ' + c);
  assert.match(src, /viewerIsTest\s*=\s*!!\([^)]*testMarker\)/, 'the route must read the viewer kind off the viewer row');
  assert.match(src, /activePlayersInCity\([^)]*viewerIsTest\)/, 'the nearby list must be asked with that flag, not a default');
});
