/* #238 a left-handed player must never be told the wrong side. Three sentences say which side does what - the movement
   hint, the first-run tip and the canvas label a screen reader reads - and all of them come from one module now.
   This test pins the words for both settings and pins the wiring, so the hardcoded string cannot come back. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { walkSide, lookSide, moveHintLook, walkTip, canvasLabel } from '../public/lefty-hints.js';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* right-handed is the default, and that is what the static HTML must already say */
assert.equal(walkSide(false), 'left');
assert.equal(lookSide(false), 'right');
assert.equal(moveHintLook(false), 'drag the right side to look');
assert.equal(walkTip(false), 'Drag the left side of the screen to walk');

/* left-handed flips both sides, and nothing else */
assert.equal(walkSide(true), 'right');
assert.equal(lookSide(true), 'left');
assert.equal(moveHintLook(true), 'drag the left side to look');
assert.equal(walkTip(true), 'Drag the right side of the screen to walk');

/* the canvas label is the sentence a screen reader reads out; it must flip too */
assert.match(canvasLabel(false), /drag left to walk, right to look, or pinch on the right to zoom/);
assert.match(canvasLabel(true), /drag right to walk, left to look, or pinch on the left to zoom/);

/* the first paint has to match the default setting, or a lefty sees the wrong line before the app boots */
const span = html.match(/<div id="move-hint"[^>]*><b>[^<]*<\/b><span>([^<]*)<\/span>/);
assert.ok(span, 'the movement hint is in the HTML');
assert.equal(span[1], moveHintLook(false), 'the static hint matches the right-handed default');
const label = html.match(/id="canvas" aria-label="([^"]*)"/);
assert.ok(label, 'the canvas has a label');
assert.equal(label[1], canvasLabel(false), 'the static canvas label matches the right-handed default');

/* no sentence may be written by hand anywhere else: that is how the wrong side survived in two places */
assert.ok(!/drag the (left|right) side to look/.test(app), 'no hardcoded look-side sentence in app.js');
assert.ok(!/Drag the (left|right) side of the screen to walk/.test(app), 'no hardcoded walk tip in app.js');

/* and the wiring: the idle nudge writes the correct side back, the tip asks for it, and one sync runs on boot and on
   the Left-handed toggle (applySpeedo is what that toggle calls) */
assert.ok(/const want = moveHintLook\(leftyOn\(\)\)/.test(app), 'the idle nudge restores the right side');
assert.ok(/walkTip\(leftyOn\(\)\)/.test(app), 'the first-run tip asks for the right side');
assert.ok(/document\.body\.dataset\.lefty = prefGet\('lefty', '0'\); syncSideHints\(\);/.test(app), 'boot and the Left-handed toggle sync the hints');
assert.ok(/function syncSideHints\(\)/.test(app), 'there is one place that writes those sentences');
console.log('lefty hints: ok');
