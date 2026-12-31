/* #1531 THE STAR'S FAILURE WAS DRAWN AND THEN SUPPRESSED.

   Found by using the product through the stub-render harness, not by reading it: the star's failure path called
   `refuse(..., 'friend', true)`, and `true` there means DECORATIVE. The stylesheet hides decorative toasts while a panel is open -
   "panels own the screen: hide only decorative toasts; must-see feedback still floats" - and the star exists only inside the voice
   panel. So every failure the button could produce was rendered into the DOM and given a zero-height box. Measured on the rig: the
   toast text was there, 0x0 at the top-left corner, while the row quietly went back to a hollow star.

   The property: a refusal that answers a tap is must-see, whatever surface it happens on. And the two moves that came with it: the
   device list now lives in the people sheet rather than in Voice rooms, and the roster seam the harness needs exists only under
   ?capture. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const harness = readFileSync(new URL('../ops/rig/stub-render.mjs', import.meta.url), 'utf8');

/* 1. the star's refusals are not decorative */
/* #1532 gave the star its own class, so the anchor follows the button rather than one spelling of its class list - and #1400 says
   the read is delimited by code, not by a guessed length: from the button to the line that closes the row. */
const starAt = app.indexOf("const fb = document.createElement('button'); fb.className = 'lk-mini lk-vm-act'");
assert.ok(starAt > 0, 'the star button is still where this test expects it');
/* #1541 the visible row is name + Mute now, and the star sits behind the disclosure, so the slice ends where the row is built */
const starEnd = app.indexOf('li.append(mb, more, extra);', starAt);
assert.ok(starEnd > starAt, 'and the row still ends where this test expects it');
const star = app.slice(starAt, starEnd);
assert.ok(/refuse\('Could not send that request\. Try again\.', 'friend'\)/.test(star), 'the send failure floats: ' + star.slice(0, 120));
assert.ok(!/refuse\([^)]*'friend', true\)/.test(star), 'and nothing on the star marks its answer as decoration');
assert.match(app, /refusalText\(e, 'Could not send that request'\), 'friend'\)/, 'the thrown path floats too');

/* 2. the device list is in the people sheet, and out of the voice panel */
assert.match(app, /async function openFriends\(\)[\s\S]{0,2500}fr-starred/, 'the people sheet builds the Starred section');
assert.ok(!/friendsRender/.test(app), 'the voice-panel renderer is gone, not left to draw a second copy');
assert.ok(!/friends-box/.test(html), 'and its element is out of the page');
assert.match(app, /Saved on this device\. This is not a friend request, and the person listed was not told\./, 'the note goes with it');
assert.match(app, /row\.append\(dot, nm, rm\)/, 'a Starred row carries Remove and nothing else');

/* 3. the roster seam is capture-only and cannot act */
const hook = app.slice(app.indexOf('window.__captureRoster'), app.indexOf('window.__captureRoster') + 700);
assert.ok(hook.length > 100, 'the capture roster hook exists');
assert.ok(/has\('capture'\)/.test(app.slice(app.indexOf('window.__captureRoster') - 220, app.indexOf('window.__captureRoster'))), 'it is guarded by ?capture');
assert.ok(!/api\(|fetch\(|friendsSet|localStorage\.setItem/.test(hook), 'and it sends and writes nothing: ' + hook.slice(0, 200));

/* 4. the harness captures the star states through that hook, and takes the frame before the roster repaints */
assert.match(harness, /__captureRoster/, 'the harness drives the roster');
assert.match(harness, /FRIEND_ANSWERS/, 'with one answer per state: requested, friends, refused');
/* #1585 SWEEP, deleted: this matched a COMMENT in the harness. What it used to claim: that the harness takes its frame before the
   roster repaints. The harness's own capture hook is pinned on the line above; the ordering is a comment, not a behaviour. */

console.log('1531 the refusal nobody could see: floats now, Starred lives with the people, and the roster seam is capture-only');
