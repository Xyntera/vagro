/* #1329 the two session-recovery lines are the worst news the game gives a player: the server forgot the session, or it
   cannot be reached and nothing will save. Both were a toast and silence.

   The property is the shape, not the notes: three notes that sag, which is neither the two-note fall of the connection cue
   (#1327) nor any rising reward. It fails on 1328: there is no sfxSaveLost and both lines are silent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function sfxSaveLost(');
assert.ok(at > 0, 'sfxSaveLost exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);

const calls = [];
const cue = new Function('chime', body + '\nreturn sfxSaveLost;')((...args) => calls.push(args));
cue();

assert.equal(calls.length, 1, 'one call to the synth');
const [freqs, dur, type, opts] = calls[0];
assert.equal(freqs.length, 3, 'three notes: a two-note fall is the connection cue');
for (let i = 1; i < freqs.length; i++) assert.ok(freqs[i] < freqs[i - 1], 'and each one lower than the last: ' + JSON.stringify(freqs));
assert.ok(Math.max(...freqs) < 400, 'all of them low: ' + JSON.stringify(freqs));
assert.ok(dur >= .14, 'longer than the short cues, so it reads as news rather than as a tap: ' + dur);
assert.ok(opts && opts.gain <= .1, 'quiet: it must not punish');
assert.equal(type, 'sine', 'the same family as the other low cues');
assert.ok(/chime\(/.test(body), 'through chime()');
assert.ok(!/AudioContext|createOscillator/.test(body), 'and no context of its own');

/* both recovery lines speak, and only the recovery lines carry this cue */
assert.equal((app.match(/sfxSaveLost\(\);/g) || []).length, 2, 'both session-recover toasts call the cue');
assert.equal((app.match(/'session-recover'\)/g) || []).length, 2, 'and there are two of them');
