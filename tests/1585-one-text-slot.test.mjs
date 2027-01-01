/* #1585 ONE TEXT SLOT, NOT TWO STACKED BARS.

   #1099 gave the screen a single text slot. The mission card respects it; the landmark chip did not. On the hub a player saw
   "Walk to X Layer" in a dark pill directly above "Next: Stamp a landmark · 2 m · 4 left today" in a dark card - two bars with one
   message, which is the thing he asked us to stop doing, and main defended it in a frame review until the frame showed it.

   The rule: while the mission card is up, the landmark chip does not draw. The card carries the instruction; when the card is
   dismissed the chip returns on the next frame. This pins the rule and the fact that it lives at the END of the chip's writers, so a
   later branch cannot re-show the chip after the rule has run. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const lines = src.split('\n');

assert.match(src, /state\._nextThingUp = true;/, 'the card marks itself up on the flag the rule reads');
const guard = lines.findIndex(l => l.includes('if (state._nextThingUp) lh.hidden = true;'));
assert.ok(guard > 0, 'the landmark chip is suppressed while the mission card is up');

/* it must sit after every writer of the chip in the landmark block: a guard placed before a branch that sets hidden=false is a guard
   that the last branch wins against, which is how this defect survived the first time */
const blockStart = lines.findIndex(l => l.includes("const lh = $('landmark-hint'), lht = $('landmark-hint-text')"));
assert.ok(blockStart > 0 && blockStart < guard, 'the rule lives inside the landmark chip block, after its writers');
const between = lines.slice(blockStart, guard).filter(l => /lh\.hidden\s*=\s*false/.test(l));
assert.ok(between.length > 0, 'and the block it guards really does have branches that show the chip');
/* AND IT MUST NOT SIT BEHIND A `continue`. The first version of this rule was placed at the end of the pickup loop, after a condition
   that `continue`s for every pickup, so it never ran - and a live take showed the chip still stacked over the card while this file
   was green. A rule inside a loop body is a rule that runs only when the loop reaches it. */
assert.ok(!lines.slice(blockStart, guard).some(l => /^\s*continue;/.test(l)), 'no `continue` sits between the chip writers and the rule');

console.log('1585 one text slot: ok');
