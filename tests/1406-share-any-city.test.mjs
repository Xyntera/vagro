/* #1406 the share route guarded on CITY_LATLON - the lat/lon table used for distances - instead of CITIES, the list that defines
   the cities. The Elysium Hub has no lat/lon because it is a plaza, so the one city every player starts in could not share a
   card: the first stamp's "Share this" answered 400 unknown city. Measured on the live build with a first-timer at the spire.

   The property: a city the game has is a city you can share, and the guard asks the same list the share page resolves the city
   from. Fails on the tree before it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const route = bodyOf(server, "url.pathname === '/api/share'");

test('the share route was actually read', () => {
  canary(route.length, 800, 'share route length');
});

test('the city guard asks the city list, not the lat/lon table', () => {
  assert.match(route, /if \(!CITIES\.some\(c => c\[0\] === city\)\) return send\(res, 400, \{ error: 'unknown city' \}\)/, 'the guard no longer asks CITIES');
  const code = route.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/CITY_LATLON\[city\]/.test(code), 'the guard is back on the lat/lon table');
});

test('the spawn city is a city in that list, and has no lat/lon', () => {
  /* CITIES is an array, so it is read by its own delimiter rather than with bodyOf, which brace-matches blocks */
  const at = server.indexOf('const CITIES = [');
  assert.ok(at > 0, 'the city table is gone');
  const cities = server.slice(at, server.indexOf('\n];', at) + 3);
  canary(cities.length, 500, 'CITIES length');
  assert.match(cities, /\['elysiumhub', 'Elysium Hub'/, 'the hub is not in CITIES, so the guard would refuse it again');
  const latlon = bodyOf(server, 'const CITY_LATLON = {');
  assert.ok(!/elysiumhub:/.test(latlon), 'the hub now has a lat/lon, which means this test no longer proves the guard was the bug - re-read the route');
});
