/* #1325 a daily goal completing was a toast and nothing else. The stamp, the streak, the daily drop and a badge all speak;
   the goal - the thing the daily line is telling the player to do all session - arrived in silence.

   The property: one goal gets two rising notes, the fifth gets three, the cue goes through chime() so mute, the volume pref,
   Low data and an unlocked audio context all apply, and a quiet completion stays silent because the caller is showing its own
   news (and, for a stamp, playing its own cue).

   It fails on 1324: there is no sfxGoal and the goal toast has no cue. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function sfxGoal(');
assert.ok(at > 0, 'sfxGoal exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);

/* evaluate it against a recording chime, so the shape of each call is pinned rather than its text */
const calls = [];
const run = (allDone) => new Function('chime', body + '\nreturn sfxGoal;')((...args) => calls.push(args))(allDone);

calls.length = 0; run(false);
assert.equal(calls.length, 1, 'one goal plays one cue');
const one = calls[0];
assert.equal(one[0].length, 2, 'two notes for a single goal: ' + JSON.stringify(one[0]));
assert.ok(one[0][1] > one[0][0], 'and they rise');
assert.equal(one[2], 'sine', 'through the shared synth, so it sounds like the rest of the game');

calls.length = 0; run(true);
const all = calls[0];
assert.equal(all[0].length, 3, 'three notes when the day is done: ' + JSON.stringify(all[0]));
assert.ok(all[0][2] > all[0][1] && all[0][1] > all[0][0], 'and they rise');
assert.notDeepEqual(all[0], one[0], 'the fifth goal is a different shape from the first, not the same cue again');

/* it goes through chime, which is the only path that carries mute, volume, Low data and the context check */
assert.ok(/chime\(/.test(body), 'the cue goes through chime()');
assert.ok(!/new AudioContext|createOscillator/.test(body), 'and does not open its own context');

/* the completion path calls it, and only where the toast is shown */
assert.ok(/if \(!\(opts && opts\.quiet\)\) \{ pushToast\('Goal done: ' \+ g\[1\], 'goal'\); sfxGoal\(false\); \}/.test(app),
  'one goal: the cue plays with the toast and a quiet completion stays silent');
assert.ok(/setTimeout\(\(\) => \{ pushToast\('All of today\\'s goals done\. See you tomorrow\.', 'goal'\); sfxGoal\(true\); \}, 1200\)/.test(app),
  'the day being done plays the three-note cue with its own line');
