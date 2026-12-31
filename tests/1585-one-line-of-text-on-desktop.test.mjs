/* #1585 ONE LINE OF TEXT AT A TIME, ON DESKTOP TOO. The text slot rule covered refusals, the mission card and decoration, but the
   static hint line at the bottom of a desktop HUD sits outside it: with a card up, a desktop player read the card and
   "Walk over things to collect · WASD to move · Shift to run · Drag to look" at once.
   THE CARD ELEMENTS ARE THE SOURCE OF TRUTH: syncTextSlot reads #move-hint and #next-thing rather than keeping a second flag, and
   every path that shows or hides a card calls it. CSS hides the hint line while the class is on.
   MEASURED, desktop 1440: .lk-hints display flex -> none with body.lk-card-up -> flex again when removed (ops/rig/hints-slot-probe.mjs).
   AND IT IS THE ONLY SUCH LINE: the walk card is phone-only (helpUsesTouch gates it), so on a desktop the only card that can meet
   the hint line is #next-thing; on the phone the hint line is already hidden below 520px and the thumb cue and district tag go with
   the card. So this closes the one case and no other line needs the same treatment. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

assert.match(app, /function syncTextSlot\(\) \{/, 'one function reads the card elements');
assert.match(app, /const up = !!\(\(mh && !mh\.hidden\) \|\| \(nt && !nt\.hidden\)\);/, 'it reads the two cards the game already has, not a second flag');
assert.match(app, /document\.body\.classList\.toggle\('lk-card-up', up\);/, 'and puts the answer on the body');

/* every path that changes a card calls it */
const calls = (app.match(/syncTextSlot\(\);/g) || []).length;
assert.ok(calls >= 5, 'every card path calls it, got ' + calls + ' call sites');
const hideMove = app.slice(app.indexOf('function hideMoveHint(remember) {'), app.indexOf('function hideMoveHint(remember) {') + 400);
assert.match(hideMove, /syncTextSlot\(\);/, 'hiding the walk card clears the class');
const showMove = app.slice(app.indexOf('el.hidden = false;\n  syncTextSlot();') - 200, app.indexOf('el.hidden = false;\n  syncTextSlot();') + 60);
assert.ok(showMove.length > 100, 'showing the walk card sets it');
const hideNext = app.slice(app.indexOf('function hideNextThing() {'), app.indexOf('function hideNextThing() {') + 600);
assert.match(hideNext, /syncTextSlot\(\);/, 'hiding the next-thing card clears the class');

/* and the rule that uses it */
assert.match(css, /body\.lk-card-up \.lk-hints\{display:none\}/, 'the hint line yields while a card is up');

console.log('1585 one line of text on desktop: ok');
