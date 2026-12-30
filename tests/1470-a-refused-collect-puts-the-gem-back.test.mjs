/* #1470 A COLLECT THE CLIENT HAS NO SENTENCE FOR STILL COST THE PLAYER A GEM.

   The collect catch in public/app.js handles four endings: 410 (recovery panel), 429 (pause panel), 409 (the server's own sentence,
   #1424ze) and no status at all (offline: the item goes back and the player is told, #1382). Everything else - a 400 "position
   required", a 404, a 500 - fell to `else if (st !== 429) state.apiDown = true;` and then the resync. Three things followed from
   that one line: the gem stayed removed from the world even though the server had consumed nothing, nothing on screen said why, and
   the optimistic praise already shown for it was never corrected.

   MEASURED ON PRODUCTION BEFORE THE FIX, with ops/rig/collect-refused.mjs answering the collect with a real status and letting the
   resync through (RIG_RESYNC_FAIL=0, so the refusal is measured on its own rather than together with a dead network):

     500: RESULT status=500 refused=1 resyncPassed=2 told=false gemBack=false, gem back 0 of 12 samples
     400: RESULT status=400 refused=1 resyncPassed=2 told=false gemBack=false, gem back 0 of 12 samples
     control (RIG_COLLECT_STATUS=0, a real collect): NO DEFECT, the collect paid 15 -> 20

   The control is the part that makes the two readings mean something: the same judge says NO DEFECT on a run where nothing is
   refused, so "DEFECT CONFIRMED" is a fact about the code rather than about the judge. Re-run either reading with:

     RIG_COLLECT_STATUS=500 RIG_RESYNC_FAIL=0 node ops/rig/collect-refused.mjs

   THIS TEST IS THE GUARD ON THE BRANCH, not on the 500. A status-specific fix would leave 400 and 404 where they were, and those
   are the two the client is most likely to meet: a 400 is the route refusing a body it cannot read, a 404 a player row that is not
   there. So what is pinned here is the shape - one restore function, every unhandled status reaching it, and a sentence for the
   player that names no status code. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the pickup restore has one definition, so a branch cannot quietly do half of it', () => {
  const restore = bodyOf(app, 'function restorePickup(p) {');
  canary(restore.length, 100, 'restorePickup body');
  assert.match(restore, /p\.alive = true;/, 'the pickup is alive again');
  assert.match(restore, /p\.model\.visible = true;/, 'and its model is on screen');
  assert.match(restore, /p\.label\.el\.style\.display = 'block'/, 'and its label is back');
  /* THE PROPERTY IS ABOUT THE COLLECT CATCH, not the whole file: `syncPickups`/`recoverCollecting` have their own respawn line
     (public/app.js:2587), written before this function existed and with an unguarded label, and folding it in would change a path
     this fix does not touch. What must not happen is a catch branch doing half a restore of its own. */
  const from = app.indexOf('if (st === 410) {');
  const to = app.indexOf('const okSync = await resyncPoints();', from);
  canary(from, 0, 'the collect catch');
  canary(to, from, 'its end');
  const catchBody = app.slice(from, to);
  assert.equal((catchBody.match(/p\.model\.visible = true;/g) || []).length, 0, 'no branch in the collect catch restores the pickup inline: every one goes through restorePickup');
  assert.equal((catchBody.match(/restorePickup\(p\);/g) || []).length, 2, 'both refusal branches that do not consume the item call it (offline, and a status with no sentence): ' + (catchBody.match(/restorePickup\(p\);/g) || []).length);
});

