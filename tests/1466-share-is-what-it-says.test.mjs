/* #1466 the share does what its label says, and the card is a picture of a player in a place.

   Three things, all from one look at the play screen:
     1. the passport row's "Share this card" button re-opened the card instead of sharing. A control whose name says one thing and
        whose action does another is the same class as a card claiming a passport the server had no row for.
     2. the composed card deliberately hid the player's character (`av0.visible = false`), so a share was a photograph of a
        building. A postcard of a place is not what a person sends to someone they know; a picture of themselves standing in it is.
     3. the share sat as a secondary ghost button in a row with "Leave a line" and "Close", under a line telling the player to go
        and collect something. It reads as the thing to do on the card now.

   Structural, against app.js and index.html, because both handlers are bound to the DOM. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* 1. THE ROW'S BUTTON SHARES. The function that builds the row, read whole - not a window around it: a window that ended
   before the handler would pass on a block that never contained it (#1400). */
const passport = bodyOf(app, 'function renderPassport()');
assert.match(passport, /b\.textContent = 'Share this card'/, 'the passport row button exists');
const rowClick = passport.split('\n').find(l => /b\.addEventListener\('click'/.test(l));
assert.ok(rowClick, 'the row button has a click handler');
assert.match(rowClick, /try \{ setPanel\('none'\); \} catch \(e\) \{\} shareCard\(\); \}\);/, 'pressing it shares');
assert.ok(!/reopenStampCard/.test(rowClick), 'and it no longer just re-opens the card it is named after');

/* 2. THE CHARACTER IS IN THE FRAME. */
const share = bodyOf(app, 'async function shareCard(');
assert.ok(!/av0\.visible = false/.test(share), 'the avatar is not hidden for the shot');
assert.match(share, /if \(av0\) av0\.visible = true;/, 'and the restore still puts it back, for the case where something else hid it');
assert.match(share, /await api\('\/share'/, 'the share still goes to the route');

/* 3. THE SHARE IS THE ACTION ON THE CARD, not an option beside Close. */
assert.match(html, /<button type="button" id="la-share-btn" class="lk-btn">Share this<\/button>/, 'the arrival card carries it as a primary button');
assert.ok(!/id="la-share-btn" class="lk-btn lk-btn-ghost"/.test(html), 'and not as a ghost beside Close');
assert.match(html, /id="la-close" class="lk-btn lk-btn-ghost"/, 'Close stays secondary');

/* nothing removed: the line a player can leave, and the close, are both still there */
assert.match(html, /id="la-leave-btn"/, 'Leave a line is untouched');

console.log('1466 share: the row shares, the character is in the frame, and the card carries the share as its action');
