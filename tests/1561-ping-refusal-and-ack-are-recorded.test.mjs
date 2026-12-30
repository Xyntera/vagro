/* #1561 A REFUSED POSITION AND AN ACKED CITY WERE INVISIBLE, so the question "how often is a real player's position refused, and
   can they still collect" could not be asked of the data at all. The refusal counters are process-wide (`rejects.ping`) and die
   with the dyno; the ack is client state that lives in `state._pingAckGen` and nowhere else.

   Why it matters: a session whose position is refused never acks its city generation, and the collect gate skips every pickup
   until it does (app.js:5750). That is a first-session drop with no message to the player, and it is invisible to every
   measurement we have, because the measurements read the sessions that succeeded.

   Each assertion below goes red if its line is removed: the schema, the route's allow-list, the store's column map, the call on
   the refusal path, and the client's log on the ack. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the session row can hold a refusal count and an ack time', () => {
  assert.match(server, /ADD COLUMN IF NOT EXISTS ping_refused int not null default 0, ADD COLUMN IF NOT EXISTS ping_acked_at timestamptz/,
    'the migration adds both marks');
});

test('the refusal path records it on the session row', () => {
  const refusal = server.slice(server.indexOf('if (!step.ok) { rejects.ping++;'), server.indexOf('if (!step.ok) { rejects.ping++;') + 700);
  assert.match(refusal, /store\.notePingRefused\(player\.id, SID_OF\(req\)\)/, 'the refusal writes the counter');
  assert.match(server, /async notePingRefused\(playerId, sid\)[\s\S]{0,300}SET ping_refused = ping_refused \+ 1 WHERE session_id=\$1 AND player_id=\$2/,
    'and it increments the row this session already owns, never creating one');
});

test('the ack is written through the route the client already uses', () => {
  assert.match(server, /'reached', 'greeted', 'acked', 'next_thing_seen'/, 'the route accepts the field');
  assert.match(server, /acked: 'ping_acked_at'/, 'and the store maps it to its own column');
  assert.match(app, /state\._pingAckGen = g; state\.apiDown = false; logSessionGoal\('acked', null\)/,
    'the client logs the moment the city generation is acked');
});
