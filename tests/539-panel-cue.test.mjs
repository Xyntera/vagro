/* Opening and closing a panel has to make a sound, and it has to be the same kind of sound as everything else.

   #198 batch 9: every button inside a panel ticked and the panel itself was silent, so the biggest tap in a first session -
   Menu, Goals, Travel, Passport, Settings - was the quietest one. This pins three things that a later edit could quietly
   undo: the panel calls the cue at all, the cue exists as a named function, and the cue obeys mute and the unlocked-context
   rule the rest of the palette obeys rather than playing through a raw AudioContext. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

assert.match(src, /function sfxPanel\(open\)/, 'the panel cue exists as a named function');
const body = src.slice(src.indexOf('function sfxPanel(open)'));
const cue = body.slice(0, body.indexOf('\nfunction '));
assert.match(cue, /if \(state\.muted \|\| lowData\(\)\) return/, 'the panel cue obeys mute and Low data like every other cue');
assert.match(cue, /const ac = audio\(\); if \(!ac \|\| ac\.state !== 'running'\) return/, 'the panel cue waits for a running context, like every other cue in the palette');

const setPanel = src.slice(src.indexOf('function setPanel(p, quiet)')); /* #548 the quiet flag for a programmatic reset */
const sp = setPanel.slice(0, setPanel.indexOf('\nfunction '));
assert.match(sp, /sfxPanel\(state\.panel !== 'none'\)/, 'setPanel fires the cue, and tells it whether the panel opened or closed');
console.log('539 panel cue: present, muted-aware, fired on open and close');

/* 3. THE PALETTE SWEEP the badge test does, applied to this cue. 288 Hz shipped because nothing swept it: it sat 35.7 cents
   from the daily drop's 294, inside the 40-cent bar the palette keeps, and the reviewer heard it before the suite did. This
   collects every note the palette plays - the numbers inside every sfx body, plus the pickup ladder transposed by the
   semitones tests/501 walks - and holds both of this cue's notes to the same 40 cents. */
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
const bodyOf = (name) => {
  const from = src.indexOf('function ' + name + '(');
  if (from < 0) return '';
  const next = src.slice(from + 10).search(/^(?:function|const|let|var)\b/m);
  return src.slice(from, next < 0 ? src.length : from + 10 + next);
};
const line = (src.match(/const a = open \? (\d+) : (\d+), b = open \? \d+ : \d+;/) || []);
assert.ok(line.length === 3, 'the panel cue states its two notes on one line');
const panelNotes = [Number(line[1]), Number(line[2])];
assert.ok(panelNotes[0] !== panelNotes[1], 'open and close are different notes');
const others = new Set();
for (const name of src.match(/function (sfx[A-Za-z]+)\(/g) || []) {
  const fn = name.match(/function (sfx[A-Za-z]+)\(/)[1];
  if (fn === 'sfxPanel') continue;
  for (const m of bodyOf(fn).matchAll(/[^\w.]((?:[2-9][0-9]{2}|[1-3][0-9]{3}))\b/g)) others.add(Number(m[1]));
}
const pick = src.match(/chime\(\(p\.type\.points >= 100 \? \[([\d, ]+)\] : p\.type\.points >= 25 \? \[([\d, ]+)\] : \[([\d, ]+)\]\)/);
if (pick) for (const grp of [pick[1], pick[2], pick[3]]) for (const f of grp.split(',').map(Number)) for (const st of [0, 2, 4, 7, 9]) others.add(f * Math.pow(2, st / 12));
assert.ok(others.size > 12, 'the comparison set came from the palette: ' + others.size + ' notes');
for (const n of panelNotes) {
  const near = [...others].map(o => [o, cents(n, o)]).sort((a, b) => a[1] - b[1])[0];
  assert.ok(near[1] >= 40, 'panel note ' + n + ' is ' + near[1].toFixed(1) + ' cents from ' + near[0].toFixed(1) + ', inside the 40-cent bar');
}
console.log('539 palette sweep: ' + panelNotes.join('/') + ' clear of ' + others.size + ' palette notes');

/* 4. the gate is a panel too. #198 batch 11: openGate is how a player leaves a city and it opened with no sound at all,
   because it does not route through setPanel. Both directions are pinned here so a later edit cannot quietly drop it. */
const gateBody = (name) => { const i = src.indexOf('function ' + name + '('); assert.ok(i > 0, name + ' exists'); const n = src.slice(i + 10).search(/^(?:function|const|let|var)\b/m); return src.slice(i, n < 0 ? src.length : i + 10 + n); };
assert.match(gateBody('openGate'), /sfxPanel\(true\)/, 'opening the gate plays the panel cue');
assert.match(gateBody('closeGate'), /sfxPanel\(false\)/, 'and closing it plays the closing one');

/* 5. #543 the menu is not a setPanel panel, so it was silent - the most-tapped control in the game. And the debounce has to
   be per direction: opening the menu calls setPanel('none') first, which fires the close tone, and a direction-blind
   debounce then dropped the open tone within 120 ms, so the menu would have sounded closed as it opened. */
/* #548 the cue no longer fires as the first statement: it fires after the setPanel('none') reset the menu performs on open, and
   that reset is quiet, so one gesture makes one tone. The order is pinned in tests/544; here the requirement is only that the
   menu plays the cue at all. */
const menuAt = src.indexOf('const setMobileMenu = open => {');
assert.ok(menuAt > 0, 'the menu setter exists');
const menuBody = src.slice(menuAt, menuAt + src.slice(menuAt).indexOf('\n  };'));
assert.match(menuBody, /try \{ sfxPanel\(open\); \}/, 'opening and closing the menu plays the panel cue');
assert.match(src, /if \(t - _panelAt < \.12 && open === _panelDir\) return; _panelAt = t; _panelDir = open;/, 'the debounce is per direction, so a close followed by an open is two sounds');
