/* #1407 the collect line read "Collect X Layer shard 2/5" where the 2 counted every pickup of any type - a true-looking number
   beside a noun that did not own it, the same shape as the gem at spawn and the passport's email. The noun is now named only
   while the count is zero (where knowing what to look for is the whole problem, #581) and the generic noun takes over from the
   first item on, because the fraction counts all of them.

   The property: whatever noun the line shows, the number under it counts that noun. Fails on the tree before it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const line = bodyOf(app, 'function syncDailyLine(');

test('the collect branch was actually read', () => {
  canary(line.length, 2000, 'syncDailyLine body');
});

test('the named type is gated on a zero count', () => {
  assert.match(line, /\(have === 0 && near && near\.type\) \? 'Collect ' \+ itemLabel\(near\.type\)/, 'the type is no longer gated on have === 0');
});

test('the fallback noun is what the fraction counts', () => {
  assert.match(line, /: 'Collect items'/, 'the generic noun is gone, so a named type is back beside a number that counts other types');
  assert.ok(!/cg \? cg\[1\] : 'Collect 5 items'/.test(line), 'the goal label is back as the fallback noun');
});

test('the goal itself still counts every pickup', () => {
  /* the copy was the bug, not the counter: if this ever changes, the noun rule has to be re-read with it */
  assert.match(line, /Math\.min\(goalState\(\)\.n\.collect \|\| 0, cg \? cg\[2\] : 5\)/, 'the count source moved');
});
