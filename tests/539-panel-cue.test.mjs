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
assert.match(cue, /ac\.resume\(\)\.catch/, 'a suspended context is resumed rather than dropped: the first tap of a session creates the context suspended, and returning early made the first panel the only silent one');

const setPanel = src.slice(src.indexOf('function setPanel(p)'));
const sp = setPanel.slice(0, setPanel.indexOf('\nfunction '));
assert.match(sp, /sfxPanel\(state\.panel !== 'none'\)/, 'setPanel fires the cue, and tells it whether the panel opened or closed');
console.log('539 panel cue: present, muted-aware, fired on open and close');
