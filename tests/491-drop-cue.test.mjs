/* #198 batch 8: the daily drop was silent.

   Main, 4:39am: "the daily drop fires once per day or once per session, never on a render." The cue rides the same condition
   the toast does - `pr.dropClaimed` on the position response - so it fires exactly when the toast fires and cannot sound on
   a frame. It is its own voice, two sines a fifth apart, longer than the hop, so it cannot be mistaken for a pickup.

   What this cannot see: nobody heard it. The assertion is that the call is on the once-per-claim branch and goes through
   chime, which carries mute, volume and Low data. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.match(app, /^function sfxDrop\(\) \{/m, 'there is one drop cue');
const fn = app.slice(app.indexOf('function sfxDrop() {'), app.indexOf('function sfxHop() {'));
assert.match(fn, /chime\(\[784, 1047\], \.22, 'sine'\);/, 'two sines a fifth apart, through the shared synth');
assert.ok(!/createOscillator|AudioContext/.test(fn), 'it does not open its own audio path, so every gate applies');

/* it is called on the claim branch, and only there */
const claim = app.indexOf('if (pr && pr.dropClaimed) {');
assert.ok(claim > 0, 'the once-per-claim branch exists');
const claimBody = app.slice(claim, claim + 400);
assert.match(claimBody, /sfxDrop\(\);/, 'the cue is on that branch');
assert.equal((app.match(/sfxDrop\(\)/g) || []).length, 2, 'and nowhere else: one definition, one call site');

/* it is not the hop's voice and not the pickup's */
assert.ok(!/\[392, 587\]/.test(fn), 'not the hop blip');
assert.ok(!/\[523, 659/.test(fn), 'not the pickup chord');
console.log('drop cue: ok');
