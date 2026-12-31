/* #1347 the refusal cue was wired by hand at eleven sites, and that is how two refusals ended up silent and how the same
   one-line cue got written out eleven times. A class held together by remembering is not a class.

   #1352 moved the class to where it belongs - a kind on the toast - so this file now guards the helper's delegation rather
   than the whole class: refuse() must hand the kind through, and sfxNo must still be called from one place. The word-list scan
   below is the backstop for refusals written as a bare pushToast with no kind; it is a heuristic and it says so. Fails on
   1346, where sfxNo was called at eleven separate sites and twenty failure lines played nothing. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* one call site for the cue, and it is the helper */
const calls = [...app.matchAll(/sfxNo\(\)/g)];
assert.equal(calls.length, 2, 'the definition and the helper call, nothing else');
const helperAt = app.indexOf('function refuse(');
assert.ok(helperAt > 0, 'the helper exists');
const helper = app.slice(helperAt, app.indexOf('\n', helperAt));
/* #1540 the refusal is never decorative, so the helper passes false where it used to pass the caller's `deco` through. The
   property this line guards is unchanged - the line is shown and labelled a refusal - so the assertion follows the expression. */
assert.ok(/pushToast\(spoken\(text\), key, false, 'refusal'\)/.test(helper), 'it shows the line, always visible, and labels it as a refusal');

/* the helper is actually used, and by more than the handful of sites that were already cued */
const uses = [...app.matchAll(/refuse\(/g)].length - 1;
assert.ok(uses >= 20, 'refusals go through the helper: ' + uses);

/* the failure lines that used to be silent now refuse, checked by the words rather than a list of line numbers */
/* A WORD LIST, NOT A PROOF. It cannot see a refusal that arrives as a variable (cancelTaxi's eight messages), and it cannot
   tell an empty state from a refusal: "Nobody has walked in here yet" was swept in here by its words in #1347 and had to be
   taken back out in #1350 because the player was being told a true fact, not refused. Treat a pass here as "the failures that
   are worded this way are cued", never as "the class is closed". #1351 replaces the vocabulary with a kind on the toast. */
/* #1398 the scan stays, and the reason is one line: since #1352 the cue follows the kind, and a refusal written as a bare
   pushToast with no kind is still silent - that is exactly what the taxi Accept was until #1390. The kind covers refusals
   that go through refuse(); this covers the ones that do not. */
const failureWords = /Could not |Climb out of|Land first|expired|too low|dry ground|is not in a car|Walk closer|Park your own|unavailable/;
const offenders = [];
let examined = 0, toasts = 0;
for (const m of app.matchAll(/pushToast\(/g)) {
  toasts++;
  const nl = app.indexOf('\n', m.index);
  const line = app.slice(m.index, nl === -1 ? app.length : nl);
  if (!failureWords.test(line)) continue;
  examined++;
  if (/refuse\(/.test(line)) continue;
  /* a line that describes a success or a neutral state is not a refusal */
  if (/You joined |Look saved|Badge earned|met every little traveler/.test(line)) continue;
  offenders.push(line.trim().slice(0, 90));
}
assert.deepEqual(offenders, [], 'no failure line is left silent: ' + JSON.stringify(offenders, null, 1));
/* #1398 the canary #1395 taught: a scan that finds nothing passes on emptiness, and an empty scan is the one result that
   cannot be trusted. If pushToast is renamed or the wording changes, this goes red instead of quietly guaranteeing nothing. */
assert.ok(toasts >= 10, 'the scan saw the pushToast call sites, found ' + toasts);
assert.ok(examined >= 1, 'and at least one line still reads as a failure, found ' + examined);
