/* #1424h The greeting stood on a client assertion.

   "Welcome back" was decided by prefGet('seenplay') - a flag in this device's localStorage - while the server already computes
   funnel_sessions.previous_session_exists at the funnel insert and never sent it. So the greeting and the streak pill could
   disagree about the same player: clear storage, or open a second device, and the pill still says they were here while the one
   line written for a returning player never fires. It was the last surface in this batch acting on a client's word.

   THE CHANGE: the fact travels. The player read now carries returnedBefore, read back from the session row this request just
   opened, and the client's marker is that answer - not the pref. A join sets it false, because a join creates an account and a
   new account has not been here before. The resume path leaves it unanswered until the read lands, and the greeting waits:
   a missing greeting is better than a wrong one. An old server that never sends the field leaves it unanswered too.

   WHAT THIS TEST CANNOT SEE: it reads both files. It cannot prove the two sessions that matter - a real return greeting on a
   cleared device, and a first visit that is never greeted - because those are runs against production with a fresh profile.
   It also cannot see the timing: the greeting now waits for the read, and how long that takes on a cold host is a measurement. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canary } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const route = server.slice(server.indexOf("if (req.method === 'GET' && !action) {"), server.indexOf("const authRes = checkToken(player.token, req.headers.authorization);"));
const resync = app.slice(app.indexOf('async function resyncPoints()'), app.indexOf('async function resyncPointsRetry('));

test('both files were read', () => {
  canary(route.length, 2000, 'the public player read');
  canary(resync.length, 400, 'resyncPoints');
});

test('the server reads the fact back and sends it', () => {
  assert.match(route, /await store\.funnelInsert\(player\.id, SID_OF\(req\)/, 'the row is opened first');
  assert.match(route, /const prev = await store\.sessionReturned\(player\.id, SID_OF\(req\)\)/, 'then the fact is read for this session');
  /* #1431 the rule moved out of this route and into return-gap.js, and it changed on the way: a return is a gap since the last
     session, not the account's age. The intent of this assertion is unchanged - a reload inside the same visit is not a return -
     and the new rule is the one that actually delivers it. */
  assert.match(route, /returnedBefore = isReturn\(\{ prev, joinedAt: player\.joinedAt, lastSessionAt, now: Date\.now\(\) \}\)/, 'and a return is a gap since the last session, so a reload inside the same visit is not one (#1431)');
  assert.match(route, /const lastSessionAt = prev === true \? await store\.lastSessionBefore\(/, 'the gap is read from the store, not assumed');
  assert.ok(!/Date\.parse\(player\.joinedAt\)/.test(route), 'getTime() takes a Date, an ISO string or a number alike, where Date.parse on a Date is a lossy round-trip');
  assert.match(route, /welcome, returnedBefore \}/, 'and it travels with the response');
});

test('the fact is computed before the row exists, not from it', () => {
  const store = server.slice(server.indexOf('async funnelInsert(playerId, sid, city'), server.indexOf('async sessionReturned(playerId, sid)'));
  assert.match(store, /EXISTS\(SELECT 1 FROM funnel_sessions WHERE player_id=\$2\)/, 'previous_session_exists still answers "before this load"');
  assert.match(server, /async sessionReturned\(playerId, sid\) \{\n\s+const r = await pool\.query\('SELECT previous_session_exists/, 'and is read back by session, not recomputed after the insert');
});

test('a greeting that arrives late retires instead of appearing', () => {
  /* the answer can land minutes in - a board open, a collect, the online event all resync - and a greeting then is the same
     lie in the other direction. After the first minute it is marked done for the session. */
  const fg = app.slice(app.indexOf('function fgWelcome()'), app.indexOf('function fgNextActive()'));
  assert.match(fg, /if \(state\._fgBootAt == null\) state\._fgBootAt = Date\.now\(\);/, 'the session clock starts on the first pass');
  assert.match(fg, /if \(Date\.now\(\) - state\._fgBootAt > 60000\) \{ state\._fgWelcomeDone = 1; return null; \}/, 'and the greeting has a one-minute window');
});

test('the client takes its marker from that answer', () => {
  assert.match(resync, /if \(typeof me\.returnedBefore === 'boolean'\) state\._returning = me\.returnedBefore;/, 'the read sets the marker');
  assert.ok(!/state\._returning = prefGet\('seenplay'/.test(app), 'no path decides the marker from this device any more');
  assert.match(app, /state\._returning = false; prefSet\('seenplay', '1'\);/, 'a join is never a return');
  assert.match(app, /state\._returning = null; prefSet\('seenplay', '1'\);/, 'a resume waits for the server');
});
