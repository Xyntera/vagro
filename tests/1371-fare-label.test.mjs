/* #1371 the taxi arrival line said "Rides so far: 37" over the sum of every fare, not a count of rides. A player with three
   rides read a tally of thirty-seven and no way to tell it was a balance.

   The property: a number on screen says what it is.

   #1399 moved the property and this moved with it. Main's decision: the running total is retired from the screen - the number
   keeps accumulating in lk.ride.credits and is shown nowhere, because a balance with no home is decoration and a menu row for
   credits that buy nothing was refused - so the line is a fare receipt. What it must still be true is that the number on
   screen is named: it is the ride's cost, and the line does not imply a ledger that does not exist. Fails on d4d563d, which
   printed the balance. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf("'Ride cost '");
assert.ok(at > 0, 'the fare line exists');
const line = app.slice(at, at + 200);
assert.ok(/Ride cost '/.test(line), 'it says what the number is: ' + line.slice(0, 120));
assert.ok(!/credits so far/.test(line), 'and does not offer a running total it cannot show: ' + line.slice(0, 120));
const code = app.replace(/\/\*[\s\S]*?\*\//g, ''); /* the message, not the comments that record why it changed */
assert.ok(!/Rides so far/.test(code), 'the old tally wording is gone from the message');

/* the number itself is still stored and still the running sum of fares, for the day the economy gives it a home */
assert.ok(/lk\.ride\.credits/.test(app), 'the stored balance is unchanged');
assert.ok(/tot=\(\+localStorage\.getItem\('lk\.ride\.credits'\)\|\|0\)\+fare/.test(app), 'and it still accumulates the fare');

console.log('1371 fare label: the line names the cost, and the balance keeps accumulating unshown');
