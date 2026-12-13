/* #329 the return line took the daily-line slot while the collect step still had a gem to walk to: a player who had just
   picked one up read "Day 1. The spire remembers you." in the slot that should point at the next pickup, and the slot had no
   direction in it for the rest of the step. The return line is a sentence about the spire behind them; the collect step is the
   gem in front of them, so the step with a target wins the slot and the return line waits for it.
   This test fails on the build that shipped: _remember renders the line with no test for a live collect target. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.ok(app.includes('const collectHasTarget = () => { try { return missionStep() === \'collect\' && !!missionTarget(); } catch (e) { return false; } };'),
  'the collect step is checked for a live target before the slot is given away');
assert.ok(app.includes('if (state._remember && !collectHasTarget()) {'),
  'the return line renders only when the collect step has no target to point at');
/* and the wait must not eat the line: its clock starts when it is on screen, which cannot happen while it is held back */
assert.ok(app.includes("if (!state._remember.shownAt && getComputedStyle(el).display !== 'none') state._remember.shownAt = Date.now();"),
  'the twelve seconds still start when the line is actually on screen, so waiting for the collect step does not expire it');
/* falling through has to reach the collect line, not a blank slot */
assert.ok(app.includes("if (ms !== 'collect') { el.hidden = true; return; }"),
  'the block below the return line still renders the collect line, so the slot is never left empty');
console.log('return line yields: ok');
