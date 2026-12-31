/* #1582c THE WORLD READ MUST NOT HAND OUT A CITY THE CLIENT CANNOT BUILD.
   /api/world fell back to 'kerala' for an unknown or missing ?city. 'kerala' is in the server's CITIES list and has never been in
   public/cities.js, so the answer was a world the client cannot construct - the same class as the join default that left 48 players
   unable to take a step (#1581). This pin reads the fallback out of server.js and asks the client whether it can build that city,
   which is a question about the two files agreeing, not about the string. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');

test('the /api/world fallback is a city the client can build', () => {
  const block = server.slice(server.indexOf("url.pathname === '/api/world'"));
  assert.ok(block.length > 100, 'the /api/world handler must be in server.js');
  const line = block.split('\n').find(l => l.includes("url.searchParams.get('city')") && l.includes('CITIES.some'));
  assert.ok(line, 'the /api/world city fallback must be findable in server.js');
  const m = line.match(/:\s*'([a-z]+)';\s*$/);
  assert.ok(m, 'the /api/world city fallback must be findable in server.js');
  const fallback = m[1];
  assert.match(cities, new RegExp('\\b' + fallback + '\\s*:'), 'the client cannot build "' + fallback + '", so the server must not fall back to it');
});

test('the client has no kerala, which is why the old fallback was a dead end', () => {
  assert.ok(!/\bkerala\s*:/.test(cities), 'if the client gains kerala this pin should be revisited, not deleted silently');
});
