/* #524 after every arrival there was nothing to get into for three and a half seconds.

   The Get in button's availability asked `(!worldSnapshotStale || p.localDrop) && !parkedBusy(p)`, and every parked vehicle on
   the page is built LOCALLY by buildParked() when the city loads - the world snapshot does not carry them. So the snapshot
   half of that condition had nothing to do with whether the plane in front of the player was there, and it refused the plane
   until the first /world poll came back. Measured at Auckland airport on a 4x-throttled phone: hidden for 3.5 s after the
   arrival, then offered.

   The only real question about a local vehicle is whether someone else is in it. A stale snapshot makes that answer old, not
   wrong, and a contested claim is settled on the next poll by loseParkedClaim. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the gate is gone from the availability rule */
assert.match(app, /const available=p=>!parkedBusy\(p\);/, 'a parked vehicle is available unless someone else is in it');
const availLine = app.split('\n').find(l => l.includes('const available=p=>'));
assert.ok(availLine && !/worldSnapshotStale/.test(availLine), 'the snapshot half of the availability rule is gone: ' + String(availLine).trim().slice(0, 80));

/* and the reason it was wrong is still true: the vehicles are local */
assert.match(app, /function buildParked\(\) \{\n  clearParked\(\);/, 'parked vehicles are still built locally at city load');
assert.match(app, /parkAirportAircraft\(\);/, 'including the airport aircraft, which is the one the player walks up to');

/* the claim is still settled from the snapshot, which is where it belongs */
assert.match(app, /function loseParkedClaim\(/, 'a contested claim still has its own path');

/* and the map had the same gate, so it goes too: one rule for a locally built vehicle */
const at = app.indexOf('getVehicles:()=>parked.filter(');
assert.ok(at > 0, 'the local map still lists the vehicles');
const listPart = app.slice(at, app.indexOf('))', at));
assert.ok(!/worldSnapshotStale/.test(listPart), 'and no longer hides them on a stale snapshot: ' + listPart.slice(0, 90));
/* getVehiclesPaused is a different question - whether the map's own layer updates - and it is left alone */
console.log('parked local: ok');
