/* #1326 a pickup is the most repeated action in the game and it was silent: the sparkles and the pop-out carry it visually,
   and a player collecting five in a row heard nothing at all.

   The property: the cue is short, two notes with the second a fifth above the first, triangle rather than the hop's synth, and
   it carries a few cents of pitch spread per pickup so five in a row do not beat against each other. It goes through chime(),
   which is the only path that carries mute, the volume pref, Low data and the unlocked-context rule.

   It fails on 1325: there is no sfxPickup and onCollect is silent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function sfxPickup(');
assert.ok(at > 0, 'sfxPickup exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);

const calls = [];
const pickup = new Function('chime', 'Math', body + '\nreturn sfxPickup;')((...args) => calls.push(args), Math);

/* a hundred pickups: every one is two notes, the second a fifth above, short, quiet, and the pitch spreads without leaving its band */
const firsts = new Set();
for (let i = 0; i < 100; i++) {
  calls.length = 0; pickup();
  assert.equal(calls.length, 1, 'one pickup, one cue');
  const [freqs, dur, type, opts] = calls[0];
  assert.equal(freqs.length, 2, 'two notes');
  assert.ok(Math.abs(freqs[1] / freqs[0] - 1.5) < 1e-9, 'the second is a fifth above the first');
  assert.ok(dur <= 0.06, 'short enough to fire five times in a few seconds: ' + dur);
  assert.ok(opts && opts.gain <= 0.1, 'and quiet, because it fires more than anything else');
  assert.equal(type, 'triangle', 'brighter than the hop, so the two are told apart');
  assert.ok(freqs[0] > 850 && freqs[0] < 910, 'the pitch stays near 880: ' + freqs[0]);
  firsts.add(Math.round(freqs[0]));
}
assert.ok(firsts.size > 20, 'the pitch actually spreads across pickups, so repeats do not beat: ' + firsts.size + ' distinct');

/* it goes through chime and opens nothing of its own */
assert.ok(/chime\(/.test(body), 'through chime()');
assert.ok(!/AudioContext|createOscillator|new Audio/.test(body), 'and no context of its own');

/* and the pickup path calls it */
assert.ok(/fireSparkles\(p\.x, worldData\.groundY\(\) \+ 1\.25, p\.z\); sfxPickup\(\);/.test(app),
  'onCollect plays the cue where the sparkles fire');
