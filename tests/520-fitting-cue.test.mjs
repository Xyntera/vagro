/* #520 the Style Pavilion's fitting room is the only action on the Sydney outing and it was silent. The handler opens the
   Look panel and records the first stop, so the panel appearing is the entire answer to the tap.

   Same rules as the other cues (#501/#506/#519): one definition, one call, on the click handler rather than a repaint, and
   through safeSfx so a suspended audio context cannot break the panel it opens. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const defs = [...app.matchAll(/function sfxFitting\(\) \{([^\n]*)\}/g)];
assert.equal(defs.length, 1, 'one sfxFitting definition, found ' + defs.length);
assert.match(defs[0][1], /chime\(\[587, 784\], \.09, 'sine', \{ gain: \.12 \}\)/, 'a short rising two-note through the shared synth: ' + defs[0][1].trim());

const calls = [...app.matchAll(/safeSfx\(sfxFitting\)/g)];
assert.equal(calls.length, 1, 'called exactly once, found ' + calls.length);

const handler = app.split('\n').find(l => l.includes('safeSfx(sfxFitting)'));
assert.ok(handler.includes("clothingAction.onclick"), 'from the fitting-room handler itself: ' + handler.trim().slice(0, 90));
assert.ok(handler.includes("setPanel('look')") && handler.includes("outing.record('fitting')"), 'in the same branch that opens the panel and records the stop, so the cue cannot fire for a tap that did nothing');
assert.ok(!/addEventListener\([^)]*sfxFitting/.test(app), 'not on a repaint path');

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
assert.ok(!/fitting-(sound|audio)/.test(html), 'no new control for it');
console.log('fitting cue: ok');
