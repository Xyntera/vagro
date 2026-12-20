/* #1402 the destination was on the screen twice, a hundred pixels apart.

   Measured on the live build at 390 px, a new player standing still: the landmark chip reads "Stamp - X Layer Spire - 9 m" and
   ten seconds later the movement card under it reads "Drag the pad - X Layer Spire - 9 m" - the same name and the same
   distance, twice. The game's own rule is one mission-style line, so the chip keeps the destination and the card keeps the
   action.

   The card must still be useful when the chip is not up, which is the case that matters: a player who has walked out of the
   chip's range is exactly the one who needs to be told where to go. So the escalation is conditional on the chip, not deleted.

   Fails on 707acf4, where the card escalated to the destination unconditionally. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '');

const nudge = bodyOf(code, 'function idleNudgeOn()');

/* #1410 what this test can and cannot prove, said plainly. The nudge decides from the chip's hidden attribute, and at wide
   widths that attribute is unset while the chip's text is display:none (style.css, the goal pill stands the chip's text down) -
   the destination is carried by the goal pill in that state, which is why the sentence is true there. So the assertion below
   pins the decision and the two sentences, not the screen: "the chip's text is on screen" is the durable question and this
   source test cannot answer it. Written down rather than asserted, so the gap is a decision and not an oversight.
   The element check for that question already exists in the codebase (#1322, getBoundingClientRect().width > 0). */
assert.match(nudge, /getElementById\('landmark-hint'\)/, 'the nudge looks at the landmark chip');
assert.match(nudge, /const chipNames = !!\(chip && !chip\.hidden\)/, 'and asks whether the chip is showing');
assert.match(nudge, /chipNames \? walkTip\(\) : moveHintEscalation/, 'the chip up means the action alone, the chip down means the destination');
assert.ok(nudge.indexOf("getElementById('landmark-hint')") < nudge.indexOf('moveHintEscalation'),
  'the chip is read before the line is chosen');

/* the two sentences really are different, so "action alone" means something */
const hints = readFileSync(new URL('../public/lefty-hints.js', import.meta.url), 'utf8');
const tip = hints.match(/export function walkTip\(\) \{ return '([^']+)'; \}/);
assert.ok(tip, 'walkTip is where the action-only line comes from');
assert.ok(!/Spire|·/.test(tip[1]), 'the action-only line names no destination: ' + tip[1]);

/* and the destination line still exists for the state where the chip is gone */
assert.match(code, /function moveHintEscalation\(name, dist\) \{/, 'the destination line is still there for the card to fall back to');

console.log('1402 the destination is on one line: the chip keeps it, the card keeps the action, the card takes it back when the chip is gone');
