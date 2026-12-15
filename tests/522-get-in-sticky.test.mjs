/* #522 the Get in button vanished from under a player who could see it.

   Its availability is decided by nearestParked(), which refuses every vehicle while the world snapshot is stale, and the
   snapshot refreshes on a timer. Measured live at Auckland airport on a 4x-throttled phone: "Get in: Prop plane" visible,
   then two seconds later the same page at the same spot had #btn-enter at display:none with its text reset to "Get in".
   Clicking it then did nothing at all, because a hidden button cannot be clicked - so the player's tap landed on nothing.

   The rule now: once a vehicle has been offered at a spot, it stays offered while the player is still standing there, and a
   tap on a visible button always either mounts or says why not. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* one sticky helper, with the three ways an offer lapses */
const defs = [...app.matchAll(/function stickyParked\(\) \{([\s\S]*?)\n\}/g)];
assert.equal(defs.length, 1, 'one stickyParked helper, found ' + defs.length);
const body = defs[0][1];
assert.match(body, /if \(!p \|\| player\.pk === p \|\| parkedBusy\(p\)\) return null;/, 'no offer, or they are in it, or someone else is: no offer');
assert.match(body, /if \(Math\.hypot\(p\.bx - player\.x, p\.bz - player\.z\) >= 4\.6\) return null;/, 'and it lapses when they walk away from it');

/* the writer offers fresh first, sticky second, and only hides when neither has anything */
assert.match(app, /const p = nearestParked\(\) \|\| stickyParked\(\); if \(p\) _parkOffer = p;/, 'the writer keeps a sticky offer behind the fresh one');
assert.match(app, /if \(p\) \{ b\.style\.display = ''; b\.textContent = 'Get in: '/, 'and only hides when there is nothing to offer');

/* a tap on a visible button always does something */
assert.match(app, /const p = nearestParked\(\) \|\| stickyParked\(\);\n  if \(!p\) \{ pushToast\('No vehicle within reach/, 'enterParked falls back to the offer it was built from');
assert.match(app, /'No vehicle within reach\. Step closer to one and try again\.'/, 'and a tap that cannot mount says so in one line rather than returning in silence');
assert.ok(!/const p = nearestParked\(\); if \(!p\) \{if\(worldSnapshotStale\)/.test(app), 'the silent return is gone');

/* the offer does not outlive the vehicle it was for */
assert.match(app, /function releaseParked\(nextKind\) \{\n  _parkOffer = null;/, 'releasing a vehicle clears the offer');
console.log('get in sticky: ok');
