/* #318 a phone with Hints turned on got a bare distance after the first collect: the chip's phone rule tested for a "Stamp · "
   prefix, and with hints on the text is the long hints line, so the test failed and the chip rendered "17 m" with no words.
   The chip now records whether its text is an instruction where the text is chosen, and the rule reads that. This test fails
   on the build that shipped: the prefix test is the only signal and there is no flag. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

/* the decision is made where the text is chosen, and covers every case that carries words */
/* #1510 the flag is now computed where it is used, and the phone-instruction case is the one that hides the chip instead */
assert.ok(app.includes("setChip(t, !!discovery.hudHint || hintsOn);"), 'the instruction flag still covers hints and a discovery hint');
assert.ok(app.includes("const phoneInstr = phoneHud && !state._remember;"), 'on a phone the chip is the instruction, Hints or not');
/* #1424k the phone line lost the place name: "Stamp - 9 m" is the action and the distance, and the card names the goal. */
assert.ok(app.includes("const t = discovery.hudHint || (hintsOn ? hintsLine : plainLine);"), 'and the text is built only in the branch that renders it');
assert.ok(app.includes("const setChip = (t, instr) => { if (!lht) return; if (lht.textContent !== t) lht.textContent = t; const f = instr ? '1' : ''; if (lht.dataset.instr !== f) lht.dataset.instr = f; };"), 'one writer sets the text and the flag together, so no branch can leave a stale flag');
/* #1515 the Prague preview branch is gone, so its call is not one of the branches any more. The property is unchanged: every
   branch that sets chip text goes through setChip with its instruction flag. */
/* #1641 the step branch no longer prints a distance: the mission line owns the distance at every width, so the chip prints the
   step and nothing else. The other two branches are unchanged and still go through setChip. */
for (const call of ["' · schematic crossing, just you out here'; setChip(t, true);", "setChip(STEP_FULL[stepNow] || 'Next', true);", "+ ' ★ · Share this card', true); }"]) {
  assert.ok(app.includes(call), 'every branch goes through it: ' + call.slice(0, 30));
}
assert.ok(app.includes("+ ' ★ · Share this card', true); }"), 'the share line is an instruction as well, and now only when no mission step has a target (#324)');
/* the phone rule reads the flag, not the wording */
assert.ok(app.includes("(lht.dataset.instr === '1' ? txt : v)"), 'the chip renders the words when the text is an instruction');
assert.ok(!app.includes("/^Stamp · /.test(txt)"), 'and no longer guesses from a prefix');
/* a long instruction is readable up to the edge rather than cut mid-word */
/* #603 the ellipsis is gone on purpose: at 320 a real landmark name needs 265-293 px against a 197 px line, so an ellipsis
   hid the destination - the one thing this line is for. It wraps now. The property this file guards is unchanged: the chip
   carries words rather than a bare distance. */
assert.ok(!/text-overflow: ellipsis; \} \/\* #318/.test(css), 'the chip no longer ellipsises a long instruction');
console.log('chip instruction: ok');
