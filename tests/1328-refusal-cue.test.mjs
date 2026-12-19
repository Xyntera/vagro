/* #1328 a refusal was a toast and silence: the sheet closed on a line the player may not have read, and the tap looked
   broken rather than answered. One short low note, and it is the same note everywhere the game says no, because it is one
   event ("that did not happen") and not several.

   It fails on 1327: there is no sfxNo and the refusal branches are silent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function sfxNo(');
assert.ok(at > 0, 'sfxNo exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);

const calls = [];
const no = new Function('chime', body + '\nreturn sfxNo;')((...args) => calls.push(args));
no();

assert.equal(calls.length, 1, 'one call to the synth');
const [freqs, dur, type, opts] = calls[0];
assert.equal(freqs.length, 1, 'a single note: not a falling pair, which is the connection cue');
assert.ok(freqs[0] < 300, 'and a low one: ' + freqs[0]);
assert.ok(dur <= .12, 'short: ' + dur);
assert.ok(opts && opts.gain <= .09, 'quiet, it fires on a tap the player already knows failed');
assert.equal(type, 'triangle', 'the same family as the other small cues');
assert.ok(/chime\(/.test(body), 'through chime()');
assert.ok(!/AudioContext|createOscillator/.test(body), 'and no context of its own');

/* every refusal branch that already speaks in a toast now speaks in the same note */
const ride = app.slice(app.indexOf('function rideStart('), app.indexOf('function rideStart(') + 1600);
const rideRefusals = ride.match(/refuse\([^\n]*'ride', true\);/g) || [];
assert.equal(rideRefusals.length, 3, 'three refusals in rideStart');
assert.equal((ride.match(/refuse\(/g) || []).length, 3, 'and each one goes through the refusal helper');

const look = app.slice(app.indexOf('Could not save your look.') - 40, app.indexOf('Could not save your look.') + 260);
assert.ok(/refuse\(/.test(look), 'a failed look save answers the same way');
