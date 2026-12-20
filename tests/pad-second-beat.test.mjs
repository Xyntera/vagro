/* #1424l the second beat. The walk card's line escalates at 8 s after the pad appears (#1424k shipped the wording), and a
   player who has read it and still not moved gets one visual cue after that: a ring that leaves the pad and fades, at 20 s
   from the pad appearing - 22 s after the join tap, measured on the live build with rig padline.js (the pad appeared 2327 ms
   after the tap, the sentence landed at about 10 s from the tap).

   The property: the second beat is a different animation from the 8 s glow and is delayed 20 s from the same origin, so it
   cannot arrive while the player is still reading the new sentence; and it is decoration, so reduced motion can switch it off
   without losing the instruction.

   WHAT THIS CANNOT SEE: it reads the stylesheet, so it pins the rule, the delay and the animation's name. That a player sees it
   at 22 s is the rig's frame, not this. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

const glow = css.match(/#thumb-cue\.is-idle \.lk-tc-ring \{ animation: ([^;]+); \}/);
assert.ok(glow, 'the 8 s glow is still the pad ring\'s own animation');
const echo = css.match(/#thumb-cue\.is-idle \.lk-tc-ring::after \{[^}]*animation: ([^;]+); \}/);
assert.ok(echo, 'the second beat has its own rule on the same ring');
const echoName = echo[1].match(/lk-tc-[a-z-]+/);
assert.ok(echoName, 'and it runs an animation');
assert.ok(!glow[1].includes(echoName[0]), 'which is not the glow\'s own: a repeat would read as the same pulse arriving again');
assert.ok(/\b20s\b\s+ease-out\s+20s\b/.test(echo[1]) || /20s\s+ease-out\s+20s/.test(echo[1]), 'delayed 20 s from the pad appearing, then every 20 s: ' + echo[1]);
assert.ok(!/\b(8s|10s)\b/.test(echo[1]), 'and not on the 8 s glow\'s clock');

/* it leaves the pad rather than brightening in place, which is what makes it a different kind of cue */
const kf = css.match(new RegExp('@keyframes ' + echoName[0] + ' \\{([^\\n]*)\\}'));
assert.ok(kf, 'the keyframes exist');
const scale = kf[1].match(/scale\(([\d.]+)\)/g) || [];
assert.ok(scale.some(x => Number(x.match(/[\d.]+/)[0]) > 1.5), 'the ring expands outward: ' + scale.join(' '));
/* #1424n the property is travel, not size for its own sake: the ring has to leave the pad far enough to cross ground the
   player is looking past, so at least three ring-widths (the ring is 50 px, so 3x is 150 px), and the window has to be long
   enough for the travel to be seen rather than flashed - 8% of the 20 s period is the floor. */
assert.ok(scale.some(x => Number(x.match(/[\d.]+/)[0]) >= 3), 'the ring travels at least three ring-widths out: ' + scale.join(' '));
/* #1424t the fade belongs at the END of the travel, not spread across it: a linear fade made the ring faintest at the moment
   it was furthest out. The property: the alpha is still at least .75 while the ring is at least 2.5 ring-widths out, and the
   fade is spent in the last part of the window. */
const held = kf[1].match(/(\d+(?:\.\d+)?)% \{ opacity: \.(\d+); transform: scale\((\d+(?:\.\d+)?)\)/g) || [];
assert.ok(held.some(h => { const m = h.match(/opacity: \.(\d+); transform: scale\((\d+(?:\.\d+)?)\)/); return m && Number('.' + m[1]) >= 0.75 && Number(m[2]) >= 2.5; }), 'the ring is still legible while it is well out from the pad: ' + held.join(' | '));
const pct = kf[1].match(/\b(\d+(?:\.\d+)?)% \{ opacity: 0;/);
assert.ok(pct && Number(pct[1]) >= 8, 'and the travel is visible rather than instantaneous: ' + (pct ? pct[1] : '?') + '% of the period');
assert.ok(/100% \{ opacity: 0;/.test(kf[1]), 'and ends invisible, so it is one beat and not a loop of noise');

/* decoration only: reduced motion takes it away and leaves the instruction intact */
assert.ok(/@media \(prefers-reduced-motion: reduce\) \{ #thumb-cue \.lk-tc-ring::after \{ animation: none; opacity: 0; \} \}/.test(css), 'reduced motion switches the beat off');

console.log('pad second beat: ok');
