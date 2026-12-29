/* #1494 THE MAP MUST NOT ROT INTO A WISH LIST. ops/STATE-MAP.md is an inventory of what the server holds and what the client
   supplies; the risk with a document like this is that it is written once, read once, and quietly stops being true. So the rows that
   are not the server's are pinned to the evidence they rest on.

   What a source pin cannot do is prove the table's judgement - "server" versus "client" is a reading, not a string. What it can do is
   notice the day a row's evidence moves: if `speedFor(body.veh)` stops being the call site, or the flight badge stops being awarded
   from the ping body, the row that says "client" is wrong and this file goes red.

   Each pin names the one thing it owns, per the rule in tests/README.md. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const map = readFileSync(new URL('../ops/STATE-MAP.md', import.meta.url), 'utf8');

test('the map carries the rule that sits above the classes', () => {
  assert.ok(map.includes('The server cannot prove a player was anywhere'), 'the rule is stated in the map');
  assert.ok(/never become \(c\)/.test(map), 'and says a position-derived fact can never become checked');
  assert.ok(/Nothing of value may\s*>?\s*be gated on a position-derived fact/.test(map) || map.includes('Nothing of value may'), 'and says nothing of value may gate on one');
});

test('the map names the badge definitions correctly and says flew will never be checked', () => {
  assert.ok(map.includes('BADGE_DEFS[4]'), 'the Pilot definition is index 4, not 5');
  assert.ok(!map.includes('BADGE_DEFS[5]'), 'and the document does not name the undefined one');
  assert.ok(/flew will never be \(c\)/.test(map) || map.includes('never be (c)'), 'the end state is written down');
});

test('the map keeps its three classes and names the rows in the middle one', () => {
  for (const row of ['(a) the client holds it', '(b) the server holds it, the client asserts it, nothing checks it', '(c) the server holds it and checks it']) {
    assert.ok(map.includes(row), 'the map still defines ' + row);
  }
  for (const row of ['Vehicles owned', 'pos.veh', 'facts.flew', 'tz']) {
    assert.ok(map.includes(row), 'the map still names ' + row);
  }
});

test('the three client-supplied facts the map names are still client-supplied', () => {
  assert.ok(/speedFor\(body\.veh\)/.test(server), 'the speed class still comes from the ping body');
  assert.ok(/body\.veh === 'plane'/.test(server) && /body\.y >= 10/.test(server), 'the flight badge is still awarded from the ping body');
  assert.ok(/Number\(player\.tzOffset\)/.test(server), 'the day is still built from an offset the client sent');
});

test('and the states the map calls the server side still take no value from the body', () => {
  assert.ok(!/body\.points/.test(server), 'no route takes a points total from the body');
  assert.ok(/bumpDay\(/.test(server), 'kept_days is still written server-side');
});
