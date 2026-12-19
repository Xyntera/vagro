/* #1385 the traveller payout is for a meeting, so the player has to be where the traveller is, on the server's day.

   Two holes, both client-asserted money. The route accepted any city name and never asked whether the player was in it, so one
   player could meet every city's traveller in a day from one place; and the day the payout was keyed on came from
   player.tzOffset, which the join and the ping both take from the client body - flip the offset and the same traveller pays
   twice on the same real day.

   The city check reads the last city the player's ping reported. That is also the client's word, so this raises the cost of the
   abuse rather than proving location, and the comment says so rather than implying the hole is shut.

   Fails on 804a922, where neither check exists. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

const at = server.indexOf("if (action === 'traveler')");
assert.ok(at > 0, 'the traveller route exists');
const open = server.indexOf('{', at);
let depth = 0, i = open;
for (; i < server.length; i++) {
  if (server[i] === '{') depth++;
  else if (server[i] === '}') { depth--; if (!depth) break; }
}
const route = server.slice(open, i + 1);

/* the city check, before anything is read for that city */
const here = route.indexOf('const here = arrivalCity.get(player.id)');
assert.ok(here > 0, 'the route asks where the player is');
assert.ok(here < route.indexOf('store.recentArrival('), 'before it reads that city\'s traveller');
assert.match(route, /if \(city !== here\) return send\(res, 409/, 'and refuses when the two disagree');
assert.match(route, /You have to be in/, 'with a sentence that says why');

/* the day is the server's */
assert.match(route, /const day = dayOf\(Date\.now\(\)\);/, 'the day comes from the server clock');
assert.ok(!/const day = dayOf\(Date\.now\(\) \+ \(Number\(player\.tzOffset\)/.test(route), 'not from the client offset');

/* the duplicate store method is gone: one claimTraveler in the pg store */
const storeAt = server.indexOf('claimTraveler(playerId, city, day)');
assert.ok(storeAt > 0, 'the store method exists');
const next = server.indexOf('claimTraveler(playerId, city, day)', storeAt + 10);
assert.equal(next, -1, 'and is written once');

console.log('1385 traveller: the player must be in the city, and the day is the server\'s');
