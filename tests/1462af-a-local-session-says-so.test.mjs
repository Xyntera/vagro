/* #1462 A JOIN THAT NEVER REACHED THE SERVER MUST SAY SO.

   The join has an offline fallback: when the request fails the player is put into the world on a local account with no player id,
   `apiDown` set, and +15 points. That fallback is right - a player on a bad connection keeps the world rather than a dead card.

   What was wrong is that nothing told them. The offline banner follows `navigator.onLine`, which is still true when one request
   fails, so it stayed hidden. Measured on the rig with the join failed at the transport: the world started, the points were
   granted, and the page said nothing at all. A player who plays and then finds their progress gone learns that this game does not
   keep what it says it keeps.

   This pins the fallback branch showing the banner. The words are the ones the banner already carries - offline, reconnecting -
   because they are the honest ones: the session is not being saved, and saying "offline" implies that without saying the player's
   time was worthless. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the branch itself: the local account, the points, apiDown, and the banner */
const joinBody = bodyOf(app, 'async function join(');
assert.match(joinBody, /state\.account = \{ playerId: null, token: null, name, district, look \};/, 'the fallback still creates the local account');
assert.match(joinBody, /state\.apiDown = true;/, 'and still marks the api down');
const after = joinBody.slice(joinBody.indexOf('state.apiDown = true;'));
assert.match(after.slice(0, 900), /const nb = document\.getElementById\('net-banner'\); if \(nb\) nb\.hidden = false;/,
  'and shows the offline banner, so the player is told the session is not being saved');

/* the banner's own words, unchanged: this change shows the existing message rather than writing a new one */
assert.match(app, /bar\.textContent = 'You are offline\. Reconnecting\.\.\.'/, 'the banner still carries its own sentence');
/* AND THE CREATION ITSELF HONOURS apiDown. The banner is created inside startPresence, which the join path calls AFTER its catch,
   so the catch alone could not show it: the element did not exist yet and the creation hid it again. Measured on the rig after the
   first version of this fix shipped - apiDown true, banner still hidden. */
assert.match(app, /set\(navigator\.onLine === false \|\| state\.apiDown === true\);/,
  'the banner is shown at creation when the session is already local');

/* the world banner's "may not be saved" sentence belongs to the other surface and is untouched; the check that matters is that
   this change shows the existing banner rather than adding a second message for the same fact */
assert.match(app, /worldConnection\.hidden=!stale/, 'the world-connection banner keeps its own rule');

console.log('1462af local session: the offline banner is shown when the join falls back to a local account');
