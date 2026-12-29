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
/* #1494 THE PERMISSIVE DEFAULT WAS THE HOLE. This pin used to require 24 for an unknown vehicle - the supercar class - and the client
   sends `veh: player.vkind || null`, so anyone on foot, and any script that simply omitted the field, was judged at 24 m/s. An unknown
   vehicle is now walking: the honest player is not slowed down by it and the cheap cheat is gone. */
assert.equal(speedFor('nonsense'), 5, 'an unknown vehicle is treated as walking, not as a supercar');
assert.equal(speedFor(null), 5, 'and so does a ping with no vehicle at all - which is what the client sends on foot');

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
/* #1424zf THE WIRING IS PINNED BY SHAPE, NOT BY SPELLING. Two earlier versions of this block were the same mistake twice: the first
   matched the whole predicate as text, and the second matched whole call expressions down to their argument list, plus three
   assertions that a NAME had gone away (`CITY_FLIP_S`, `stepAllowed`, `trackPos`). A name pin passes when the behaviour comes back
   under a different name and fails when someone renames a variable, which is exactly backwards - and the behaviour is already covered
   where it can be covered properly: tests/db/accept-position-spec.test.mjs block 6 pings a different city two seconds after the last
   accepted point and asserts it is accepted and stored, so a reintroduced gate on the ping fails there by name and by consequence.
   What is left here is what a source pin can honestly claim: that the statement is the only decider, that exactly two routes ask it,
   that exactly one of them says it is a payout, and that a refusal carries the point the server kept. */

/* the one statement that decides */
assert.match(server, /async acceptPosition\(id, city, x, z, maxSpeed, opts\)/, 'one method accepts a step, and it knows whether a payout is asking');

/* exactly two callers, and one of them is a payout: counted rather than spelled, so a reformat or a renamed variable cannot break it */
const acceptCalls = server.match(/store\.acceptPosition\(/g) || [];
/* #1424zf IF THIS COUNT BREAKS, BUMP IT - DO NOT DELETE IT. Slice 1b adds the travel token and will legitimately add a third caller;
   the instinct when a count like this goes red is to remove the check, and the check is the only thing that notices a caller nobody
   meant to add. Two is the number today: the ping and the collect. */
assert.equal(acceptCalls.length, 2, 'exactly two routes ask the statement - the ping and the collect - and no third one can appear quietly');
const payoutCalls = server.match(/sameCityOnly: true/g) || [];
assert.equal(payoutCalls.length, 1, 'exactly one caller is a payout, so one path asks for it');
assert.match(server, /store\.acceptPosition\(player\.id, [^)]*\)/, 'the call is on the player\'s own row');

/* a refusal says where the server believes the player is, so the client can correct rather than resend the same point forever */
assert.match(server, /positionAccepted: false/, 'a refused step is answered, not dropped');
assert.match(server, /at: step\.at \|\| null/, 'and the answer carries the point the server kept');

/* the presence cache follows what was accepted, so the two records of one fact cannot drift */
assert.match(server, /tracks\.set\(player\.id/, 'the presence cache is written after the accept');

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
