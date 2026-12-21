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
/* #506 the slice used to run to the next cue, so any cue added between the drop and the hop leaked its prose into these
   assertions: a streak cue saying "a fifth" broke the "not described as a fifth" check below, which is about the drop's
   own 294/392/494.

   BAN THE NEXT-FUNCTION FORM IN THIS FILE. Slicing from one function's name to the next function's name makes a test's
   subject whatever happens to sit between them, so it is wrong about what it is testing the moment somebody adds code in
   the gap - and that is the third time tonight a test has been wrong about its own subject. Bound a function by its own
   closing brace (as here), or by the first `\n}` after its opening line, and never by a neighbour's name. */
const dropAt = app.indexOf('function sfxDrop() {');
const fn = app.slice(dropAt, app.indexOf('\n}', dropAt) + 2);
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
/* #494 the pickup's ladder is read OUT of app.js, not typed here: a ladder copied into the test keeps checking the old one
   after the game changes it, and passes while a collision appears. The sparkle is part of the ladder too - two notes above the
   chord for an item worth 25 or more - so it is six notes, not four. */
const ladder = app.match(/const k = Math\.pow\(2, \[([0-9, ]+)\]\[st\] \/ 12\)/);
assert.ok(ladder, 'the pickup ladder is in app.js in the shape the test can read');
const pickupSteps = ladder[1].split(',').map(x => Number(x.trim()));
assert.ok(pickupSteps.length >= 5, 'the ladder has its five steps, got ' + pickupSteps.length);
const chord = app.match(/chime\(\(p\.type\.points >= 100 \? \[([0-9, ]+)\] : p\.type\.points >= 25 \? \[([0-9, ]+)\] : \[([0-9, ]+)\]\)/);
assert.ok(chord, 'the pickup chord is in app.js in the shape the test can read');
const sparkle = app.match(/chime\(\[2093 \* k, 2637 \* k\]/) ? ['2093', '2637'] : null;
assert.ok(sparkle, 'and so is the sparkle');
const pickupNotes = [...chord[1].split(','), ...chord[2].split(','), ...chord[3].split(','), ...sparkle].map(x => Number(String(x).trim()));
assert.equal(new Set(pickupNotes).size, 6, 'six distinct pickup notes, got ' + JSON.stringify([...new Set(pickupNotes)]));
/* #494 the tolerance is in cents, because a hertz figure means different things at different pitches: 6 Hz at 523 is about 20
   cents, which still beats audibly over a 0.32 s chord. 40 cents is below the point where two notes sound the same. */
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
for (const k of pickupSteps.map(st => Math.pow(2, st / 12))) {
  for (const d of dropNotes) for (const p of pickupNotes) {
    assert.ok(cents(d, p * k) > 40, 'the drop note ' + d + ' is ' + cents(d, p * k).toFixed(1) + ' cents from the pickup note ' + p + ' at k=' + k.toFixed(3));
  }
}
assert.ok(Math.min(...dropNotes) < Math.min(...pickupNotes), 'the drop starts below the pickup, so it reads as a different gesture rather than a chord');
assert.ok(!/\[392, 587\]/.test(fn), 'not the hop blip');
assert.ok(!/a fifth/.test(fn), 'and the interval is not described as a fifth: 784 to 1047 is a fourth, which is why the notes changed');
/* #492 and it fires even when the ping's position was rejected: the award already happened server-side in that same request,
   so returning first meant the points arrived on the next resync with nothing announcing them */
/* #1424ze the refusal no longer returns outright: it snaps the player to the server's point and carries on. The property this test
   protects is unchanged - the drop is handled before the refusal can end the tick - so it anchors on the refusal check itself. */
const earlyReturn = app.indexOf("if (pr && pr.positionAccepted === false) {");
assert.ok(earlyReturn > 0, 'the refusal branch exists');
assert.ok(claim < earlyReturn, 'the drop is handled above it, got ' + claim + ' and ' + earlyReturn);
console.log('drop cue: ok');