test('a status the client has no branch for puts the gem back and says so', () => {
  /* the unhandled-status branch, bounded by the two lines that cannot move: its own first line, and the resync that follows the
     whole if/else chain. A fixed-width slice was the first version of this test and it drifted into the wrong function. */
  const at = app.indexOf('else if (st !== 429) {');
  canary(at, 0, 'the unhandled-status branch');
  const end = app.indexOf('const okSync = await resyncPoints();', at);
  canary(end, at, 'the end of the status chain');
  const unhandled = app.slice(at, end);
  canary(unhandled.length, 100, 'the unhandled-status branch');
  assert.match(unhandled, /restorePickup\(p\);/, 'the gem goes back in the world');
  assert.match(unhandled, /refuse\('[^']*'/, 'and the player is told once, in words');
  assert.match(unhandled, /state\._collectHoldUntil = Date\.now\(\) \+ COLLECT_RESTORE_MS;/, 'and the frame loop cannot re-collect it immediately (#1470a: the hold, not _collectPaused, which a successful request releases)');
  assert.ok(!/else if \(st !== 429\) state\.apiDown = true;/.test(app), 'the old silent one-liner is gone');
});

test('the gem comes back at once and the frame loop is held off it, so one refusal cannot become one per frame', () => {
  /* #1470a MEASURED, AND THIS IS THE ASSERTION THAT KEEPS IT FROM COMING BACK. Restoring the gem with nothing holding the frame
     loop meant the loop collected it again on the next frame: on the build that did that the probe counted 45, then 54, refused
     collects in twelve seconds, against one before the fix. A delay alone did not fix it either - the gem was restored and eaten
     inside the same frame, so it was never on screen at a 1 s sample. The hold is what does it, and it is the tree's own: the
     collect guard already skips while `Date.now() < state._collectHoldUntil` (set after travel). The count itself is asserted in
     the probe (ops/rig/collect-refused.mjs, `attempts per refused collect stayed small`), because only a browser can count
     requests; this test holds the mechanism the count depends on. */
  const at = app.indexOf('else if (st !== 429) {');
  const end = app.indexOf('const okSync = await resyncPoints();', at);
  const unhandled = app.slice(at, end);
  canary(unhandled.length, 100, 'the unhandled-status branch');
  assert.match(unhandled, /state\._collectHoldUntil = Date\.now\(\) \+ COLLECT_RESTORE_MS;/, 'the loop is held off the gem it just got back');
  assert.match(unhandled, /restorePickup\(p\);/, 'and the gem is on screen immediately, not after a timer');
  const k = app.match(/const COLLECT_RESTORE_MS = (\d+);/);
  assert.ok(k, 'the hold is a named constant, not a literal in the call');
  assert.ok(Number(k[1]) >= 2000, 'and it is long enough to bound the retries, not a token pause: ' + k[1] + ' ms');
  /* the mechanism only works because the loop honours it; a hold nobody reads is a number in a state object */
  assert.match(app, /Date\.now\(\) < \(state\._collectHoldUntil \|\| 0\)/, 'the collect guard still consults the hold');
  /* and it must not be `_collectPaused`: that is released by any successful request (#1391), which on a 500 is the resync that
     follows this very refusal, so it bounds nothing on this path. */
  assert.ok(!/state\._collectPaused = true;/.test(unhandled), 'the branch does not rely on the flag a successful request releases');
});

test('the offline branch holds the loop too, because its pause is released by the next successful request', () => {
  /* #1473 MEASURED: a collect whose REPLY is dropped reached the server, so the resync that follows succeeds, a successful request
     releases _collectPaused (#1391), and the restored gem is collected again on the next frame - 86 attempts in twelve seconds on a
     route that was answering fine. The pause was never the thing holding the loop on this path; the hold is. */
  const at = app.indexOf('else if (!st) {');
  canary(at, 0, 'the offline branch');
  const end = app.indexOf('else if (st !== 429)', at);
  canary(end, at, 'the end of the offline branch');
  const branch = app.slice(at, end);
  assert.match(branch, /state\._collectPaused = true;/, 'the pause is still set (it covers the genuinely offline case)');
  assert.match(branch, /state\._collectHoldUntil = Date\.now\(\) \+ COLLECT_RESTORE_MS;/, 'and so is the hold the frame loop reads');
});

test('the sentence is the player\'s, not the operator\'s', () => {
  const m = app.match(/refuse\('(Not saved - that one did not go through[^']*)'/);
  assert.ok(m, 'the refusal sentence exists');
  assert.ok(!/\b[45]\d\d\b/.test(m[1]), 'it names no status code: ' + m[1]);
  assert.ok(!/error|exception|json|fetch|api/i.test(m[1]), 'and no machinery: ' + m[1]);
  assert.ok(m[1].length <= 70, 'it is one short line a player reads on a phone: ' + m[1].length);
});

test('the endings that already worked are still there', () => {
  assert.match(app, /if \(st === 410\) \{/, '410 still recovers');
  assert.match(app, /st===429\)\s*pauseCollectingRate\(\)/, '429 still pauses with its panel');
  assert.match(app, /else if \(!st\) \{/, 'no status is still the offline branch');
  /* #1540 the refusal helper no longer takes a decoration flag: the words are unchanged, the third argument is gone */
  assert.match(app, /refuse\('Not saved - you are offline\. Try again when you are back\.', 'collect'\);/, 'and the offline words are unchanged');
  assert.match(app, /restorePickup\(p\);/, 'the offline branch uses the same restore');
});
