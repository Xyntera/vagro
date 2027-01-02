/* #1661 THE ONE TABLE A STRANGER CAN WRITE TO HAS TO BE BOUNDED, AND THE PANEL HAS TO SAY WHAT IT COUNTS.

   boot_beacons is the only table in the product with no auth in front of it: any page can post to /api/boot-beacon. The rate limit
   bounds the rate - 30 posts per address per 5 minutes - and says nothing about the total, so without a sweep its size is "every
   address that ever visited, times what each could post, times every day since". It now has the same 30-day retention as the funnel,
   in the same sweep, and an index on the column the health read groups by.

   The second half is the travel panel: it lists every PLACE you can travel to (40, including the hub and the two anchored
   districts) while the landing page states how many of those are CITIES (37). Both are right, and a player can count the rows in
   the panel - so the panel states both numbers, from their own sources, instead of leaving a contradiction to be discovered.

   WHAT THESE ASSERT: the statements exist, in the places that make them true. They cannot prove the sweep runs - that is the
   hourly sweep's own health line - and they are the reason to look there if it ever stops. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('the beacon table has the funnel retention, in the funnel sweep', () => {
  const sweep = server.slice(server.indexOf('async function funnelSweep()'), server.indexOf('async function funnelSweep()') + 2600);
  assert.match(sweep, /DELETE FROM boot_beacons WHERE at < now\(\) - interval '\$\{FUNNEL_RETENTION_DAYS\} days'/, 'the sweep deletes old beacons with the same constant as the funnel');
  assert.match(server, /CREATE INDEX IF NOT EXISTS boot_beacons_at ON boot_beacons \(at\)/, 'and the health read has an index to use');
});

test('the panel says what it lists, and states both numbers from their own sources', () => {
  assert.match(html, /<h1 class="lk-h1" id="travel-title">Pick a place\.<\/h1>/, 'the panel title says place');
  assert.match(html, /Find a place<\/label>/, 'the search says place');
  assert.match(html, /aria-label="Close place list"/, 'and so does the close button');
  const line = app.split('\n').find((l) => l.includes("' places'") && l.includes('CITY_COUNT'));
  assert.ok(line, 'the panel states the place count and the city count together');
  assert.match(line, /rows\.length/, 'the place count comes from the list it is showing');
  assert.match(line, /CITY_COUNT/, 'and the city count from the one definition');
});
