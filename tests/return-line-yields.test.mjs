/* #329/#333 the return line yields the daily-line slot while the collect step has a target - but the wait has to be capped.
   missionTarget() returns the nearest alive pickup whenever one exists, so in any city with a pickup alive the collect step
   never ends: the line never got the slot, shownAt never started, the twelve seconds never ran and _remember stayed set, which
   also keeps the chip's stamped branch hidden. Measured and found by main's reviewer on the #321 build.
   This test fails on both builds: #320 has no guard at all, #321 has the guard with no cap. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the guard still exists: a live collect target does not lose the slot to a sentence about the past */
assert.ok(app.includes("const collectHasTarget = () => { try { return missionStep() === 'collect' && !!missionTarget(); } catch (e) { return false; } };"),
  'the collect step is checked for a live target');
/* the wait is capped, and the cap is measured from the first frame the guard held the line back */
assert.ok(app.includes("if (collectHasTarget()) { if (!state._remember.heldAt) state._remember.heldAt = Date.now(); } else state._remember.heldAt = 0;"),
  'the first frame the line is held back is recorded, and a collect step that ends clears it');
assert.ok(app.includes("const heldTooLong = !!(state._remember && state._remember.heldAt && (Date.now() - state._remember.heldAt) > 10000);"),
  'after ten seconds of waiting the line takes the slot anyway');
assert.ok(app.includes("if (state._remember && (!collectHasTarget() || heldTooLong)) {"),
  'and the guard is the OR of the two, so the line can never be starved');
/* the twelve seconds still run from when the line is actually on screen */
assert.ok(app.includes("if (!state._remember.shownAt) state._remember.shownAt = Date.now();"),
  'the twelve seconds start when the line first claims the slot (#336: a visible-frame clock never started while the pill was up)');
/* clearing on travel and on a panel is untouched */
assert.ok(app.includes("if (state._remember && state._remember.city && state._remember.city !== state.city) state._remember = null;"),
  'travel still ends it');
console.log('return line yields, capped: ok');
