/* #1331 finishing a trail is a badge in the passport and it made no sound, while the stamp, the streak, the drop and the
   on-chain badge all speak.

   The property: it is the longest rising figure in the build because it is the longest piece of work a player can finish, and
   it must not be mistakable for the three-note goal chime or the two-note streak. Fails on 1330: no sfxTrail. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function sfxTrail(');
assert.ok(at > 0, 'sfxTrail exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);

const calls = [];
const cue = new Function('chime', body + '\nreturn sfxTrail;')((...args) => calls.push(args));
cue();

assert.equal(calls.length, 1, 'one call to the synth');
const [freqs, dur, type, opts] = calls[0];
assert.equal(freqs.length, 4, 'four notes: three is the goal chime, two is the streak');
for (let i = 1; i < freqs.length; i++) assert.ok(freqs[i] > freqs[i - 1], 'each higher than the last: ' + JSON.stringify(freqs));
assert.ok(dur <= .12, 'short notes, so four of them still read as one figure: ' + dur);
assert.ok(opts && opts.gain <= .12, 'not louder than the goal chime: ' + (opts && opts.gain));
assert.equal(type, 'sine', 'the same family as the other achievement cues');
assert.ok(/chime\(/.test(body), 'through chime()');
assert.ok(!/AudioContext|createOscillator/.test(body), 'and no context of its own');

/* it rides the completion branch only, next to the line the player reads */
const i = app.indexOf("complete. Badge earned in your Passport.");
assert.ok(i > 0, 'the completion line is still there');
const line = app.slice(i - 40, i + 220);
assert.ok(/sfxTrail\(\)/.test(line), 'and it calls the trail cue');
/* a floor, not a total: the same cue is reused by a second collection event in #1337, and a total here would make every later
   caller edit this file - which is the third time a count pin has cost a blocked gate run */
assert.ok((app.match(/sfxTrail\(\)/g) || []).length >= 2, 'the cue is still wired');
