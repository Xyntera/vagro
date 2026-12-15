/* #506 the streak pill was the one thing on a returning player's screen that says they were here before, and it appeared
   in silence. Day one stays quiet on purpose - a first day is not a return - so the cue is for n >= 2, once per session,
   and it rides the pill becoming visible rather than the visit data arriving, because showVisit can run again on the same
   screen and a repeat would be a cue for a refresh rather than for the streak. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));

/* the cue, and it goes through the shared synth so mute, Low data, the volume row and a sleeping context all apply */
const cue = app.match(/^function sfxStreak\(\) \{[^\n]*\n/m);
assert.ok(cue, 'there is one streak cue');
assert.match(cue[0], /chime\(\[855, 1141\], \.12, 'sine'\)/, 'two short notes through chime, no private audio path');
assert.ok(!/createOscillator|AudioContext|lowData\(\)/.test(cue[0]), 'and nothing of its own: chime and the gate own those');

/* the rule: n >= 2, once per session, and only where the pill is made visible */
assert.equal((app.match(/sfxStreak\(\);/g) || []).length, 1, 'exactly one call site');
const shownAt = app.indexOf('pill.hidden = false; if (n >= 2 && !state._streakCue)');
const callAt = app.indexOf('sfxStreak();');
const hiddenAt = app.indexOf('} else pill.hidden = true;');
assert.ok(shownAt > 0 && callAt > shownAt, 'the call follows the pill being shown, so a hidden streak cannot sound');
assert.ok(hiddenAt > callAt, 'and it is inside the visible branch, before the else that hides the pill');
assert.ok(!/n >= 1 && !state\._streakCue/.test(app), 'day one stays silent: a first day is not a return');

/* the voice is clear of every number the other cues play, read out of their code with comments stripped */
const starts = [...app.matchAll(/^function (sfx[A-Za-z]+)\(/gm)].map(m => [m.index, m[1]]);
const bodyOf = (idx, name) => {
  const next = starts.find(([i]) => i > idx);
  const body = app.slice(idx, next ? next[0] : app.length);
  return body.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
};
const taken = new Set();
for (const [idx, name] of starts) {
  for (const n of bodyOf(idx, name).matchAll(/\b(\d+(?:\.\d+)?)\b/g)) {
    const v = parseFloat(n[1]);
    if (v >= 40 && v <= 8000) taken.add(v);
  }
}
const pick = app.match(/chime\(\(p\.type\.points >= 100 \? \[([\d, ]+)\] : p\.type\.points >= 25 \? \[([\d, ]+)\] : \[([\d, ]+)\]\)/);
const sparkle = app.match(/chime\(\[([\d, ]+) \* k, ([\d, ]+) \* k\], \.12/);
assert.ok(pick && sparkle, 'the pickup ladder was found');
for (const f of [...[pick[1], pick[2], pick[3]].flatMap(x => x.split(',').map(Number)), ...sparkle[1].split(',').map(Number), ...sparkle[2].split(',').map(Number)]) {
  for (const st of [0, 2, 4, 7, 9]) taken.add(f * Math.pow(2, st / 12));
}
for (const f of [855, 1141]) taken.delete(f);
assert.ok(taken.size > 25, 'the comparison set was built from the code: ' + taken.size);
for (const f of [855, 1141]) {
  const near = [...taken].map(t => [t, cents(f, t)]).sort((a, b) => a[1] - b[1])[0];
  assert.ok(near[1] >= 40, 'streak note ' + f + ' is ' + near[1].toFixed(1) + ' cents from ' + near[0].toFixed(1) + ', too close');
}
