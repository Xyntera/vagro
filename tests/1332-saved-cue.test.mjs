/* #1332 saving a show to the phone's calendar is a browser download that happens silently, so the only sign it worked was a
   toast at the bottom of a panel the player is reading the show in.

   The property is the rule the two single-note cues make together: pitch carries the meaning, high for done and low for
   refused, so a confirmation can never be mistaken for a refusal and neither is a melody. Fails on 1331: no sfxSaved and the
   calendar lines are silent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

function build(name) {
  const at = app.indexOf('function ' + name + '(');
  assert.ok(at > 0, name + ' exists');
  const body = app.slice(at, app.indexOf('\n}', at) + 2);
  const calls = [];
  new Function('chime', body + '\nreturn ' + name + ';')((...args) => calls.push(args))();
  return { calls, body };
}

const { calls, body } = build('sfxSaved');
assert.equal(calls.length, 1, 'one call to the synth');
const [freqs, dur, type, opts] = calls[0];
assert.equal(freqs.length, 1, 'a single note: confirmations are not melodies');
assert.ok(freqs[0] > 1000, 'and a high one, because pitch is what says yes or no: ' + freqs[0]);
assert.ok(dur <= .1, 'short: ' + dur);
assert.ok(opts && opts.gain <= .09, 'quiet');
assert.equal(type, 'sine', 'the same family as the other small cues');
assert.ok(/chime\(/.test(body), 'through chime()');
assert.ok(!/AudioContext|createOscillator/.test(body), 'and no context of its own');

/* the same rule read backwards: the refusal note is the low single note, and they are not the same cue */
const no = build('sfxNo').calls[0];
assert.equal(no[0].length, 1, 'the refusal is also a single note');
assert.ok(no[0][0] < freqs[0], 'and lower than the confirmation: ' + no[0][0] + ' vs ' + freqs[0]);

/* both calendar-file lines answer */
const saved = app.slice(app.indexOf('Calendar file saved to your device') - 20, app.indexOf('Calendar file saved to your device') + 120);
assert.ok(/sfxSaved\(\)/.test(saved), 'the saved line confirms');
const failed = app.slice(app.indexOf('Could not make the calendar file') - 20, app.indexOf('Could not make the calendar file') + 140);
assert.ok(/sfxNo\(\)/.test(failed), 'and the failed line refuses in the same note as every other refusal');
