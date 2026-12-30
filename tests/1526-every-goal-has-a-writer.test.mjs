/* #1526 A GOAL IN THE SET MUST HAVE A ROUTE THAT INCREMENTS IT.

   `['city','Visit 2 cities',2]` sat in DAILY_GOALS from #1480 and nothing has written `kept_days.cities` since #1484 refused to
   record a city from a ping body (#972 took the client half). The column stayed writable in SQL, so it read as alive: the row was
   permanently 0/2, `goalsNow.done` was permanently false, `mark('goal_done')` never fired again, and the panel drew a row no player
   could finish. The suite passed because its finished-day fixture seeded `cities` by hand.

   THE PROPERTY: every key in the set names a write that exists, and no goal reads a column nothing writes. A key added without a
   writer fails here, before it can put a dead row on a player's screen. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const next = readFileSync(new URL('../public/next-thing.js', import.meta.url), 'utf8');

const goals = JSON.parse(server.match(/const DAILY_GOALS = (\[\[.*?\]\]);/s)[1].replace(/'/g, '"'));
const keys = goals.map((g) => g[0]);

/* the set is the four the routes can write */
assert.deepEqual(keys, ['collect', 'stamp', 'chat', 'route'], 'the day is collect, stamp, chat and route: ' + keys.join(', '));
assert.ok(!keys.includes('city'), 'the city goal is not in the set: nothing writes kept_days.cities');

/* and each one names a write that exists in this file */
const WRITERS = {
  collect: /bumpDay\([^;]{0,220}?\{\s*collects: 1\s*\}/,
  stamp: /INSERT INTO kept_days \(player_id, day, stamps\)/,
  chat: /bumpDay\([^;]{0,220}?\{\s*chats: 1\s*\}/,
  route: /if \(bump\.metres\)[\s\S]{0,120}bumpDay\(player\.id, day, bump\)/,
};
for (const key of keys) {
  assert.ok(WRITERS[key], 'the test knows what writes ' + key + '; a new goal needs its writer named here');
  assert.match(server, WRITERS[key], key + ' has a route that increments it');
}

/* no goal reads a column nothing writes */
assert.ok(!/r\.cities/.test(server), 'goalRows does not read a cities column');
assert.ok(!/SELECT collects, stamps, chats, cities, metres FROM kept_days/.test(server), 'and dayRow does not select it');
assert.ok(!/city: Array\.isArray\(r\.cities\)/.test(server), 'the city count is gone with the goal');

/* the client's list is the same four, so the panel cannot draw a row the server does not count (#1524, one key further) */
const client = JSON.parse(next.match(/export const GOALS = (\[\[.*?\]\]);/s)[1].replace(/'/g, '"')).map((g) => g[0]);
assert.deepEqual(client, keys, 'the client asks the same four the server counts');

/* the one client call that used to advance the city goal is gone with it */
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.ok(!/bumpGoal\('city'/.test(app), 'nothing bumps a goal that is not in the set');

console.log('1526 every goal has a writer: ' + keys.join(', '));
