/* #1424ze the first slice of the movement model: the point the server keeps.

   The speed gate lived in a Map, so a deploy or a restart reset every player's history and a restart was the cheapest moment to
   teleport. This pins the two halves: the arithmetic in movement.js (pure, so it can be tested without a database or a client), and the
   fact that the routes ask the database for the point rather than the request.

   Fails on 8ed312c4: movement.js does not exist and the gate is still trackPos in memory. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { stepAllowed, speedFor } = require('../movement.js');

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const T0 = 1_000_000;

/* --- the arithmetic --- */
assert.deepEqual(stepAllowed(null, { x: 0, z: 0, city: 'a' }, T0).reason, 'first', 'a first step is accepted, whatever it claims');
assert.equal(stepAllowed({ x: 0, z: 0, city: 'a', ts: T0 }, { x: 10, z: 0, city: 'a' }, T0 + 2000).ok, true, '10 units in 2 s is a walk');
assert.equal(stepAllowed({ x: 0, z: 0, city: 'a', ts: T0 }, { x: 400, z: 0, city: 'a' }, T0 + 2000).ok, false, '400 units in 2 s is a teleport');
assert.equal(stepAllowed({ x: 0, z: 0, city: 'a', ts: T0 }, { x: 0, z: 0, city: 'b' }, T0 + 2000).reason, 'moved-city', 'a city change is a journey, not a teleport');
assert.equal(stepAllowed({ x: 0, z: 0, city: 'a', ts: T0 }, { x: 500, z: 0, city: 'a' }, T0 + 120000).ok, true, 'a long absence is not a long step: the clock is capped at a minute');
assert.equal(stepAllowed({ x: 0, z: 0, city: 'a', ts: T0 }, { x: 0, z: 0, city: 'a' }, T0 + 1000, { veh: 'walk' }).ok, true, 'a walker is judged as a walker');
assert.equal(stepAllowed({ x: 0, z: 0, city: 'a', ts: T0 }, { x: 30, z: 0, city: 'a' }, T0 + 1000, { veh: 'walk' }).ok, false, 'and 30 units in a second is not a walk');
assert.equal(stepAllowed({ x: 0, z: 0, city: 'a', ts: T0 }, { x: 30, z: 0, city: 'a' }, T0 + 1000, { veh: 'supercar' }).ok, true, 'while a supercar covers it');
assert.equal(speedFor('walk') < speedFor('car'), true, 'the speed classes are ordered');
assert.equal(speedFor('nonsense'), 24, 'an unknown vehicle gets the most permissive class rather than a rejection nobody can explain');

/* --- the wiring: the routes ask the database, not the request --- */
assert.match(server, /ALTER TABLE players ADD COLUMN IF NOT EXISTS last_x real/, 'the point has a home in the database');
assert.match(server, /async acceptPosition\(id, city, x, z, maxSpeed\)/, 'one method accepts a step');
assert.match(server, /EXTRACT\(EPOCH FROM \(now\(\)-last_ts\)\)/, 'and the elapsed time is the database clock, never the client\'s');
assert.match(server, /const step = await store\.acceptPosition\(player\.id, pcity, \+body\.x, \+body\.z, speedFor\(body\.veh\)\)/, 'the ping asks it');
assert.match(server, /at: step\.at \|\| null/, 'and a refusal says where the server believes the player is, so the client can correct');
assert.match(server, /await store\.acceptPosition\(player\.id, cityId0, cx, cz, speedFor\(body\.veh\)\)/, 'the collect asks it too');
assert.ok(!/function trackPos\(/.test(server), 'the in-memory gate is gone rather than left beside the new one');
assert.match(server, /tracks\.set\(player\.id, \{ x: \+body\.x/, 'the presence cache follows the accepted point');

console.log('movement model: the point is the database\'s, the arithmetic is testable');
