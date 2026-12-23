/* #1431 A RETURN IS A GAP, NOT AN AGE.

   The greeting's trigger was `previous_session_exists === true && (now - joinedAt) > 30 min`, so the account's age decided it:
   a player who reloaded three times in a minute was greeted three times, and "Welcome back" described something that did not
   happen. The row cannot tell a reload from a return - both leave one behind - but the time since the last session can.

   WHAT A RED MEANS: either the rule changed back to account age (the first three assertions), or the server stopped using
   `isReturn` and computes the answer inline again (the last two). The second is the one to check first if the unit cases pass.
   The red this file was written against is a mutation, not a missing module: flipping `isReturn` to the old age rule turns the
   reload case green-to-red in the same file. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { isReturn, RETURN_GAP_MS } = require('../return-gap.js');

const T = (s) => Date.parse(s);
const joinedLongAgo = '2026-12-01T00:00:00Z';

/* the defect: a reload seconds after the last session is not a return, however old the account is */
assert.equal(isReturn({ prev: true, joinedAt: joinedLongAgo, lastSessionAt: '2026-12-23T06:00:00Z', now: T('2026-12-23T06:00:10Z') }), false,
  'a reload ten seconds later is not a return');

/* and a real gap is */
assert.equal(isReturn({ prev: true, joinedAt: joinedLongAgo, lastSessionAt: '2026-12-23T06:00:00Z', now: T('2026-12-23T06:31:00Z') }), true,
  'thirty-one minutes later is a return');
assert.equal(isReturn({ prev: true, joinedAt: joinedLongAgo, lastSessionAt: '2026-12-23T06:00:00Z', now: T('2026-12-23T06:30:00Z') }), true,
  'and exactly the gap counts');

/* no earlier session, or an unanswered read, is never a return */
assert.equal(isReturn({ prev: false, joinedAt: joinedLongAgo, lastSessionAt: '2026-12-23T06:00:00Z', now: T('2026-12-23T07:00:00Z') }), false, 'a first session is not a return');
assert.equal(isReturn({ prev: null, joinedAt: joinedLongAgo, lastSessionAt: null, now: T('2026-12-23T07:00:00Z') }), false, 'an unanswered read is not a return');

/* a missing timestamp falls back to account age - conservative, not noisy */
assert.equal(isReturn({ prev: true, joinedAt: joinedLongAgo, lastSessionAt: null, now: T('2026-12-23T07:00:00Z') }), true, 'no last-session time falls back to account age');
assert.equal(isReturn({ prev: true, joinedAt: '2026-12-23T06:55:00Z', lastSessionAt: null, now: T('2026-12-23T07:00:00Z') }), false, 'and a young account with no history is not a return');

/* A FORTY-MINUTE SESSION THEN A RELOAD IS NOT A RETURN. Measuring from when the previous session STARTED makes the gap as long
   as the session itself, so a player who played for forty minutes and then reloaded was greeted without ever having left. The gap
   has to be measured from the last sign of life. */
assert.equal(isReturn({ prev: true, joinedAt: joinedLongAgo, lastSessionAt: '2026-12-23T06:40:00Z', now: T('2026-12-23T06:40:20Z') }), false,
  'a reload right after a long session is not a return');

assert.equal(RETURN_GAP_MS, 30 * 60 * 1000, 'the gap is thirty minutes');

/* the server has to use it, and must not compute the old rule inline */
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
assert.match(server, /require\('\.\/return-gap\.js'\)/, 'the server requires the rule');
assert.match(server, /returnedBefore = isReturn\(/, 'and takes its answer from it');
assert.ok(!/Date\.now\(\) - new Date\(player\.joinedAt\)\.getTime\(\)\) > 30 \* 60 \* 1000/.test(server), 'the inline account-age rule is gone');
assert.match(server, /async lastSessionBefore\(/, 'the store can answer when the last session was');
/* and it answers with the last SIGN OF LIFE, not the last session's start: the ended_at write at the insert is already there */
const store = server.slice(server.indexOf('async lastSessionBefore('), server.indexOf('async lastSessionBefore(') + 900);
assert.match(store, /COALESCE\(ended_at, last_ping_at, started_at\)/,
  'the gap is measured from the end of the last session, not its start: ' + store.split('\n').slice(0, 4).join(' ').slice(0, 160));

console.log('return needs a gap: ok');
