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
assert.match(fn, /chime\(\[294, 392, 494\], \.26, 'sine'\);/, 'three sines rising from 294, through the shared synth');
assert.ok(!/createOscillator|AudioContext/.test(fn), 'it does not open its own audio path, so every gate applies');

/* it is called on the claim branch, and only there */
const claim = app.indexOf("pr.dropClaimed) { pushToast('Daily drop found!");
assert.ok(claim > 0, 'the once-per-claim branch exists');
const claimBody = app.slice(claim, claim + 400);
assert.match(claimBody, /sfxDrop\(\);/, 'the cue is on that branch');
assert.equal((app.match(/sfxDrop\(\)/g) || []).length, 2, 'and nowhere else: one definition, one call site');

/* #492 the drop cannot be swallowed by the pickup. The pickup is a triangle chord at 523/659/784, or 1047 for a 100+ item,
   and it multiplies every note by the combo multiplier k - so the constraint is not "not these two arrays", it is "no note of
   the drop equals a note of the pickup at any k". The drop spawns where the player stands, so the two land within half a
   second of each other and identical pitches read as the pickup firing twice. */
const dropNotes = [294, 392, 494];
const pickupNotes = [523, 659, 784, 1047];
/* the pickup's own ladder, read from app.js rather than invented: k = 2^(semitones/12) over a pentatonic climb of five steps.
   330/440/587 fails this at the first step - 523 x 2^(2/12) is 586.8, which is 0.2 Hz from 587 - which is why the drop sits
   below the whole ladder instead. */
const pickupSteps = [0, 2, 4, 7, 9].map(st => Math.pow(2, st / 12));
for (const k of pickupSteps) {
  for (const d of dropNotes) for (const p of pickupNotes) {
    assert.ok(Math.abs(d - p * k) > 6, 'the drop note ' + d + ' is not the pickup note ' + p + ' at k=' + k.toFixed(3));
  }
}
assert.ok(Math.min(...dropNotes) < Math.min(...pickupNotes), 'the drop starts below the pickup, so it reads as a different gesture rather than a chord');
assert.ok(!/\[392, 587\]/.test(fn), 'not the hop blip');
assert.ok(!/a fifth/.test(fn), 'and the interval is not described as a fifth: 784 to 1047 is a fourth, which is why the notes changed');
/* #492 and it fires even when the ping's position was rejected: the award already happened server-side in that same request,
   so returning first meant the points arrived on the next resync with nothing announcing them */
const earlyReturn = app.indexOf("if (state.account !== account || pr?.positionAccepted === false) return;");
assert.ok(earlyReturn > 0, 'the early return exists');
assert.ok(claim < earlyReturn, 'the drop is handled above it, got ' + claim + ' and ' + earlyReturn);
console.log('drop cue: ok');
