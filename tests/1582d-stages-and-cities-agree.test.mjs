/* #1582d A STAGE IS SOMETHING A PLAYER STANDS ON, SO ITS CITY HAS TO EXIST.

   public/stages.json is the server's map of where a show can be hosted (Events.create checks it). It carried kerala, which
   public/cities.js has never had: the client cannot build that world, so a show accepted there was a show in a place nobody could
   stand. This pins the two directions the parent named:

     every city in stages.json is a city the client can build   (kerala was the violation)
     every city the client can build is stage-able              (mumbai is the open one, and this file says so by name)

   The second is the direction that is NOT satisfied yet. It is asserted rather than skipped, so the gap cannot be quietly
   inherited: the test names the city and says what is missing. When mumbai's world gains a stage, the generator writes the entry
   and this goes green with no edit here. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
const buildable = new Set([...cities.matchAll(/^ {2}([a-z][a-z0-9]*): \{/gm)].map(m => m[1]));
const stages = Object.keys(JSON.parse(readFileSync(new URL('../public/stages.json', import.meta.url), 'utf8')).stages);

test('every stage city is a city the client can build', () => {
  const orphan = stages.filter(c => !buildable.has(c));
  assert.deepEqual(orphan, [], 'a stage in a city the client cannot draw is a show in a place nobody can stand: ' + orphan.join(', '));
});

/* #1582e SEEN TO FAIL, THEN FIXED. Run as written on 31 Dec before the fix it reported exactly:
     not ok 2 - every city the client can build is stage-able
       these cities build with no stage, so a show there is refused: mumbai
   mumbai's world builder tried a fixed list of candidate positions and every one failed a clearance check, so `stage` stayed
   null. It now falls back to a grid scan of the same checks when the named candidates fail, and mumbai places one at (-16, 40). */
test('every city the client can build is stage-able', () => {
  const missing = [...buildable].filter(c => !stages.includes(c));
  assert.deepEqual(missing, [], 'these cities build with no stage, so a show there is refused: ' + missing.join(', '));
});
