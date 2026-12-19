/* #1354 #1351 wired every message cancelTaxi carries to the refusal note, and some of those messages are good news: "Arrived
   at X. Free ride, no fare.", "Dropped off near X." Arriving at your destination played the door-shut note.

   The property: the cue follows what happened, not where the line was printed. An arrival is information and already rings the
   taxi's door chime; a ride that failed is a refusal. Fails on 1353, where every cancelTaxi message refuses. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function cancelTaxi(');
assert.ok(at > 0, 'cancelTaxi exists');
assert.ok(/function cancelTaxi\(msg, kind\)/.test(app), 'it is told what kind of news it carries');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
assert.ok(/kind === 'info'\) pushToast\(msg, 'taxi'\)/.test(body), 'information stays a plain toast');
assert.ok(/else refuse\(msg, 'taxi'\)/.test(body), 'and a failure refuses');

/* the ride ending tells it which one it is */
assert.ok(/cancelTaxi\(msg, kind \|\| \(arrival \? 'info' : 'refusal'\)\)/.test(app), 'an arrival is information, a failure is a refusal, and a caller can say which');

/* the arrival lines themselves are still the arrival lines */
for (const text of ['Arrived at ', 'Dropped off near ']) {
  assert.ok(app.includes(text), 'arrival line still exists: ' + text);
}
/* a ride the player ends, or cancels, is information too */
assert.ok(/finishTaxiRide\(m,!!f\?\.arrival,'info'\)/.test(app), 'ending a ride is not a refusal');
assert.equal((app.match(/cancelTaxi\('Taxi cancelled\.', 'info'\)/g) || []).length, 2, 'both cancel paths are information');

/* and a ride that could not complete is not marked as an arrival */
assert.ok(/finishTaxiRide\('The taxi could not get closer/.test(app), 'the failed-route ending keeps its default, which is a refusal');
