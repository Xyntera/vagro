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
assert.match(hop, /chime\(\[392, 587\], \.1, 'sine'\);/, 'and it is two oscillators through chime, which carries the mute and volume gates');
assert.match(hop, /if \(lowData\(\)\) return;/, 'and it respects Low data, the rule sfxThud established for every cue');
assert.ok(!/createOscillator|AudioContext/.test(hop), 'it does not open its own audio path');

/* it sounds on the fire, not on the press: a buffered press that never fires must stay silent */
const flush = app.slice(app.indexOf('function flushJump(now) {'), app.indexOf('function updatePlayer(dt) {'));
assert.ok(flush.length > 100, 'the jump flush is the function under test');
assert.match(flush, /if \(!d\.fire\) return;/, 'a press that does not fire returns before anything else happens');
const fireAt = flush.indexOf('sendEmote(\'jump\');');
const cueAt = flush.indexOf('sfxHop();');
assert.ok(fireAt > 0 && cueAt > fireAt, 'the cue comes after the hop actually starts, got ' + fireAt + ' and ' + cueAt);
assert.ok(flush.indexOf('if (!d.fire) return;') < cueAt, 'and only past the early return');

/* the other cues are untouched: this adds one call site, it does not move the existing ones */
assert.equal((app.match(/sfxStamp\(\)/g) || []).length, 2, 'the stamp cue is still called where it was');
console.log('jump cue: ok');
