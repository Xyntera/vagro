/* #1424zd the note above setCitySize said the player clamp and the taxi grid assume 110, so a larger city was "a measurement of
   build cost, not a playable map". Two of the three claims were wrong, and a wrong note about what is playable is how the next
   person measures a big city and concludes it cannot be walked. This pins what is true, so the note cannot drift again.

   Fails on 5c5a240a: the clamp is already S - 5 there, so the CODE passes - what fails is the note, which is what this test is
   about. It is a test of the documentation against the code, not of the game. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const spots = JSON.parse(readFileSync(new URL('../public/spots.json', import.meta.url), 'utf8'));

/* the clamp reads the size, so it is not a fixed 110 */
assert.match(cities, /const lim = S - 5;/, 'the player clamp is derived from the city size');
assert.match(cities, /export let CITY_SIZE = 110;/, 'and the shipped size is still 110');

/* the taxi grid takes its bounds from the clamp, so it follows too */
assert.match(app, /const minX = worldData\.clamp\(-1e9, 0\)\[0\], maxX = worldData\.clamp\(1e9, 0\)\[0\];/, 'the taxi grid is bounded by the same clamp');

/* the pickup slots are static data, and that is the one thing that does not scale */
/* kerala is retired and its slots run to z -441; every live city is what the claim is about */
const all = Object.entries(spots).filter(([k]) => k !== 'kerala').flatMap(([, v]) => v);
assert.ok(all.length > 100, 'the pickup slots exist as static coordinates');
const outside = all.filter(([x, z]) => Math.abs(x) > 105 || Math.abs(z) > 105);
assert.equal(outside.length, 0, 'and every shipped slot sits inside the 110 square, so a bigger city has no pickups beyond it');

/* and the note says exactly that, in those terms */
assert.match(cities, /Only the PICKUP BOUNDS are fixed/, 'the note names the one thing that does not scale');
assert.ok(!/The player clamp, the taxi grid and the pickup bounds still assume 110/.test(cities), 'and no longer claims the clamp and the grid are fixed');

console.log('clamp and taxi grid follow the size; only the pickup slots are static');
