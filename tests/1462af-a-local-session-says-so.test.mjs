/* #1462 A JOIN THAT NEVER REACHED THE SERVER MUST SAY SO - AND THE NOTICE MUST BE ABLE TO GO AWAY.

   The join has an offline fallback: when the request fails the player is put into the world on a local account with no player id,
   `apiDown` set, and +15 points. That fallback is right - a player on a bad connection keeps the world rather than a dead card.
   What was wrong is that nothing told them: the offline banner follows `navigator.onLine`, which is still true when one request
   fails. Measured on the rig with the join failed at the transport: the world started, the points were granted, the page said
   nothing.

   THE FIRST VERSION OF THIS TEST MATCHED A STRING ACROSS THE WHOLE FILE, and it was decoration: the same condition appears at two
   call sites, so removing either clause from either one stayed green. Every assertion here is anchored to the function that owns
   the behaviour, and each one was checked by deleting the line it protects. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const joinBody = bodyOf(app, 'async function join(');
const presence = bodyOf(app, 'function startPresence(');
const poll = bodyOf(app, 'async function pollWorld(');

/* the fallback itself */
assert.match(joinBody, /state\.account = \{ playerId: null, token: null, name, district, look \};/, 'the fallback still creates the local account');
assert.match(joinBody, /state\.apiDown = true;/, 'and still marks the api down');

/* THE CREATION, inside startPresence, carries both clauses. This is the one that matters: the banner is created here, and the
   join path calls startPresence AFTER its catch, so a catch-only fix cannot work - measured on the rig, apiDown true and the
   banner still hidden. */
assert.match(presence, /set\(navigator\.onLine === false \|\| state\.apiDown === true\);$/m,
  'the banner is shown at creation when the session is already local');
assert.ok(!/set\(navigator\.onLine === false\);/.test(presence), 'and no call site in startPresence can drop the apiDown clause');

/* THE CATCH DOES NOT NEED TO SHOW IT, and this assertion used to say it did - with the same wrong reason the source carried: a
   "second join in the same page" that no path can produce. `recoverStaleSession` posts its own /join and never calls this
   function; a refusal returns at the top of the catch; and after a join the stage is `play`, with the only `setStage('onboard')`
   in boot. The creation below already covers the one join that reaches the catch, because `join()` calls `startPresence()`
   after it and that ends with `set(navigator.onLine === false || state.apiDown === true)` - and this branch sets `apiDown`
   before it runs. Deleted from the source; the mechanism is asserted instead. */
assert.ok(!/const nb = document\.getElementById\('net-banner'\); if \(nb\) nb\.hidden = false;/.test(joinBody),
  'the catch does not carry a second banner line for a path that cannot happen');
assert.match(joinBody, /setStage\('play'\);\s*\n\s*startPresence\(\);/, 'it calls startPresence after the catch, which is what shows the banner');

/* THE RETURN PATH: the banner has to be able to go away, or it is a permanent accusation. */
assert.match(presence, /addEventListener\('online', \(\) => \{ set\(false\); state\.apiDown = false;/, 'coming back online clears the banner and the flag');
assert.match(presence, /if \(!document\.hidden\) \{ set\(navigator\.onLine === false \|\| state\.apiDown === true\); pollWorld\(\); \}/,
  'and returning to the tab re-evaluates both clauses rather than only the network');
assert.match(poll, /getElementById\('net-banner'\)\s*;\s*if\s*\(\s*nb\s*&&\s*!nb\.hidden\s*\)\s*nb\.hidden\s*=\s*true/,
  'a successful world snapshot hides it too');

/* the words are the banner's own: this change shows the existing message rather than writing a new one */
assert.match(presence, /bar\.textContent = 'You are offline\. Reconnecting\.\.\.'/, 'the banner still carries its own sentence');

/* AND THE LIMIT OF THOSE WORDS, stated in the file rather than left for the next reader to discover: in the join-fallback case
   the account has no token, so ping() returns at its guard and apiDown never clears on its own - the banner says "reconnecting"
   while nothing will reconnect without a reload. */
assert.match(joinBody, /promise more than the code keeps[\s\S]*nothing clears apiDown without a reload/,
  'and the source says plainly that the words promise more than this path keeps: nothing reconnects without a reload');

console.log('1462af local session: the banner is shown at creation, cleared on recovery, and the file states what the words promise');
