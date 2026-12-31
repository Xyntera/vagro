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
/* #296 one instruction, and it names the thing to walk to: the same sentence for either hand */
assert.equal(moveHintLook(false), 'Drag the pad to walk. Push it all the way to run. Swipe up to jump.');
assert.equal(walkTip(false), 'Drag the pad to walk. Push it all the way to run. Swipe up to jump.');

/* left-handed flips both sides, and nothing else */
assert.equal(walkSide(true), 'right');
assert.equal(lookSide(true), 'left');
assert.equal(moveHintLook(true), 'Drag the pad to walk. Push it all the way to run. Swipe up to jump.');
assert.equal(walkTip(true), 'Drag the pad to walk. Push it all the way to run. Swipe up to jump.');

/* the canvas label is the sentence a screen reader reads out; it must flip too */
assert.match(canvasLabel(false), /drag left to walk, right to look, or pinch on the right to zoom/);
assert.match(canvasLabel(true), /drag right to walk, left to look, or pinch on the left to zoom/);

/* the first paint has to match the default setting, or a lefty sees the wrong line before the app boots */
const hint = html.match(/<div id="move-hint"[^>]*><b>([^<]*)<\/b><\/div>/);
assert.ok(hint, 'the movement hint is in the HTML as one line');
assert.equal(hint[1], moveHintLook(false), 'the static hint matches the shared sentence');
const label = html.match(/id="canvas" aria-label="([^"]*)"/);
assert.ok(label, 'the canvas has a label');
assert.equal(label[1], canvasLabel(false), 'the static canvas label matches the right-handed default');

/* no sentence may be written by hand anywhere else: that is how the wrong side survived in two places */
assert.ok(!/drag the (left|right) side to look/.test(app), 'no hardcoded look-side sentence in app.js');
assert.ok(!/Drag the (left|right) side of the screen to walk/.test(app), 'no hardcoded walk tip in app.js');

/* and the wiring: the idle nudge writes the correct side back, the tip asks for it, and one sync runs on boot and on
   the Left-handed toggle (applySpeedo is what that toggle calls) */
assert.ok(/walkTip\(leftyOn\(\)\)/.test(app), 'the first-run tip asks for the right side');
assert.ok(/document\.body\.dataset\.lefty = prefGet\('lefty', '0'\); syncSideHints\(\);/.test(app), 'boot and the Left-handed toggle sync the hints');
assert.ok(/function syncSideHints\(\)/.test(app), 'there is one place that writes those sentences');
/* the thumb cue that teaches where the stick lives has to sit on the side the stick is on, and it collided with the mic
   button (which moves left with the ride bar) until it was mirrored */
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const cueRule = css.indexOf('body[data-lefty="1"] #thumb-cue');
assert.ok(cueRule > -1, 'the thumb cue is mirrored for a left-handed player');
assert.ok(css.indexOf('right: 40px') > cueRule - 80 && css.indexOf('right: 40px') < cueRule + 120, 'the mirrored cue is pinned to the right edge');
assert.ok(css.indexOf('scaleX(-1)') > cueRule - 20 && css.indexOf('scaleX(-1)') < cueRule + 120, 'the mirror turns the drag animation around too');
const firstMarker = css.indexOf('/* #41 ');
assert.ok(firstMarker > -1 && cueRule < firstMarker, 'new CSS stays before the first #41 marker, as the rules require');
console.log('lefty hints: ok');
