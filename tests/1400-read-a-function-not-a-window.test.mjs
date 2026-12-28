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
/* #1465c WIDENED FROM THE LITERAL TO THE SHAPE. The old rule was `slice(X, X + <2+ digits>)` - one spelling of one call. In one
   night five tests used a positional window; this rule saw four of the spellings and none of these: `app.slice(loopAt - 1400,
   loopAt + 900)`, `cities.slice(at - 700, at + 220)`, `code.slice(ack - 200, ack + 400)` - a centred window, a slice with a
   subtracted base, a window whose length is a variable. Same defect, different spelling.

   What it reads now: any slice/substring/substr whose end is the same base plus or minus a length, or whose start is a base
   offset, with any constant of 20 or more, or a variable length. Two exclusions, both earned: `+ 1` and other small constants are
   a brace walk's own block end (`code.slice(open, i + 1)`), not a guessed window; and comments are stripped first, because a
   comment that DESCRIBES the old code is not the old code (tests/1424g hit exactly that).

   The ceiling moves 39 -> 46 in this commit and that is the detector getting wider, not the debt growing: the same files are
   counted and eight of them were invisible before. "Only goes down" is true from here. */
const stripComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const WINDOW_CALL = /\.(?:slice|substring|substr)\(\s*[A-Za-z_$][\w$]*\s*[+-]\s*(\d+)\s*,\s*[A-Za-z_$][\w$]*\s*[+-]\s*(\d+)\s*\)|\.(?:slice|substring|substr)\(\s*[A-Za-z_$][\w$]*\s*,\s*[A-Za-z_$][\w$]*\s*[+-]\s*(\d+)\s*\)|\.(?:slice|substring|substr)\(\s*[A-Za-z_$][\w$]*\s*,\s*[A-Za-z_$][\w$]*\s*[+-]\s*[A-Za-z_$][\w$]*\s*\)/g;
const numericWindow = (t) => {
  for (const m of stripComments(t).matchAll(WINDOW_CALL)) {
    const nums = m.slice(1).filter(Boolean).map(Number);
    if (!nums.length || nums.some(n => n >= 20)) return true;
  }
  return false;
};
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const handRolled = files.filter(f => f !== SELF && braceWalk(read(f)));
const windows = files.filter(f => f !== SELF && numericWindow(read(f)));
canary(files.length, 100, 'the suite was read');
canary(handRolled.length, 1, 'hand-rolled brace matches found'); /* a detector that finds nothing passes for the wrong reason */
canary(windows.length, 1, 'numeric windows found');
assert.ok(handRolled.length <= 25, 'no new hand-rolled brace match: found ' + handRolled.length + ' - ' + handRolled.join(', '));
assert.ok(windows.length <= 46, 'no new guessed-length read: found ' + windows.length + ' - ' + windows.join(', '));

/* THE LINT IS TESTED, not just trusted: the shapes it must catch and the three it must not, as fixtures. */
{
  const must = ['app.slice(at, at + 300)', 'app.slice(at - 400, at + 2400)', 'app.slice(loopAt - 1400, loopAt + 900)',
    'cities.slice(at - 700, at + 220)', 'code.slice(ack - 200, ack + 400)', 'sync.slice(guardAt, guardAt + 120)', 'app.slice(at, at + len)'];
  const mustNot = ['code.slice(open, i + 1)', 'rows.slice(0, 20)', 'app.slice(0, 4)'];
  for (const f of must) assert.equal(numericWindow(f), true, 'the lint must catch: ' + f);
  for (const f of mustNot) assert.equal(numericWindow(f), false, 'the lint must not catch: ' + f);
  assert.equal(numericWindow('/* old code was app.slice(at, at + 400) */ const x = 1;'), false, 'a comment describing the old code is not the old code');
}

console.log('1400 read a function: one reader, a missing needle throws, an empty sweep is red, no new hand-rolled copies');
