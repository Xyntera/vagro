/* Five menu controls changed what the player sees and made no sound: first person, scene text, fullscreen, recentre and the
   zoom reset. #547 did btn-mute; #549 does these five, and fixes the panel cue's direction on the way.

   The direction is the part worth reading twice. sfxPanel's comment has always said it falls on close and rises on open, and the
   code did the opposite: opening Help played 348 -> 285 and closing it played 285 -> 348, measured on the live build. A comment
   that states an intent nothing checks is how that survives, so the intent is pinned here now. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const bodyOf = (needle, len = 1600) => {
  const at = src.indexOf(needle);
  assert.ok(at > 0, needle + ' exists');
  return src.slice(at, at + len);
};

/* 1. the panel cue's direction: open rises, close falls */
const panel = bodyOf('function sfxPanel(open)', 3000);
assert.match(panel, /const a = open \? 285 : 348, b = open \? 348 : 285;/, 'opening rises and closing falls');
const line = panel.match(/const a = open \? (\d+) : (\d+), b = open \? \d+ : \d+;/);
assert.ok(Number(line[1]) < Number(line[2]), 'the open note is the lower one, so open is the rise');

/* 2. the toggle cue exists, and it obeys the ordinary gate rather than needing an exception */
const toggle = bodyOf('function sfxToggle(on)', 900);
assert.match(toggle, /if \(state\.muted \|\| lowData\(\)\) return/, 'the toggle cue obeys mute and Low data like every other cue');
assert.match(toggle, /const a = on \? 1820 : 1965, b = on \? 1965 : 1820;/, 'on rises, off falls');

/* 3. each of the five controls fires a cue */
assert.match(src, /\$\('btn-view'\)\.onclick = \(\) => \{ toggleFP\(\); try \{ sfxToggle\(cam\.fp\); \}/, 'first person sounds with the mode it entered');
assert.match(src, /sceneDetails\.onclick=\(\)=>\{const hidden=document\.body\.classList\.toggle\('lk-scene-text-hidden'\);try \{ sfxToggle\(!hidden\); \}/, 'scene text sounds');
assert.match(src, /try \{ sfxToggle\(isF\(\)\); \}/, 'fullscreen sounds on a real change');
assert.match(src, /recenter\.onclick=\(\)=>\{ try \{ sfxTick\(\); \} catch \(e\) \{\} recenterView\(\); \}/, 'recentre ticks');
assert.match(src, /\$\('camera-distance-reset'\)\.addEventListener\('click',e=>\{e\.stopPropagation\(\);try \{ sfxTick\(\); \}/, 'and the zoom reset ticks');

/* 4. palette sweep, the same 40-cent bar: both new notes clear every other note in the file */
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
const others = new Set();
for (const name of src.match(/function (sfx[A-Za-z]+)\(/g) || []) {
  const fn = name.match(/function (sfx[A-Za-z]+)\(/)[1];
  if (fn === 'sfxToggle') continue;
  const from = src.indexOf('function ' + fn + '(');
  const next = src.slice(from + 10).search(/^(?:function|const|let|var)\b/m);
  const body = src.slice(from, next < 0 ? src.length : from + 10 + next);
  for (const m of body.matchAll(/[^\w.]((?:[2-9][0-9]{2}|[1-3][0-9]{3}))\b/g)) others.add(Number(m[1]));
}
const pick = src.match(/chime\(\(p\.type\.points >= 100 \? \[([\d, ]+)\] : p\.type\.points >= 25 \? \[([\d, ]+)\] : \[([\d, ]+)\]\)/);
if (pick) for (const grp of [pick[1], pick[2], pick[3]]) for (const f of grp.split(',').map(Number)) for (const st of [0, 2, 4, 7, 9]) others.add(f * Math.pow(2, st / 12));
for (const n of [1820, 1965]) {
  const near = [...others].map(o => [o, cents(n, o)]).sort((a, b) => a[1] - b[1])[0];
  assert.ok(near[1] >= 40, 'toggle note ' + n + ' is ' + near[1].toFixed(1) + ' cents from ' + near[0].toFixed(1));
}
console.log('545 mode cues: panel direction pinned, toggle cue gated, five controls wired, 1820/1965 clear of ' + others.size + ' palette notes');
