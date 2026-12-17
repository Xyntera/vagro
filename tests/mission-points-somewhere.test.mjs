/* #324 the reviewer's finding, measured: on the collect step the chip said "X Layer Spire ★ · Share this card" (a place the
   player had already stamped), the pill said "Collect 5 items 0/5" with no direction, and the beam and chevron were both
   off - the gem card is the only thing in the build that ever pointed at a pickup, and it is spent the first time it is
   shown. Every mission step now points somewhere: while collect or the traveler is the current step the chip names it and
   the distance to its target. This test fails on the build that shipped, where the stamped branch only ever wrote the share
   line. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

assert.ok(app.includes("const stepNow = missionStep(), tgt = stepNow ? missionTarget() : null;"), 'the chip asks which step is current and where its target is');
/* #327 who carries the slot is CSS, keyed on the [hidden] attributes, not a computed visibility test */
assert.ok(css.includes('body:has(#daily-line:not([hidden])) #landmark-hint-text'), 'the chip stands down when the daily line is rendering');
assert.ok(css.includes('body:has(#first-goal:not([hidden])) #landmark-hint-text'), 'and when the pill is rendering');
assert.ok(!app.includes('getComputedStyle(pillEl)'), 'no computed visibility test decides this');
assert.ok(app.includes("if (stepNow === 'trail') {"), 'the pill keeps the trail step and the chip stands down (#328)');
assert.ok(app.includes("lh.hidden = true;") , 'so the chip is hidden on that step');
/* #602 the share line names the place through landmarkPlaceName now, so this pin follows the same call one step in; the
   property it guards is unchanged - the share line returns only when no mission step owns the chip. */
assert.ok(app.includes("else { lh.hidden = false; lh.classList.add('is-share'); setChip(landmarkPlaceName("), 'the share line returns only when there is no step at all');
/* the target itself is the nearest live pickup, which missionTarget already answers for the collect step */
assert.ok(app.includes("for (const q of pickups) { if (!q.alive) continue;"), 'collect aims at a live pickup, not a dead one');
assert.ok(app.includes("if (step === 'traveler' && state._trav) return { x: state._trav.x, z: state._trav.z, kind: 'traveler' };"), 'and the traveler step aims at the traveler');
console.log('mission points somewhere: ok');
