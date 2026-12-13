/* #324 the reviewer's finding, measured: on the collect step the chip said "X Layer Spire ★ · Share this card" (a place the
   player had already stamped), the pill said "Collect 5 items 0/5" with no direction, and the beam and chevron were both
   off - the gem card is the only thing in the build that ever pointed at a pickup, and it is spent the first time it is
   shown. Every mission step now points somewhere: while collect or the traveler is the current step the chip names it and
   the distance to its target. This test fails on the build that shipped, where the stamped branch only ever wrote the share
   line. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.ok(app.includes("const stepNow = missionStep(), tgt = stepNow ? missionTarget() : null;"), 'the chip asks which step is current and where its target is');
assert.ok(app.includes("setChip(d == null ? (STEP_FULL[stepNow] || 'Next') : ((STEP_SHORT[stepNow] || 'Next') + ' · ' + d + ' m'), true);"), 'with a target it names the step and the distance, without one it names the step alone');
assert.ok(app.includes("else { lh.classList.add('is-share'); setChip(nm.replace(/ \\([^)]*\\)\\s*$/, '') + ' ★ · Share this card', true); }"), 'the share line returns only when no step has a target');
/* the target itself is the nearest live pickup, which missionTarget already answers for the collect step */
assert.ok(app.includes("for (const q of pickups) { if (!q.alive) continue;"), 'collect aims at a live pickup, not a dead one');
assert.ok(app.includes("if (step === 'traveler' && state._trav) return { x: state._trav.x, z: state._trav.z, kind: 'traveler' };"), 'and the traveler step aims at the traveler');
console.log('mission points somewhere: ok');
