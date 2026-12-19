/* #1330 the returning player's one line - what happened while they were away - is the only thing on the screen about them,
   and it arrived in a quiet toast with no sound.

   The property: a welcome is neither a reward nor a status change, so it is two notes rising, higher than the connection cue's
   rising pair and lower than the goal chime, and it fires once per session. Fails on 1329: no sfxReturn, the line is silent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function sfxReturn(');
assert.ok(at > 0, 'sfxReturn exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);

const calls = [];
const cue = new Function('chime', body + '\nreturn sfxReturn;')((...args) => calls.push(args));
cue();

assert.equal(calls.length, 1, 'one call to the synth');
const [freqs, dur, type, opts] = calls[0];
assert.equal(freqs.length, 2, 'two notes');
assert.ok(freqs[1] > freqs[0], 'rising: ' + JSON.stringify(freqs));
assert.ok(freqs[0] > 523, 'above the connection cue, which is the same shape and must not be confused with it: ' + freqs[0]);
assert.ok(freqs[1] < 1047, 'below the goal chime: ' + freqs[1]);
assert.ok(dur <= .15, 'short: ' + dur);
assert.ok(opts && opts.gain <= .1, 'quiet, it is a greeting');
assert.equal(type, 'sine', 'the same family as the other low-key cues');
assert.ok(/chime\(/.test(body), 'through chime()');
assert.ok(!/AudioContext|createOscillator/.test(body), 'and no context of its own');

/* once per session, on the line that is about the player */
const i = app.indexOf("pushToast(me.welcome.line,'welcome-back'");
assert.ok(i > 0, 'the welcome-back toast is on the returning line');
const line = app.slice(i - 200, i + 140);
assert.ok(/state\._welcomed=1/.test(line), 'the once-per-session flag is set before the cue');
assert.ok(/sfxReturn\(\)/.test(line), 'and the welcome line calls it');
