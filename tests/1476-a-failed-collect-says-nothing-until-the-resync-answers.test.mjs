/* #1476 A COLLECT THAT LOST ITS ANSWER IS NOT A COLLECT THAT FAILED, AND THE CLIENT USED TO SAY IT WAS.

   The no-status branch of the collect catch fires when the reply never came back. That is one fact: the request went out and the
   answer did not. It is not "not saved" - measured on production with the reply dropped at the transport, the resync that followed
   returned the server's higher total, so the server HAD paid - and it is not "saved" either, because the same branch fires when the
   request never left.

   The old branch asserted the loss before anything had checked. What is pinned here is the ORDER, because the order is the fix: the
   branch restores the gem and holds the loop, and says nothing; the resync below it is what carries the outcome, and the words
   follow from it:

     resync ok, server paid      -> no sentence at all (the score is already right)
     resync ok, server did not   -> "Not saved - that one did not go through. Try again in a moment."
     resync failed               -> "Could not confirm that one. Try again in a moment." (the gem is back, so a retry is safe)

   The sentence that remains for the offline guard is the one that is true there and only there: when `navigator.onLine` is false no
   request is made at all, so nothing was saved. That is why this test counts it rather than deleting it.

   WHY THIS IS CORRECT AND NOT MERELY DIFFERENT: the client now says nothing until the resync answers, so every sentence it does say
   is one it can support. The one place "not saved" survives is the guard where no request is made at all, and this file counts it
   there rather than trusting that nobody will add it back to a branch that did send.

   MEASURED ON PRODUCTION BEFORE THIS FIX, dropped reply plus a failed resync (`RIG_COLLECT_FAIL=response`, resync failing by
   default): the player was told "Not saved - you are offline", the score went 15 -> 20 -> 15 (the optimistic credit added and then
   taken back by the #1463b subtraction, which DOES run on this branch), and the gem was back in 12 of 12 samples. So the gem and the
   number were handled; the sentence was the part that asserted something nobody had checked. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const collect = bodyOf(app, 'async function onCollect(p) {');
const OFFLINE = "'Not saved - you are offline. Try again when you are back.'";
const UNKNOWN = "'Could not confirm that one. Try again in a moment.'";
const NOT_THROUGH = "'Not saved - that one did not go through. Try again in a moment.'";

test('the no-status branch restores, holds and says nothing about the outcome', () => {
  canary(collect.length, 4000, 'onCollect body');
  const at = collect.indexOf('else if (!st) {');
  assert.ok(at > 0, 'the no-status branch is still there and still found by its own guard');
  const after = collect.indexOf('else if (st !== 429) {', at);
  assert.ok(after > at, 'the branch that follows it is found, so the slice below is the branch and not the file');
  const branch = collect.slice(at, after);
  canary(branch.length, 400, 'the no-status branch');
  assert.match(branch, /restorePickup\(p\)/, 'the gem goes back on screen');
  assert.match(branch, /state\._collectHoldUntil = Date\.now\(\) \+ COLLECT_RESTORE_MS/, 'and the frame loop is held off it');
  assert.match(branch, /state\._collectUnconfirmed = \{ seq: collectSeq, before: prePoints, points: /, 'and the outcome is left unanswered, with what the counter read before');
  assert.doesNotMatch(branch, /refuse\(/, 'NOT ONE SENTENCE about the outcome is said here, because nothing here knows it');
});

test('the words come after the resync, and each one is the sentence its case earns', () => {
  const sync = collect.indexOf('const okSync = await resyncPoints()');
  assert.ok(sync > 0, 'the resync is still the thing that answers');
  const u = collect.indexOf('state._collectUnconfirmed;', sync);
  assert.ok(u > sync, 'the unconfirmed outcome is resolved AFTER the resync, not before it');
  const block = bodyOf(app, '{ const u = state._collectUnconfirmed;');
  canary(block.length, 300, 'the resolution block');
  assert.match(block, /if \(!okSync\) refuse\('Could not confirm that one\. Try again in a moment\.', 'collect', true\)/, 'a failed read says the outcome is unknown, and nothing stronger');
  assert.match(block, /const paid = u\.points == null \? state\.points > u\.before : state\.points >= u\.before \+ u\.points;/, 'whether the server paid is read from the server total against what the counter held before the collect');
  assert.match(block, /if \(!paid\) refuse\('Not saved - that one did not go through\. Try again in a moment\.', 'collect', true\)/, 'and a server total that does not include it is the only case that says it did not go through');
  /* the third case is the absence of a call, so it is pinned by position: nothing is said when paid, and the block has exactly two
     refuse sites - one for the failed read, one for the server that did not pay. A third would be a sentence with no evidence. */
  assert.equal((block.match(/refuse\(/g) || []).length, 2, 'exactly two sentences: unknown, and not through. Paid says nothing');
});

test('the offline sentence survives only where it is true: the guard that never sends', () => {
  const all = app.split(OFFLINE).length - 1;
  assert.equal(all, 1, 'the sentence appears exactly once in the app, so it cannot creep back onto a branch that did send');
  const guard = bodyOf(app, 'async function onCollect(p) {');
  const g = guard.indexOf('navigator.onLine === false');
  const at = guard.indexOf(OFFLINE);
  assert.ok(g > 0 && at > g, 'and it is inside the offline guard, where no request is made and nothing can have been saved');
  const between = guard.slice(g, at);
  assert.ok(!/await api\(/.test(between), 'the guard reaches it without a request in between, which is what makes "not saved" true there');
});
