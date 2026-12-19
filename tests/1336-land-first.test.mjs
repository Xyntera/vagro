/* #1336 "Land first." is the answer to a tap the player made on purpose - getting in or out of a vehicle while in the air - and
   it was the last refusal class with no sound, while the ride and invite refusals already speak.

   The property is still the one rule: every refusal sounds the same. Fails on 1335: these four branches are silent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const lines = [...app.matchAll(/pushToast\('Land first[^']*',\s*'(?:fly|park)'\);/g)];
assert.equal(lines.length, 4, 'four land-first branches');
for (const m of lines) {
  const line = app.slice(m.index, m.index + m[0].length + 40);
  assert.ok(/sfxNo\(\)/.test(line), 'each one refuses in the shared note: ' + m[0].slice(0, 40));
}

/* a floor, not a count: the next refusal wired in must not have to edit this file */
assert.ok((app.match(/sfxNo\(\)/g) || []).length >= 12, 'no refusal site lost its cue');
