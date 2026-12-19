/* #1371 the taxi arrival line said "Rides so far: 37" over the sum of every fare, not a count of rides. A player with three
   rides read a tally of thirty-seven and no way to tell it was a balance.

   The property: a number on screen says what it is. Fails on 1370. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf("'Fare: '+fare+' ride credit'");
assert.ok(at > 0, 'the fare line still exists');
const line = app.slice(at, at + 260);
assert.ok(/Ride credits so far: '/.test(line), 'the balance is labelled as credits: ' + line.slice(0, 120));
assert.ok(!/Rides so far: '/.test(line), 'and not as a count of rides');

/* the number itself is still the running sum of fares */
assert.ok(/lk\.ride\.credits/.test(app), 'the stored balance is unchanged');
assert.ok(/tot=\(\+localStorage\.getItem\('lk\.ride\.credits'\)\|\|0\)\+fare/.test(app), 'and it still accumulates the fare');
