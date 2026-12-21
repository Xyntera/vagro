/* #1424ze the first slice of the movement model: the point the server keeps.

   The speed gate lived in a Map, so a deploy or a restart reset every player's history and a restart was the cheapest moment to
   teleport, and the position a payout was checked against was the one in that request's body. This pins what a source pin can pin:
   the schema, the one statement that decides, the routes that ask it, and the client's recovery. The arithmetic itself runs in SQL
   and is NOT proved here - see the note in movement.js and the blind spot at the bottom of this file.

   Fails on 8ed312c4: none of it exists. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { speedFor } = require('../movement.js');

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const T0 = 1_000_000;

/* --- the speed classes: the one piece of the rule that is JS --- */
assert.equal(speedFor('walk') < speedFor('car'), true, 'the speed classes are ordered');
assert.equal(speedFor('nonsense'), 24, 'an unknown vehicle gets the most permissive class rather than a rejection nobody can explain');
assert.equal(speedFor(null), 24, 'and so does a ping with no vehicle at all');

/* --- the wiring: the routes ask the database, not the request --- */
assert.match(server, /ALTER TABLE players ADD COLUMN IF NOT EXISTS last_x real/, 'the point has a home in the database');
assert.match(server, /async acceptPosition\(id, city, x, z, maxSpeed, opts\)/, 'one method accepts a step, and it knows whether a payout is asking');
assert.match(server, /EXTRACT\(EPOCH FROM \(now\(\)-last_ts\)\)/, 'and the elapsed time is the database clock, never the client\'s');
/* #1424zf THE ARITHMETIC IS NO LONGER PINNED AS TEXT, AND THAT IS DELIBERATE. This file used to match the whole predicate as a
   regex: distance against speed times elapsed, capped at a minute, plus the slack. That was honest while it was the only thing here,
   and it has stopped earning its keep now that tests/db/accept-position-spec.test.mjs runs the statement against a real database -
   fourteen blocks, and a mutation receipt in the PR that shows six deliberate breakages of this predicate turning that file red.
   A regex on the SQL breaks on the next legitimate edit and proves nothing when it passes; the database test breaks when the rule
   breaks. So the arithmetic moved, the wiring stayed: what is pinned here is that one statement decides, that the ping and the
   collect both ask it, and that a refusal carries the point the server kept. */
/* #1424zf THE CITY BOUND IS ON THE PAYING PATH, NOT THE PING. A gate on the ping refused the arrival ping - the one that carries
   every travel - because the client's city has not moved yet when it lands. The ping now records any city; the collect requires the
   last accepted point to be in the paying city. */
assert.ok(!/CITY_FLIP_S/.test(server), 'no flip gate is left on the ping - the name is gone with the gate, so it cannot come back by accident');
assert.match(server, /\(NOT \$8::boolean AND last_city IS DISTINCT FROM \$4\)/, 'a change of city is recorded on a ping and refused only when a payout is asking');
assert.match(server, /\{ sameCityOnly: true \}/, 'and the collect is where the city has to match, decided by the same statement');
assert.ok(!/function stepAllowed/.test(require('node:fs').readFileSync(new URL('../movement.js', import.meta.url), 'utf8')), 'and no second implementation of it exists in JS to be tested by mistake');
assert.match(server, /const step = await store\.acceptPosition\(player\.id, pcity, \+body\.x, \+body\.z, speedFor\(body\.veh\)\)/, 'the ping asks it');
assert.match(server, /at: step\.at \|\| null/, 'and a refusal says where the server believes the player is, so the client can correct');
assert.match(server, /const step = await store\.acceptPosition\(player\.id, cityId0, cx, cz, speedFor\(body\.veh\), \{ sameCityOnly: true \}\)/, 'the collect asks it too, as a payout');
assert.ok(!/function trackPos\(/.test(server), 'the in-memory gate is gone rather than left beside the new one');
assert.match(server, /tracks\.set\(player\.id, \{ x: \+body\.x/, 'the presence cache follows the accepted point');

/* BLIND SPOT, written down rather than left implied: this file proves the schema and the wiring - that one statement decides, that
   both routes ask it, and that a refusal carries the point the server kept. It does NOT prove the rule computes what it says, and it
   no longer pretends to by matching the predicate as text.

   THE ARITHMETIC IS PROVED ELSEWHERE, and this is where to look for it: tests/db/accept-position-spec.test.mjs executes the statement
   against a real database - a walk accepted, a teleport refused, the boundary at exactly 12 units of slack, the sixty-second cap, a
   clock that runs backwards, the arrival case, and the wrong-city refusal on the paying path. The gate has no database and skips all
   three database files, so this file still cannot see any of that from here; the workflow runs them with a database and fails if they
   skip. And the mutation receipt in PR #787 is the evidence that those tests would catch a broken rule rather than merely passing
   beside it: six deliberate breakages, six red. */
console.log('movement model: the point is the database\'s, the arithmetic is testable');
