/* #1351 every ride failure in the game ends in cancelTaxi(msg), and the message arrives as a variable, so no scan of literal
   text could see any of them: eight messages, one line, all silent.

   The property: the refusal is made where the ride fails, in the one refusal note, whoever supplies the words. Fails on 1350,
   where cancelTaxi pushes a plain toast. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function cancelTaxi(');
assert.ok(at > 0, 'cancelTaxi exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
assert.ok(/refuse\(msg, 'taxi'\)/.test(body), 'the ride failure goes through the refusal helper');
/* #1354 split the message in two: an arrival is information, a failure is a refusal. This test keeps the failure half. */
assert.ok(/refuse\(msg, 'taxi'\)/.test(body), 'and a failure goes through the refusal helper');

/* the ride endings that carry a message still route through it, so the family speaks without touching each message */
assert.ok(/cancelTaxi\(msg, kind \|\| \(arrival \? 'info' : 'refusal'\)\)/.test(app), 'finishTaxiRide still ends through cancelTaxi, and says which kind of news it is');

/* and the no-exit case, which reports its own line, refuses too */
const stopped = app.slice(app.indexOf("'Taxi stopped. No clear place to get out here.'") - 40, app.indexOf("'Taxi stopped. No clear place to get out here.'") + 40);
assert.ok(/refuse\('Taxi stopped/.test(stopped), 'the stopped case refuses in the same note, not a plain toast');
