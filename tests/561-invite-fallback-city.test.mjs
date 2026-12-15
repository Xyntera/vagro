/* #561 the fallback may only load a city this build knows. loadCityBody releases the vehicle and clears the stage before the
   new city data arrives and returns false when it does not, so calling it with a retired or unknown id left the player on
   "Opening this place" with no world - measured at 5:14pm with a player whose record said 'atlantis'. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('inviteFallback only loads a city that is in CITY_DEFS', () => {
  const i = app.indexOf('async function inviteFallback()');
  assert.ok(i > 0, 'the fallback exists');
  const body = app.slice(i, i + 2400);
  assert.match(body, /if \(city && CITY_DEFS\[city\]\)/, 'the city is checked against CITY_DEFS before loadCity');
  assert.ok(!/if \(city\) \{\s*\n\s*if \(city !== state\.city\) \{ const ok = await loadCity/.test(body), 'no unguarded loadCity');
  assert.match(body, /That invite has expired\. You are in the hub\./, 'an unresolvable inviter still ends in the hub');
});
