/* #500 the water was the last frequent action with no sound of its own.

   The #198 audit found the swim had a visual and no audio: splashStep draws a ring on every stroke, the avatar rides .45
   lower, and the only audio anywhere near it was the footstep buffer, which does not run while swimming. So stepping into
   the sea or a pool looked wet and sounded like nothing.

   The cue is one burst on the dry-to-water edge, not a loop: a stroke that hisses forever is worse than silence, and the
   edge is already detected for the exit toast, so the call rides the existing transition rather than adding a second
   notion of "am I in the water".

   What this cannot see: a headless rig has no speakers, so this pins that the cue exists, that it is gated like every other
   cue, and that it fires on the edge rather than per frame. Nothing here says the sound is right. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the cue exists and goes through the shared gate, so mute, Low data and an unlocked context gate it as they gate the rest */
assert.match(app, /^function sfxSplash\(\) \{/m, 'there is one splash cue');
const splash = app.slice(app.indexOf('function sfxSplash() {'), app.indexOf('function sfxThunder() {'));
assert.ok(splash.length > 200, 'the cue body was found, not an empty slice');
assert.match(splash, /const ac = sfxGate\(\); if \(!ac\) return;/, 'it asks the shared gate first');
assert.ok(!/new \(window\.AudioContext|createOscillator/.test(splash), 'it does not open its own audio path');
assert.ok(!/lowData\(\)/.test(splash), 'the Low data policy is the gate\'s job, not the cue\'s (#490)');

/* it is water, not weather: filtered noise that closes inside a third of a second, and it does not loop */
assert.match(splash, /createBuffer\(1, len, ac\.sampleRate\)/, 'it is a noise buffer');
assert.match(splash, /f\.type = 'bandpass'/, 'band-passed, so it sits above the thunder\'s rumble');
assert.match(splash, /Math\.floor\(ac\.sampleRate \* \.3\)/, 'a third of a second long');
assert.match(splash, /exponentialRampToValueAtTime\(\.0001, t \+ \.28\)/, 'and it is silent by .28 s');
assert.ok(!/\.loop = true/.test(splash), 'never a loop');

/* it fires on the edge, once per entry: the transition block already exists for the exit toast, so the call rides it */
const calls = app.match(/sfxSplash\(\);/g) || [];
assert.equal(calls.length, 1, 'exactly one call site, and it is the edge: ' + calls.length);
const edge = app.match(/^.*if \(swimming !== !!state\._swim\).*$/m);
assert.ok(edge, 'the swim transition line exists');
assert.match(edge[0], /if \(swimming\) \{/, 'and the splash sits inside the entry half of it');
assert.match(edge[0], /sfxSplash\(\);/, 'so it fires on the dry-to-water step');
assert.ok(!/splashStep[\s\S]{0,600}sfxSplash/.test(app), 'and not from splashStep, which runs every stroke');

/* the thing being fixed: splashStep was visual only, and still is - the sound lives at the edge, not in the stroke */
const step = app.slice(app.indexOf('function splashStep('), app.indexOf('function splashStep(') + 700);
assert.ok(step.length > 100, 'splashStep was found');
assert.ok(!/chime|sfx|Audio/.test(step), 'splashStep still draws rings and nothing else, so the stroke cannot become a hiss');
