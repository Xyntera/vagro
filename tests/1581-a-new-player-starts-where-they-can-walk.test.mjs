/* #1581 A NEW PLAYER MUST START IN A CITY THE CLIENT CAN BUILD.

   The server gave every new player the city `kerala`. The client's city data (`public/cities.js`) has never contained kerala -
   it is the legacy world, and it was retired from the city list - so `adoptServerCity('kerala')` refused it and the client kept
   its own landing city. The player then stood in one city while the server held another, and the ping route reads a city change
   as a journey: it refuses it without a travel token, and a travel token needs presence in a city the player is not in. The
   result was a player who could not take a step.

   Measured against live production before this test existed: a marked join returned `player.city = kerala`, a ping carrying the
   client's `elysiumhub` returned `{"positionAccepted":false,"at":null}`, and the same ping with no city was accepted.

   This pins the rule rather than the symptom: every city the server can hand a new player has to be a city the client can build.
   It reads both from source, so it goes red the moment someone adds a default the client cannot draw. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
const stages = JSON.parse(readFileSync(new URL('../public/stages.json', import.meta.url), 'utf8')).stages;

/* the cities the client can actually build, from the one file that builds them */
const buildable = new Set([...cities.matchAll(/^ {2}([a-z][a-z0-9]*): \{/gm)].map(m => m[1]));

/* #1581c A QUALIFIER IS ONE CHARACTER FROM THE SHAPE THIS CATCHES. The pattern was `COALESCE(\s*city` , so a fresh
   `COALESCE(p.city, 'kerala')` left this file at 4 pass 0 fail - the same silent kerala, one dot away. The qualifier is allowed
   now, and the test below asserts the pattern itself against the qualified form so the gap cannot reopen quietly. */
const COALESCE_FALLBACK = /COALESCE\(\s*(?:[a-z_][a-z0-9_]*\.)?city\s*,\s*\W*([a-z0-9_]+)\W*\)/g;
/* every place the server decides what city a player has when nobody has told it: the column default and the write fallback */
const defaults = [
  ...server.matchAll(/ALTER TABLE players ADD COLUMN IF NOT EXISTS city text not null default '([a-z0-9_]+)'/g),
  ...server.matchAll(/ALTER TABLE players ALTER COLUMN city SET DEFAULT '([a-z0-9_]+)'/g),
  ...server.matchAll(/p\.city \|\| '([a-z0-9_]+)'/g),
  /* #1581b AND THE SQL FALLBACKS. Six `COALESCE(city,'kerala')` statements sat in server.js and this test could not see one of
     them: it scanned the column default and the in-memory `p.city || '...'` fallback, not the queries. They were inert only because
     players.city is NOT NULL, which is a property of today's schema, not of the statement. A newly added one now goes red. */
  ...server.matchAll(COALESCE_FALLBACK), /* the quote is escaped inside a JS string in half of them, and the column may be table-qualified */
].map(m => m[1]);

test('the city files were read, and the defaults were found', () => {
  assert.ok(buildable.size > 30, 'the client builds ' + buildable.size + ' cities');
  assert.ok(defaults.length >= 2, 'the server has a column default and a write fallback (' + defaults.length + ')');
});

test('every city the server gives a new player is one the client can build', () => {
  const unbuildable = [...new Set(defaults)].filter(c => !buildable.has(c));
  assert.deepEqual(unbuildable, [], 'a new player is put in a city the client cannot draw, so their every ping is a refused city change and they cannot move: ' + unbuildable.join(', '));
});

test('every city the server gives a new player is also a city the rest of the system can serve', () => {
  /* #1581 THE BUG WAS NEVER "kerala is not loadable". It was "the server can hand a player a city the rest of the system cannot
     serve" - and the second half of that is the stage. `Events.create` refuses a city with no stage rect, so a player landing in a
     stage-less city cannot host or attend a show at all. Pinning only buildability leaves the next version of this bug to find. */
  const stageless = [...new Set(defaults)].filter(c => !stages[c]);
  assert.deepEqual(stageless, [], 'a new player is put in a city with no stage, so shows are refused there: ' + stageless.join(', '));
});

test('the landing city the client picks is buildable too, so the two cannot disagree about where a first session starts', () => {
  const landing = /return '(elysiumhub)';/.exec(readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'));
  assert.ok(landing, 'the client still names a landing city');
  assert.ok(buildable.has(landing[1]), 'the landing city is one the client can build: ' + landing[1]);
});

test('the fallback pattern sees a table-qualified column, not just a bare one', () => {
  const qualified = [..."COALESCE(p.city, 'kerala') COALESCE(players.city, 'kerala') COALESCE(city, 'kerala')".matchAll(COALESCE_FALLBACK)].map(m => m[1]);
  assert.deepEqual(qualified, ['kerala', 'kerala', 'kerala'], 'all three shapes are a fallback and all three must be seen');
});
