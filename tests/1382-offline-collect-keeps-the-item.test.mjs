/* #1382 a collect that never reached the server does not consume the pickup.

   Offline, the collect POST rejects with no status. The old catch fell straight through to state.apiDown = true and a resync:
   the pickup stayed consumed, the praise and the optimistic points stayed on the screen, and the player only found out when
   the next successful resync quietly took the points back - a number that goes up and then down with no explanation. The item
   itself was gone from the world until a reconnect re-synced the slots.

   The property: a collect that did not save leaves the world as it found it and says so once. A refusal that the server
   actually gave (409/410/429) is unchanged - the server answered, so the item was really gone or really rate-limited.

   This is a structural test: onCollect is bound to the DOM, the camera and the world, and the honest unit here is the shape of
   its failure branches, brace-matched rather than sliced. It fails on 07c9605, where the network branch does not exist. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const body = bodyOf(app, 'async function onCollect('); /* #1400 one implementation, not a copy per test */

const netAt = body.indexOf('else if (!st) {');
assert.ok(netAt > 0, 'the no-answer branch exists');

/* the branch puts the pickup back the way a respawn does, not by half */
/* #1476 the slice has to stop at the NEXT branch, not at the resync: the status branch that follows this one legitimately has a
   refusal of its own ("did not go through"), and reading to the resync pulled it into this branch's evidence. */
const net = body.slice(netAt, body.indexOf('else if (st !== 429) {', netAt));
/* #1470 the restore is one function now, because a second branch needed it: a status the client has no sentence for (400, 404,
   500) also leaves the item in the world, and a copy of these five lines in that branch is how one of them ends up half done. The
   property this test has always asserted is unchanged - the pickup comes back the way a respawn does, not by half - so the
   assertions move to the one definition rather than being loosened. */
assert.match(net, /restorePickup\(p\);/, 'the branch puts the pickup back through the one restore');
const restore = bodyOf(app, 'function restorePickup(p) {');
assert.match(restore, /p\.alive = true/, 'the pickup is alive again');
assert.match(restore, /p\.popT = undefined/, 'the pop-out is cancelled');
assert.match(restore, /p\.model\.visible = true/, 'the model is shown again, since the pop-out may already have hidden it');
assert.match(restore, /p\.model\.scale\.set\(\.25, \.25, \.25\)/, 'and it grows back in from the respawn size');
assert.match(restore, /p\.growT = 0/, 'through the same grow-in a respawn uses');
assert.match(restore, /p\.label\.el\.style\.display = 'block'/, 'and its label comes back');
assert.match(net, /state\.apiDown = true/, 'the session is marked as offline');
/* #1476 THE SENTENCE LEFT THIS BRANCH, and the reason is that it was not always true here. A reply that never came back means the
   request went out and the answer did not; measured on production with the reply dropped at the transport, the resync returned the
   server's HIGHER total, so the server had paid for a collect this branch was calling "Not saved". The branch still restores the gem
   and holds the loop - which is what this test is for - and it now leaves the outcome unanswered for the resync below it. The words
   live there, and tests/1476 pins which sentence each case earns. */
assert.match(net, /state\._collectUnconfirmed = \{ seq: collectSeq/, 'the outcome is left unanswered, for the resync to answer');
assert.doesNotMatch(net, /refuse\(/, 'and nothing is said here, because nothing here knows whether it saved');

/* #1382b the rig found what the code could not: a restored gem under the player's feet is collected again on the next frame,
   so the counter ran 15 -> 440 in under three seconds and the goal completed off collects that never happened. The guard has
   to come before anything is consumed, and the restore has to hold the next attempt. */
const guard = body.indexOf('navigator.onLine === false');
assert.ok(guard > 0, 'the offline guard exists');
assert.ok(guard < body.indexOf('p.alive = false'), 'and comes before the pickup is consumed');
assert.ok(guard < body.indexOf("markStep('pickup')"), 'and before the funnel mark');
assert.ok(guard < body.indexOf('bumpGoal('), 'and before the goal is bumped');
assert.match(body.slice(guard, body.indexOf('return;', guard)), /refuse\('Not saved - you are offline\./, 'it refuses with the same words'); /* to the return, not a fixed window: the comment above the refusal grows */

/* #1384 the guard must hold the next attempt BEFORE it refuses, or the render loop calls it sixty times a second: the pickup
   is still alive, and the loop's skip list knows nothing about apiDown. Both the guard and the restore branch hold it.

   #1391 moved the property and this moved with it. The hold is no longer a three-second timestamp: a timer expires on its own,
   and with the host asleep and onLine still true that expiry was another collect every three seconds - +15 on the counter each
   time, against a server that never took it. It is now a pause released by an event, and tests/1391 pins both releases. What
   this file still owns is the thing #1382b found: the guard holds the loop itself, and the restore branch holds it too. */
const guardBlock = body.slice(guard, body.indexOf('return;', guard));
assert.match(guardBlock, /state\._collectPaused = true/, 'the guard holds the next attempt itself');
assert.ok(guardBlock.indexOf('_collectPaused') < guardBlock.indexOf('refuse('), 'and sets it before the refusal');
assert.match(net, /state\._collectPaused = true/, 'the restore branch holds it too');
assert.ok(!/_collectHoldUntil = Date\.now\(\) \+ 3000/.test(body), 'no three-second hold is left anywhere in onCollect');

/* a reconnect ends the pause, or a player back online stands on a gem with nothing on screen */
const online = app.slice(app.indexOf("window.addEventListener('online'"), app.indexOf("window.addEventListener('online'") + 400);
assert.match(online, /state\._collectPaused = false/, 'the online handler releases the pause');

/* the branch is a branch: the refusals the server really gave are not swept into it */
assert.match(body, /if \(st === 410\)/, '410 still runs recovery');
assert.match(body, /st===429\)pauseCollectingRate\(\)/, '429 still pauses the rate');
assert.match(body, /st === 409\) \{ removePickup\(p\); syncPickups\(\)/, '409 still removes the pickup it lost');

/* the network branch comes before the branch that catches every other status, so it is not shadowed. #1470 that branch is a block
   now, not a one-line apiDown: a status the client has no sentence for puts the item back and says so, and the offline branch must
   still be the one that answers a request which never came back. */
const generic = body.indexOf('else if (st !== 429) {');
assert.ok(generic > netAt, 'the no-answer branch is checked before the branch for every other status');

console.log('1382 offline collect: the pickup comes back, the player is told, server refusals are unchanged');
