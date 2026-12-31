/* #198 batch 7: the hop had no cue at all.

   The audit on #198 found the jump was the most-pressed action in the game and the quietest: flushJump fired the hop and
   sent the emote with no sound anywhere near it, and the only sfxThud call in the file belongs to the football module. The
   cue goes through the shared chime(), so mute, the volume preference and an audio context that has not been unlocked all
   gate it exactly as they gate every other cue.

   What this cannot see: a headless rig has no speakers, so this pins that the call happens on the right branch and nothing
   about whether the sound is right. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the cue exists, and it is built from the shared synth rather than its own audio context */
assert.match(app, /^function sfxHop\(\) \{/m, 'there is one hop cue');
const hop = app.slice(app.indexOf('function sfxHop() {'), app.indexOf('function sfxThud() {'));
assert.match(hop, /chime\(\[392, 587\], \.1, 'sine', \{ detune: \(Math\.random\(\) \* 2 - 1\) \* 12 \}\);/, 'and it is two oscillators through chime, with a few cents of detune per fire');
assert.ok(!/lowData\(\)/.test(hop), 'the Low data gate is not the cue\'s job any more: chime() carries it (#490)');
assert.ok(!/createOscillator|AudioContext/.test(hop), 'it does not open its own audio path');

/* it sounds on the fire, not on the press: a buffered press that never fires must stay silent */
const flush = app.slice(app.indexOf('function flushJump(now) {'), app.indexOf('function updatePlayer(dt) {'));
assert.ok(flush.length > 100, 'the jump flush is the function under test');
assert.match(flush, /if \(!d\.fire\) return;/, 'a press that does not fire returns before anything else happens');
const fireAt = flush.indexOf('sendEmote(\'jump\');');
const cueAt = flush.indexOf('sfxHop();');
assert.ok(fireAt > 0 && cueAt > fireAt, 'the cue comes after the hop actually starts, got ' + fireAt + ' and ' + cueAt);
assert.ok(flush.indexOf('if (!d.fire) return;') < cueAt, 'and only past the early return');

/* #490 the policy lives on the synth, with one named exception */
const chime = app.slice(app.indexOf('function chime(freqs, dur, type, opts) {'), app.indexOf('function sfxTick() {'));
assert.match(chime, /if \(state\.muted \|\| lowData\(\)\) return;/, 'chime refuses under Low data, with no way to opt out');
assert.ok(!/ignoreLowData/.test(app), 'and there is no escape hatch: an unused flag is a mechanism that looks used (#492)');
assert.match(chime, /if \(opts && opts\.detune\) o\.detune\.value = opts\.detune;/, 'and it can detune a fire in cents');
/* #501 the gate grew a suspended-context rule (a cue that fires after a wallet confirmation can find the context asleep,
   and a late clump is worse than silence), so this asserts the gate's shape rather than one exact line: the mute and Low
   data policy, the audio it hands back, and the state check that came with it. */
const gate = app.match(/^function sfxGate\(\) \{[^\n]*$/m);
assert.ok(gate, 'the cues that build their own oscillators share one gate');
assert.match(gate[0], /if \(state\.muted \|\| lowData\(\)\) return null;/, 'which carries the mute and Low data policy');
assert.match(gate[0], /const ac = audio\(\);/, 'and opens the one audio context');
assert.match(gate[0], /ac\.state !== 'running'\) return null; return ac;/, 'and refuses a suspended context instead of playing late');
const tick = app.slice(app.indexOf('function sfxTick() {'), app.indexOf('function sfxTick() {') + 600);
assert.ok(!/lowData\(\)/.test(tick.split('\n')[1] || ''), 'the UI tick is the named exception: it is the one cue a player asks for by touching the interface');
/* #1585 SWEEP, deleted: this matched a COMMENT. What it used to claim: that the UI tick's exemption from the Low data policy is
   written down where it lives. The exemption itself is pinned on the line above, on the tick's own code. */

/* the other cues are untouched: this adds one call site, it does not move the existing ones */
assert.equal((app.match(/sfxStamp\(\)/g) || []).length, 2, 'the stamp cue is still called where it was');
console.log('jump cue: ok');
