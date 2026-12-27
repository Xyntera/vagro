/* #1400 a test that reads a function reads the function.

   Three times tonight a test guessed a function's length with `slice(at, at + N)`. Two false-passed - the window ended before
   its target, so the assertion ran on a block that did not contain it, and nothing could see that - and one false-failed when
   an honest change pushed the target past the window. The window size was never the property; the function was.

   This pins the shared reader and the two rules that go with it: a needle that is not there throws rather than returning
   nothing, and a sweep must fail when it finds nothing. It also ratchets the hand-rolled copies, so a new test uses the helper
   instead of writing the loop again. Fails on cd2dc5c, where the helper does not exist. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { bodyOf, bodyAt, canary } from './support/read-source.mjs';

const src = 'function a(){ if(x){y()} } function b(){ z() }';
assert.equal(bodyOf(src, 'function a()'), '{ if(x){y()} }', 'a nested block does not end the body early');
assert.equal(bodyOf(src, 'function b()'), '{ z() }', 'and the next function is its own body');
assert.equal(bodyAt(src, src.indexOf('if(x)')), '{y()}', 'bodyAt reads the block at an index');

/* the length of the body is not an input: a function padded out still returns its last line */
const padded = 'function c(){' + ' /* ' + 'x'.repeat(5000) + ' */ ' + 'tail(); }';
assert.match(bodyOf(padded, 'function c()'), /tail\(\); \}$/, 'a long body is returned whole, not cut at a guessed length');

/* a needle that is not there throws instead of handing back a window of nothing */
assert.throws(() => bodyOf(src, 'function missing()'), /found: function missing/, 'a missing needle throws');
assert.throws(() => bodyAt('function d(){ unterminated', 0), /unterminated/, 'an unterminated block throws');

/* a sweep that found nothing is red */
assert.equal(canary(4, 3, 'sweep'), 4, 'a sweep with results passes and returns the count');
assert.throws(() => canary(0, 3, 'sweep'), /sweep: expected at least 3, found 0/, 'an empty sweep fails');

/* the ratchet: hand-rolled brace-match loops in the suite may only go down. #1400 converted four; speedo, dust-puffs,
   swim-stroke and boat-wake are the second batch (29 -> 25), each one carrying the same private fnBody loop with the same
   unbalanced-braces throw; the rest are a batch at a time, and a new test should call the helper instead of copying the loop. */
const files = readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.mjs'));
const SELF = '1400-read-a-function-not-a-window.test.mjs'; /* not this file: its own scan text would match */
/* #1409 the detector was the literal string "let depth = 0", so the same loop with the counter called d was invisible - a
   list of names one level down, inside the thing built to stop the list of names.
   What this covers, exactly: the literal, and the shape `x[i] === '{'` together with `x[i] === '}'`. What it does NOT cover:
   `==` instead of `===`, charAt/charCodeAt comparisons, or includes('{'). A copy written any of those ways is invisible to the
   sweep - which is why the floor below matters more than the pattern: an empty or shrunken result goes red instead of passing.
   The ceiling moved 28 to 29 in this commit, and that is not a regression: the same 29 files are counted, and the old literal
   could not see one of them. "Only goes down" is true from here. */
const braceWalk = (t) => /let depth = 0/.test(t)
  || (/===\s*'\{'/.test(t) && /===\s*'\}'/.test(t) && /\[\w+\]\s*===/.test(t));
/* and the other half of the same debt: a function read by a guessed length. The helper exists so this number only goes down. */
const numericWindow = (t) => /\.slice\([A-Za-z_$][\w$]*,\s*[A-Za-z_$][\w$]*\s*\+\s*\d{2,}/.test(t);
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const handRolled = files.filter(f => f !== SELF && braceWalk(read(f)));
const windows = files.filter(f => f !== SELF && numericWindow(read(f)));
canary(files.length, 100, 'the suite was read');
canary(handRolled.length, 1, 'hand-rolled brace matches found'); /* a detector that finds nothing passes for the wrong reason */
canary(windows.length, 1, 'numeric windows found');
assert.ok(handRolled.length <= 25, 'no new hand-rolled brace match: found ' + handRolled.length + ' - ' + handRolled.join(', '));
assert.ok(windows.length <= 39, 'no new guessed-length read: found ' + windows.length + ' - ' + windows.join(', '));

console.log('1400 read a function: one reader, a missing needle throws, an empty sweep is red, no new hand-rolled copies');
