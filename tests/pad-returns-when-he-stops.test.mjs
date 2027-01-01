/* THE PAD IS UP WHEN HE IS NOT MOVING AND GONE WHILE HE IS.
   From the first-minute recording: the pad retires on the first walk and used to stay retired, so at twenty seconds and at
   sixty the bottom-left corner was empty while the card said "You are here. Pick it up." A control that vanishes on first
   use leaves a stopped player with nothing to press. The other half matters as much: the first version of this fix only
   ever showed it, so the pad then sat on screen while he walked.

   WHAT THIS PINS: one rule with three facts, and each fact has to change the answer - the session's cue before he walks,
   gone while he moves, back after a couple of seconds of stillness. A pin on the constant alone would pass a function that
   ignored movement, which is the flicker and the clutter it exists to prevent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { padVisible, PAD_BACK_MS } from '../public/touch-feel.js';

assert.equal(padVisible(0, 1e9, false, false), true, 'before the first walk the cue is the session cue and it is up');
assert.equal(padVisible(0, 1e9, true, false), true, 'and it stays up through the first step until the walk is recorded');
assert.equal(padVisible(1000, 1000 + PAD_BACK_MS, true, true), false, 'a moving player never has it back');
assert.equal(padVisible(0, 1e9, true, true), false, 'nor one who is moving with no stop on the clock');
assert.equal(padVisible(1000, 1000 + PAD_BACK_MS - 1, false, true), false, 'stillness short of the wait does not bring it back');
assert.equal(padVisible(1000, 1000 + PAD_BACK_MS, false, true), true, 'a couple of seconds of stillness brings it back');
assert.ok(PAD_BACK_MS >= 1000 && PAD_BACK_MS < 6000, 'a couple of seconds: past a stride boundary, sooner than the card');

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(app, /padVisible\(state\._padAt, Date\.now\(\), !!\(player && player\.moving\), !!state\._mvSeen\)/,
  'the pad is written every frame from the one rule, not toggled on an edge');
/* #1646 the pad's clock is the pad's own: borrowing the card's meant anything that cleared the card's clock also hid the pad */
const lines = app.split('\n');
assert.ok(lines.some((l) => l.includes("if (player && !player.moving && state.stage === 'play') { if (!state._padAt) state._padAt = Date.now(); } else state._padAt = 0;")),
  'and its clock is set by standing still in play, cleared by moving, and by nothing else');
assert.ok(!/padBackAtRest/.test(app), 'the edge-only version is gone');
console.log('pad returns when he stops: ok');
