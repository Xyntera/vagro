/* #1463 a stamp that never reached the server says so once and is retried when the network is back.

   The stamp POST is the only thing that persists a stamp, and it pays 120 points - the biggest single reward of a first
   session. Its catch used to be a comment ("offline: the stamp still counts in the passport"), and the passport it named is
   session state written before the call. Measured on the rig with the POST failed at the transport
   (ops/rig/stamp-fail.mjs): no line on screen for the whole arrival, apiDown untouched, one stamp request for the run and no
   second one after the network came back, and the server answering `stamped:[] stampsEver:0` while the card read "In your
   passport".

   The property: a failed stamp is queued, said once, retried on a release that is a fact (a request that came back, or the
   online event) rather than a clock, bounded so a dead network cannot become a poll loop, and paid visibly when the retry lands.

   Structural, like tests/1382: claimStamp is bound to the DOM, the card and the account, so the honest unit is the shape of
   its branches, brace-matched with bodyOf. It fails on c2d255f4, where the catch holds nothing but a comment. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const claim = bodyOf(app, 'async function claimStamp(');
const apiBody = bodyOf(app, 'async function api(');
const retry = bodyOf(app, 'function retryPendingStamp(');

/* 1. THE CATCH DOES SOMETHING. The old one was a comment, which is what this whole file is about. */
const at = claim.indexOf('} catch (e) {');
assert.ok(at > 0, 'the stamp catch names its error, so it can tell a refusal from a dead network');
const net = claim.slice(at);
assert.match(net, /if \(e && e\.status\)/, 'a refusal with a status is told apart from a network failure');
assert.match(net, /state\._stampPending = nextPending\(pend\(\) \? pend\(\)\.tries : 0, city\)/, 'the failed stamp is queued through the one rule (public/stamp-retry.js), which bounds it at three attempts');
assert.match(net, /refuse\('Not saved - your stamp did not reach the server\./, 'the player is told, in the same "Not saved" words the collect path uses');
assert.match(net, /if \(shouldTell\(tries\)\) refuse\(/, 'and told once, not on every attempt');
/* the overwrite line above it also refuses, so the search starts after the guard: what this pins is that the guard reaches ITS refusal */
{ const g = net.indexOf('shouldTell(tries)');
  assert.ok(g > 0 && net.indexOf('refuse(', g) > g, 'the once-only guard is what reaches its refusal'); }
assert.match(net, /if \(other\) \{ const onm = \(LANDMARK_NAMES\[other\] \|\| other\); refuse\(/, 'and a second failed stamp in another city announces the one it replaced');
assert.ok(!/setTimeout|_collectHoldUntil/.test(net), 'no clock in the failure branch: a timer fires into the same dead network');
assert.ok(!/catch \{\s*\/\* offline: the stamp still counts in the passport \*\/\s*\}/.test(claim), 'the comment-only catch is gone');

/* 2. THE REFUSAL IS NOT RETRIED. The server answered, so repeating it would be asking it to change its mind. */
assert.match(net, /if \(e && e\.status\) \{ if \(pend\(\)\) state\._stampPending = null; return; \}/, 'a refusal clears the queue and returns');

/* 3. THE RETRY IS RELEASED BY A FACT, at the same two points the collect pause uses. */
assert.match(apiBody, /if \(state\._stampPending\) \{ try \{ retryPendingStamp\(\); \}/, 'a request that came back releases the stamp retry');
const online = app.slice(app.indexOf("window.addEventListener('online'"), app.indexOf("window.addEventListener('online'") + 1200);
assert.match(online, /retryPendingStamp\(\)/, 'the online event releases it too');
assert.ok(online.indexOf('state._collectPaused = false') < online.indexOf('retryPendingStamp()'), 'beside the collect pause release, not instead of it');

/* 4. THE RETRY CANNOT LOOP. Its own successful request comes back through api(), which would release it again. */
assert.match(retry, /if \(!p \|\| stampRetry \|\|/, 'the retry refuses to start while one is in flight');
assert.match(retry, /stampRetry = claimStamp\(p\.city\)\.finally\(/, 'the in-flight flag is the call itself');
assert.match(claim, /if \(pend\(\)\) state\._stampPending = null;/, 'the call that lands is what clears the queue');
assert.ok(claim.indexOf('if (pend()) state._stampPending = null;') < claim.indexOf('if (!r || !r.ok) return;'), 'cleared on any answer that came back, before the response is judged');

/* 5. THE POINTS ARE SHOWN WHEN THE RETRY LANDS, and the card may be gone by then. */
assert.match(claim, /if \(aw && card && !card\.hidden\)/, 'the card carries the award while it is up');
assert.match(claim, /else pushToast\('\+' \+ r\.awarded \+ ' points/, 'and the toast carries it when the card has closed');
assert.ok(claim.indexOf('Number(r.awarded) > 0') < claim.indexOf('pushToast('), 'the award is only shown when something was actually paid');

/* 6. THE FIRST ATTEMPT IS UNCHANGED: the award line, the passport flag and the nav marker still happen on success. */
assert.match(claim, /if \(r\.stampsEver === 1 && Number\(r\.awarded\) > 0 && !state\._remember\)/, 'the first-ever line is still armed from the server count');
assert.match(claim, /localMap\.clearStampedLandmark\(\)/, 'the nav marker is still cleared');

console.log('1463 stamp failure: says so once, retries on a fact, bounded, and pays visibly when the retry lands');
