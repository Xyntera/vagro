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
  assert.match(unhandled, /state\._collectPaused = true;/, 'and the frame loop cannot re-collect it immediately (#1382/#1391)');
  assert.ok(!/else if \(st !== 429\) state\.apiDown = true;/.test(app), 'the old silent one-liner is gone');
});

test('the gem comes back on a delay, so one refusal cannot become one per frame', () => {
  /* #1470a MEASURED, AND THIS IS THE ASSERTION THAT KEEPS IT FROM COMING BACK. The pause above does not bound the retries: it is
     released by any successful request (#1391) and on a 500 the resync that follows the refusal succeeds, so the gem restored on
     the next frame is collected on the next frame. On the build that restored it immediately the probe counted 45 and then 54
     refused collects in twelve seconds. A delay is what bounds it, and the count itself is asserted in the probe
     (ops/rig/collect-refused.mjs, `attempts per refused collect stayed small`), because only a browser can count requests. */
  const at = app.indexOf('else if (st !== 429) {');
  const end = app.indexOf('const okSync = await resyncPoints();', at);
  const unhandled = app.slice(at, end);
  canary(unhandled.length, 100, 'the unhandled-status branch');
  const timerAt = unhandled.indexOf('setTimeout(');
  const restoreAt = unhandled.indexOf('restorePickup(p)');
  assert.ok(timerAt > 0, 'the restore is scheduled, not immediate');
  assert.ok(restoreAt > timerAt, 'the first restore in this branch is inside the timer: timer at ' + timerAt + ', restore at ' + restoreAt);
  const k = app.match(/const COLLECT_RESTORE_MS = (\d+);/);
  assert.ok(k, 'the delay is a named constant, not a literal in the call');
  assert.ok(Number(k[1]) >= 2000, 'and it is long enough to bound the retries, not a token pause: ' + k[1] + ' ms');
  /* the timer can outlive what it was restoring for: a different account, a different city, or a pickup list a later sync replaced */
  assert.match(unhandled, /account !== state\.account/, 'the timer checks the account is still the same one');
  assert.match(unhandled, /gen !== state\._cityGen/, 'and that the player is still in the city the gem belongs to');
  assert.match(unhandled, /pickups\.indexOf\(p\) < 0/, 'and that the object is still in the world, so no invisible gem is made alive');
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
  assert.match(app, /refuse\('Not saved - you are offline\. Try again when you are back\.', 'collect', true\);/, 'and the offline words are unchanged');
  assert.match(app, /restorePickup\(p\);/, 'the offline branch uses the same restore');
});
