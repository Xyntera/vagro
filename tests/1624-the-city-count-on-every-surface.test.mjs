/* #1624 EVERY SURFACE THAT SAYS HOW MANY CITIES THERE ARE, SAYS THE SAME NUMBER.

   public/city-count.js exists so the number has one home, and tests/city-count.test.mjs already keeps it equal to CITY_DEFS.
   What nothing checked was the copy: the landing page said 37 cities in five places, the docs page in two, and the founder
   share card drew "37 cities, one world" onto a PNG a stranger sees before they see the game. The world has 40.

   This drives the rule, not a snapshot: every "N cities" phrase in the served pages must equal CITY_COUNT, and the share card
   must not carry a literal at all - it draws the constant, so it cannot drift while the pages are edited around it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CITY_COUNT } from '../public/city-count.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('every page that names the city count names the configured one', () => {
  for (const page of ['public/landing.html', 'public/docs-site/index.html']) {
    const html = read(page);
    const said = [...html.matchAll(/(\d+)\s+cities?\b/gi)].map((m) => Number(m[1]));
    assert.ok(said.length > 0, page + ' names the city count at least once');
    for (const n of said) assert.equal(n, CITY_COUNT, page + ' says ' + n + ' cities, the world has ' + CITY_COUNT);
  }
});

test('the founder share card draws the constant, not a typed number', () => {
  const js = read('public/founder-card.js');
  assert.match(js, /import\s*\{\s*CITY_COUNT\s*\}\s*from\s*'\/city-count\.js'/, 'the share card imports the count');
  assert.match(js, /CITY_COUNT\s*\+\s*' cities, one world'/, 'and draws it');
  assert.ok(!/fillText\('\\d+ cities, one world'/.test(js), 'no typed number is drawn anywhere in the card');
});
