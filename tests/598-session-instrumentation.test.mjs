/* #598 the recording that makes the return question answerable.

   The read of 2026-12-16 could not compare a player who came back with one who did not: funnel_sessions held a load sample and
   nothing about what happened in the session, arrivals holds one row per PLAYER, and nothing anywhere recorded when a session
   ended. Five things are pinned here, in the order they were asked for:
     1. players.reached_stamp - one column, set only by the stamp path.
     2. automation reasons at join - ua, zero timezone with no browser headers, auto-generated name.
     3. the session row carries the actions the arrival row carries (markSession writes both).
     4. ended_at and last_screen on the session row (heartbeat + previous-session close + idle sweep).
     5. previous_session_exists computed before the insert.

   Fails on the pre-change files: none of these columns, writes or reasons existed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { automationReason, suspectReason } from '../join-suspect.js';

const server = readFileSync(fileURLToPath(new URL('../server.js', import.meta.url)), 'utf8');
const code = server.replace(/\/\*[\s\S]*?\*\//g, '');

test('1. reached_stamp is a column and only the stamp path sets it', () => {
  assert.match(code, /ALTER TABLE players ADD COLUMN IF NOT EXISTS reached_stamp boolean not null default false/);
  assert.match(code, /UPDATE players SET points = LEAST\(\$3, points::bigint \+ \$2\)::int, reached_stamp = true WHERE id=\$1/,
    'the paid stamp sets it in the same statement that pays for it');
  assert.match(code, /if \(r\.rowCount > 0\) await pool\.query\('UPDATE players SET reached_stamp=true WHERE id=\$1', \[playerId\]\);/,
    'and the unpaid path sets it too');
  const traveler = code.slice(code.indexOf('async claimTravelerPaid'), code.indexOf('async claimStamp('));
  assert.ok(!/reached_stamp/.test(traveler), 'a traveler meet does not claim a stamp');
});

test('2. an automated join is labelled with the reasons that actually matched', () => {
  assert.equal(automationReason({}, { ua: '', tz: 0, name: 'Explorer8092' }), 'ua:empty+tz:zero+name:auto',
    'the Dec 8 burst shape gets all three');
  assert.equal(automationReason({ 'accept-language': 'en', 'sec-fetch-mode': 'cors', 'user-agent': 'Mozilla/5.0 (iPhone)' },
    { ua: 'Mozilla/5.0 (iPhone)', tz: 330, name: 'Jasir' }), null, 'a real phone is not a suspect');
  assert.equal(automationReason({ 'accept-language': 'en', 'user-agent': 'Mozilla/5.0 (iPhone)' },
    { ua: 'Mozilla/5.0 (iPhone)', tz: 0, name: 'Sam' }), null, 'a UTC player with browser headers is not a suspect');
  assert.equal(automationReason({}, { ua: 'node', tz: 0, name: 'Tdfir' }), 'ua:node+tz:zero');
  assert.equal(suspectReason({ 'accept-language': 'en' }, 'Mozilla/5.0 (iPhone)'), null, 'the old rule still answers the same way');
  assert.match(code, /automationReason\(req\.headers, \{ ua, tz: player\.tzOffset, name: player\.name \}\)/,
    'the join path uses it');
});

test('3. the session row carries the actions the arrival row carries', () => {
  assert.match(code, /async markSession\(playerId, sid, key, val, seq\)/, 'one writer for the session actions, carrying the report sequence');
  for (const col of ['moved', 'stamped', 'chat', 'travelled', 'goal_done']) assert.ok(new RegExp(col + ": '" + col + "'").test(code), 'session knows ' + col);
  assert.match(code, /collected=\$2, collected_seq=\$3/, 'collected is written with the sequence that orders it (#1571: a high-water mark could not tell a stale report from a refused collect)');
  assert.match(code, /funnelWrite\(store\.markArrival\(player\.id, k, v, sq\), 'arrivals\.' \+ k\); funnelWrite\(store\.markSession\(player\.id, sid, k, v, sq\), 'sessions\.' \+ k\)/,
    'every mark lands on both rows, so arrivals keeps its one-row-per-player meaning');
});

test('4. a session has an end and a last screen', () => {
  assert.match(code, /ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS last_screen text, ADD COLUMN IF NOT EXISTS last_ping_at timestamptz, ADD COLUMN IF NOT EXISTS ended_at timestamptz/);
  assert.match(code, /async touchSession\(playerId, sid\) \{ await pool\.query\('UPDATE funnel_sessions SET last_ping_at=now\(\) WHERE session_id=\$1'/,
    'the ping heartbeats the session');
  assert.match(code, /UPDATE funnel_sessions SET ended_at = COALESCE\(last_ping_at, started_at\) WHERE player_id=\$1 AND session_id<>\$2 AND ended_at IS NULL/,
    'the next open closes the previous session at its last ping');
  assert.match(code, /UPDATE funnel_sessions SET ended_at = COALESCE\(last_ping_at, started_at\) WHERE ended_at IS NULL AND COALESCE\(last_ping_at, started_at\) < now\(\) - interval '30 minutes'/,
    'and the sweep closes one whose next open never came');
});

test('5. previous_session_exists is answered before the row is written', () => {
  const i = code.indexOf('async funnelInsert(playerId, sid, city');
  assert.ok(i > 0);
  const block = code.slice(i, code.indexOf('},', i));
  const exists = block.indexOf('EXISTS(SELECT 1 FROM funnel_sessions WHERE player_id=$2)');
  const insert = block.indexOf('INSERT INTO funnel_sessions');
  assert.ok(exists > 0 && insert > 0 && exists > insert, 'the EXISTS is part of the insert, so it sees only earlier sessions');
  assert.ok(/previous_session_exists/.test(block), 'and it is stored');
});
