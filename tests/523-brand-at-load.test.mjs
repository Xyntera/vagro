/* #523 the brand pill named the city the player had left for the whole duration of the city build.

   It was written in the tail of loadCityBody, so between `state.city = id` (the moment everything else starts answering for
   the new city) and the tail there was a window where the HUD said one city and the world was another. Measured on a
   throttled arrival into Auckland: "X Layer Hub" for about a second after the world was Auckland. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('state.city = id; state.districtIdx = -1; state._round = undefined;');
assert.ok(at > 0, 'the city id is still adopted in one place');
const after = app.slice(at, at + 900);
assert.match(after, /const _b = \$\('brand-city'\); if \(_b\) _b\.textContent = /, 'the brand pill is set in the same step as the city id');
assert.match(after, /CITY_DEFS\[id\]\.name/, 'and from the new city, not the old one');

/* the tail still writes it, which is harmless: the point is that the early write exists, so nothing can read a stale brand */
const tailAt = app.indexOf("$('brand-city').textContent = id === 'kerala'");
assert.ok(tailAt > at, 'the tail write is still there and still after the id is adopted');
console.log('brand at load: ok');
