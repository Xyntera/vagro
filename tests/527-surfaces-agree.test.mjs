/* The three things the reviewer's second read left on the table after #524 and #525.

   1. A toast that now lies. enterParked() still said "Shared vehicle availability is paused. Retry the connection..." when
      the snapshot was stale. #524 made availability independent of that snapshot, so the line described a rule that no
      longer exists and sent the player to retry a connection that was never the problem. One sentence for both cases.
   2. The map's note made the same claim: "Shared bays are hidden until connection returns". It never hid them - the
      markers are drawn from getVehicles() regardless - so the map and the button answered for the same objects and only
      the words disagreed. The claim goes; the parameter that carried it goes with it.
   3. The reason the `parked.includes(p)` check exists is the cross-city case, not the refresh one: nothing removes an
      entry from `parked` during a session, but `_parkOffer` is not cleared on a city change, every object is new after
      the rebuild, and city coordinates are local with similar arrival points. So a stale offer from the previous city can
      sit within 4.6 m of where the player arrives. That is tested here by running the real stickyParked(). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const map = readFileSync(new URL('../public/localmap.js', import.meta.url), 'utf8');

/* 1. one sentence, and no claim about the connection */
assert.ok(app.includes("if (!p) { pushToast('No vehicle within reach. Step closer to one and try again.', 'park', true); return; }"), 'a tap that cannot mount says the one line, whatever the snapshot says');
assert.ok(!app.includes('Shared vehicle availability is paused'), 'and the paused line is gone from the tap');
assert.ok(!app.includes('Retry the connection, or use a vehicle parked on this page'), 'including the part that blamed the connection');

/* 2. the map draws the vehicles the button offers, and says only what is true */
assert.ok(map.includes('for(const q of vehicles())'), 'the map still draws the vehicles it is given');
assert.ok(!map.includes('Shared bays are hidden'), 'and no longer claims they are hidden');
assert.ok(!map.includes('getVehiclesPaused'), 'the flag is gone from the map entirely, so the two surfaces cannot drift again');
assert.ok(!app.includes('getVehiclesPaused'), 'and nothing passes it');
assert.ok(map.includes("vehicleNote.hidden=!vehicles().some(q=>q.leftHere)"), 'the note still appears for a vehicle the player left here');

/* 3. the cross-city case, run against the real function rather than a copy of it */
const src = app.slice(app.indexOf('function stickyParked() {'), app.indexOf('function markParked(', app.indexOf('function stickyParked() {')));
assert.ok(src.includes('parked.includes(p)'), 'the check is in the function under test');
const makeSticky = new Function('parked', 'player', 'parkedBusy', '_parkOffer', src + '\nreturn stickyParked;');
const offer = { bx: 0, bz: 0, kind: 'plane' };            /* where the player stood in the city they left */
const inOldCity = makeSticky([{ bx: 40, bz: 40, kind: 'car' }], { x: 1, z: 1 }, () => false, offer);
assert.equal(inOldCity(), null, 'an offer from the previous city is not made in this one, even standing on its coordinates');
const inSameCity = makeSticky([offer], { x: 1, z: 1 }, () => false, offer);
assert.equal(inSameCity(), offer, 'the same offer in the same world is still made');
assert.equal(makeSticky([offer], { x: 5, z: 0 }, () => false, offer)(), null, 'and it lapses past 4.6 m');
assert.equal(makeSticky([offer], { x: 1, z: 1 }, () => true, offer)(), null, 'a vehicle with a rider is not offered');
assert.equal(makeSticky([offer], { pk: offer, x: 1, z: 1 }, () => false, offer)(), null, 'nor the one the player is riding');
console.log('surfaces agree: ok');
