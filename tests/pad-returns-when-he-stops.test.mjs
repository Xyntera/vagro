/* THE RESTING PAD COMES BACK WHEN THE PLAYER STOPS.
   From the first-minute recording: the pad retires on the first walk and stays retired, so at twenty seconds and at sixty
   the bottom-left corner is empty while the card says "You are here. Pick it up." A control that vanishes on first use
   leaves a stopped player with nothing to press, which is the same defect as a card that never comes back.

   WHAT THIS PINS: the rule and its two halves - stillness returns the pad, movement keeps it away, and the wait is a
   couple of seconds rather than a frame or a minute. A pin that only asserted the constant would pass a function that
   ignored movement, which is the flicker it exists to prevent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { padBackAtRest, PAD_BACK_MS } from '../public/touch-feel.js';

assert.equal(padBackAtRest(0, 1e9, false), false, 'a player who has never stopped does not get the pad back');
assert.equal(padBackAtRest(1000, 1000 + PAD_BACK_MS - 1, false), false, 'stillness short of the wait does not bring it back');
assert.equal(padBackAtRest(1000, 1000 + PAD_BACK_MS, false), true, 'a couple of seconds of stillness brings it back');
assert.equal(padBackAtRest(1000, 1000 + PAD_BACK_MS, true), false, 'a moving player never has it flicker back');
assert.ok(PAD_BACK_MS >= 1000 && PAD_BACK_MS < 6000, 'a couple of seconds: past a stride boundary, sooner than the card');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(app, /padBackAtRest\(state\._stopAt, Date\.now\(\), false\)/, 'the stop block is where the pad comes back');
console.log('pad returns when he stops: ok');
