/* #399 the product stated two different city counts: the join card said thirty-nine, the founder card and the landing page
   said thirty-seven, and the build printed 37 cities and 40 places. Thirty-nine is 41 entries minus kerala minus the hub -
   which counts the two six-field districts, bogotadowntown and lagosisland, as cities. The number is now derived from the
   list by ops/derive-counts.mjs for every surface that states it, and this test derives it again independently and fails
   if any surface disagrees. Copy that can disagree with the list will disagree with the list. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const start = server.indexOf('const CITIES = [');
assert.ok(start > 0, 'the city list was found');
const seg = server.slice(start, server.indexOf('\n];', start));
const entries = [...seg.matchAll(/\[([^\]\n]+)\]/g)].map(m => [...m[1].matchAll(/'([^']*)'/g)].map(x => x[1])).filter(e => e.length >= 4);
const places = entries.filter(e => e[0] !== 'kerala');
const cities = places.filter(e => e[0] !== 'elysiumhub' && e.length <= 4);
assert.equal(cities.length, 37, 'the list says 37 cities, and this test is meaningless if it does not');

const index = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const card = readFileSync(new URL('../public/founder-card.js', import.meta.url), 'utf8');
const landing = readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');
const derive = readFileSync(new URL('../ops/derive-counts.mjs', import.meta.url), 'utf8');

/* every surface states the derived number */
/* #1638 the rule is the CITY COUNT, not the sentence around it: the card must say thirty-seven, and it must still promise that
   no account is needed. The exact wording after that is copy, and a pin on the wording turns a copy change into a red suite for
   no reason - which is what happened when "No account." became "No account needed." */
assert.ok(/<p class="lk-sub">Thirty-seven cities\. No account/.test(index), 'the join card says thirty-seven');
assert.ok(/No account needed\. This browser remembers you\./.test(index), 'and it still says an account is not needed, in the sentence a person reads first');
assert.ok(!/Thirty-nine cities/.test(index), 'and no longer says thirty-nine');
/* #1658 the card DRAWS the constant now, so there is no literal here to compare. What has to hold is that it draws CITY_COUNT,
   and that CITY_COUNT is the list's city count - held by tests/city-count.test.mjs and tests/1658. */
assert.ok(/CITY_COUNT \+ ' cities, one world'/.test(card), 'the founder card draws the configured count');
assert.ok(!/'\d+ cities, one world'/.test(card), 'and carries no typed number');
for (const m of landing.matchAll(/(\d+) cities/g)) {
  assert.equal(m[1], String(cities.length), 'every landing mention of cities is the derived number: ' + m[0]);
}

/* and the derivation covers all three surfaces, so they cannot drift apart again */
assert.ok(/public\/index\.html/.test(derive), 'the derive step writes the join card');
assert.ok(/public\/founder-card\.js/.test(derive), 'the derive step writes the founder card');
assert.ok(/public\/landing\.html/.test(derive), 'the derive step writes the landing page');
assert.ok(/public\/manifest\.webmanifest/.test(derive), 'the derive step writes the app manifest');
/* #1625 the docs page states the number in two places and was never derived or pinned: it is the page a judge opens from the repo */
const docs = readFileSync(new URL('../public/docs-site/index.html', import.meta.url), 'utf8');
for (const m of docs.matchAll(/(\d+) cities/g)) assert.equal(m[1], String(cities.length), 'every docs-page mention of cities is the derived number: ' + m[0]);
assert.ok(/public\/docs-site\/index\.html/.test(derive), 'and the derive step writes the docs page');
const man = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
assert.ok(man.description.includes(cities.length + ' cities'), 'the installed-app description states the derived number: ' + man.description);
