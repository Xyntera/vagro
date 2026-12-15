/* #519 the invite panel was silent. The code arrives after a round trip, so on a slow connection the panel's text changing
   is the only signal that the tap did anything - and text changing is not a signal a player notices.

   The rules this pins are the ones the other cues already follow (#501/#506): one cue per action, through safeSfx so a
   suspended audio context cannot break the panel, and never on a re-render. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* one definition, using the shared synth, quiet */
const defs = [...app.matchAll(/function sfxInvite\(\) \{([^\n]*)\}/g)];
assert.equal(defs.length, 1, 'one sfxInvite definition, found ' + defs.length);
assert.match(defs[0][1], /chime\(\[659, 988\], \.1, 'sine', \{ gain: \.13 \}\)/, 'it is a short rising two-note through the shared synth: ' + defs[0][1].trim());

/* fired once, from the success path where the code arrives */
const calls = [...app.matchAll(/safeSfx\(sfxInvite\)/g)];
assert.equal(calls.length, 1, 'called exactly once, found ' + calls.length);
const line = app.split('\n').find(l => l.includes('safeSfx(sfxInvite)'));
assert.ok(line.includes("inviteSet('invite-code', r.code)"), 'and from the branch where the code has arrived, not from the tap: ' + line.trim().slice(0, 100));
assert.ok(line.includes('_inviteLink ='), 'after the link is built, so the cue never announces a code the panel does not have');

/* through safeSfx, which is the guard that keeps a suspended context from throwing into the panel */
assert.match(app, /function safeSfx\(fn\)/, 'safeSfx still exists and is what wraps it');
assert.ok(!/try \{[^}]*sfxInvite\(\)/.test(app), 'it is not called raw inside a try');

/* and nothing new was added to the panel's markup: the cue is the only change */
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
assert.ok(!/invite-(sound|audio)/.test(html), 'no new control for it');
console.log('invite cue: ok');
