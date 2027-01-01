/* #1402 the destination was on the screen twice, a hundred pixels apart.

   Measured on the live build at 390 px, a new player standing still: the landmark chip read "Stamp - X Layer Spire - 9 m" and
   ten seconds later the movement card under it read "Drag the pad - X Layer Spire - 9 m" - the same name and the same
   distance, twice. The game's own rule is one mission-style line, so the chip kept the destination and the card kept the
   action.

   #1424k inverted that split, and this file is rewritten rather than deleted: the destination is still on one line, and the
   line is the card's now. A player nine metres from a landmark is looking at the thing, so the chip reads "Stamp - 9 m" - the
   action and the distance, no name - and the card reads "Drag the pad to walk to <place>". The guard this file used to pin
   (#1402/#1411/#1415: stand the card down when the chip or the goal pill already names the destination) went with the reason
   for it: the chip names no place any more, and the pill cannot be up while this card is, because the pill is gated on the
   first collect and a first collect is a move, which retires the card.

   WHAT THIS FILE CANNOT SEE, said plainly: it reads source, so it pins which line carries the name, not that a player sees it.
   The frame check - chip up, no card, is the place name still within reach - is a rig, not this. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '');

const nudge = bodyOf(code, 'function idleNudgeOn()');

/* the card names the goal, always, because nothing else on screen does before the first move */
assert.match(nudge, /const line = moveHintEscalation\(state\._lmName, metresToLandmark\(\), missionStep\(\)\);/, 'the card takes the goal line whenever it escalates, and it takes the distance with it');
assert.ok(!/getBoundingClientRect/.test(nudge), 'and no longer asks the screen whether another surface already named the place');
assert.ok(!/walkTip\(\)/.test(nudge), 'so it does not fall back to the action-only line for that reason');

/* the name is on exactly one of the two lines: the chip prints the action and the distance, the card prints the name */
assert.ok(!code.includes("'Stamp \u00b7 ' + nmPlace"), 'the chip no longer names the place');
/* #1510 the chip no longer prints on a phone at all, so the property this line protected - "the name is on exactly one of the two
   lines" - now holds with the mission line as the one that prints. The chip keeps the name on a desktop and in the share state. */
assert.ok(!code.includes("'Stamp \u00b7 ' + metres(dist)"), 'the phone chip no longer prints the stamp instruction');
assert.ok(code.includes("if (phoneInstr) { const lh0 = $('landmark-hint'); if (lh0) lh0.hidden = true; }"), 'it is hidden on a phone instead');
const esc = bodyOf(code, 'function moveHintEscalation(');
assert.match(esc, /'Walk to ' \+ name \+ '\.'/, 'the card names the goal it sends the player to, by its own name (#1424u)');
assert.ok(!/drag/i.test(esc), 'and does not repeat the pad instruction, which is the base sentence\'s job (#1424m)');
assert.ok(!/metres\(/.test(esc), 'and prints no distance of its own, because the chip has one');

/* the action-only sentence still exists for the states that use it, and still names no destination */
const hints = readFileSync(new URL('../public/lefty-hints.js', import.meta.url), 'utf8');
const tip = hints.match(/export function walkTip\(\) \{ return '([^']+)'; \}/);
assert.ok(tip, 'walkTip is where the action-only line comes from');
assert.ok(!/Spire|\u00b7/.test(tip[1]), 'the action-only line names no destination: ' + tip[1]);
assert.match(code, /function moveHintEscalation\(name, metres, step\) \{/, 'the destination line takes the name, the distance and the step, and nothing else');

console.log('1402 the destination is on one line: the card names it, the chip carries the distance');
