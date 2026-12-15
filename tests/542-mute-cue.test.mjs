/* The Sound toggle is the one control that governs every other cue, and it was silent in both directions.

   #547 measured first: the menu audit taps every control in the menu and listens; btn-mute was one of seven that made no
   sound. Muting it left the player with nothing but the label under their thumb changing, which is the worst place in the
   game to be unsure a tap landed, because the next thing they hear (or do not) is everything else.

   This pins the three things a later edit could quietly undo: the cue exists as a named function, it is fired with the state
   the player just entered, and it deliberately bypasses the mute gate while still obeying Low data and the unlocked-context
   rule - a cue that respected state.muted could never confirm muting. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

const bodyOf = (name) => {
  const from = src.indexOf('function ' + name + '(');
  assert.ok(from > 0, name + ' exists as a named function');
  const next = src.slice(from + 10).search(/^(?:function|const|let|var)\b/m);
  return src.slice(from, next < 0 ? src.length : from + 10 + next);
};
const cue = bodyOf('sfxMute');

assert.match(cue, /if \(lowData\(\)\) return/, 'the mute cue obeys Low data like every other cue');
assert.match(cue, /const ac = audio\(\); if \(!ac \|\| ac\.state !== 'running'\) return/, 'and waits for a running context');
assert.ok(!/state\.muted \|\|/.test(cue), 'and does not consult the mute gate: a cue that respected it could never confirm muting');

/* the toggle fires it with the state it just entered, after the flip, so the falling note is "off" and the rising one "on" */
assert.match(src, /state\.muted = !state\.muted;[^\n]*try \{ sfxMute\(state\.muted\); \}/, 'btn-mute fires the cue with the new state');

/* the Settings panel's sound row routes through the same onclick, so it inherits the cue; pin that it still does */
assert.match(src, /\$\('st-sound'\)\.onclick = \(\) => \{ \$\('btn-mute'\)\.onclick\(\);/, 'the Settings sound row goes through btn-mute');

/* palette sweep, the bar tests/501 and tests/539 keep: every note in the cue at least 40 cents from every other palette note */
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
const others = new Set();
for (const name of src.match(/function (sfx[A-Za-z]+)\(/g) || []) {
  const fn = name.match(/function (sfx[A-Za-z]+)\(/)[1];
  if (fn === 'sfxMute') continue;
  for (const m of bodyOf(fn).matchAll(/[^\w.]((?:[2-9][0-9]{2}|[1-3][0-9]{3}))\b/g)) others.add(Number(m[1]));
}
const pick = src.match(/chime\(\(p\.type\.points >= 100 \? \[([\d, ]+)\] : p\.type\.points >= 25 \? \[([\d, ]+)\] : \[([\d, ]+)\]\)/);
if (pick) for (const grp of [pick[1], pick[2], pick[3]]) for (const f of grp.split(',').map(Number)) for (const st of [0, 2, 4, 7, 9]) others.add(f * Math.pow(2, st / 12));
assert.ok(others.size > 12, 'the comparison set came from the palette: ' + others.size + ' notes');
const line = src.match(/const a = nowMuted \? (\d+) : (\d+), b = nowMuted \? \d+ : \d+;/);
assert.ok(line, 'the mute cue states its two notes on one line');
const notes = [Number(line[1]), Number(line[2])];
assert.notEqual(notes[0], notes[1], 'muting and unmuting are different notes');
for (const n of notes) {
  const near = [...others].map(o => [o, cents(n, o)]).sort((a, b) => a[1] - b[1])[0];
  assert.ok(near[1] >= 40, 'mute note ' + n + ' is ' + near[1].toFixed(1) + ' cents from ' + near[0].toFixed(1) + ', inside the 40-cent bar');
}
console.log('542 mute cue: present, bypasses the mute gate on purpose, Low data respected, ' + notes.join('/') + ' clear of ' + others.size + ' palette notes');
