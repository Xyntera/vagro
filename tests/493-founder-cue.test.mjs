/* #198 batch 8: the founder number is a once-ever moment, and the gate that makes it once-ever has to be server-side.

   Main, 4:46am: "it should be audible the first time and never again, so if the trigger can fire twice - a reload, a second
   device, a rejoin - gate it on something server-side rather than on a local flag ... A once-ever moment that plays twice is
   worse than one that plays late."

   The client asks on the authenticated ping, the server writes one first-touch key and answers whether THAT request set it,
   and only that answer plays the cue. A local mark would play again on a second device; this cannot. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const appCode = strip(app), serverCode = strip(server);

/* 1. the cue, and its own voice */
assert.match(app, /^function sfxFounder\(\) \{/m, 'there is one founder cue');
const fn = app.slice(app.indexOf('function sfxFounder() {'), app.indexOf('function sfxDrop() {'));
assert.match(fn, /chime\(\[220, 277, 330, 415\], \.5, 'sine'\);/, 'four sines rising from 220, through the shared synth');
const notes = [220, 277, 330, 415];
const others = { hop: [392, 587], drop: [294, 392, 494], pickup: [523, 659, 784, 1047] };
for (const d of notes) {
  assert.ok(!others.hop.includes(d), 'the founder cue does not share a note with the hop: ' + d);
  assert.ok(!others.drop.includes(d), 'nor with the drop: ' + d);
  for (const k of [0, 2, 4, 7, 9].map(st => Math.pow(2, st / 12))) {
    for (const p of others.pickup) assert.ok(Math.abs(d - p * k) > 6, 'nor with the pickup at k=' + k.toFixed(3) + ': ' + d);
  }
}

/* 2. the client asks, and only the server's first answer plays it */
assert.match(appCode, /state\._founderCuePending = true;/, 'the passport asks for the cue once it knows there is a number');
assert.equal((appCode.match(/founderCue: !!state\._founderCuePending/g) || []).length, 2, 'both shapes of the ping body carry the ask');
assert.match(appCode, /if \(state\.account === account && pr && pr\.founderCueFirst\) \{ state\._founderCuePending = false; sfxFounder\(\); \}/, 'and the cue plays only on the server saying this ping was the first');
assert.ok(!/localStorage[^\n]*founderCue|prefSet\('founderCue/.test(appCode), 'nothing about it is stored locally, which is what would play twice on a second device');

/* 3. the server writes it once and reports which request did */
assert.match(serverCode, /async markProgressFirst\(id, key\) \{/, 'the Postgres store has a first-touch write that reports the answer');
assert.match(serverCode, /WHERE id=\$1 AND NOT \(progress \? \$2\) RETURNING id/, 'the write is guarded in the statement itself, so two tabs cannot both be first');
assert.match(serverCode, /return r\.rowCount > 0;/, 'and the answer is the write, not a re-read');
assert.match(serverCode, /async markProgressFirst\(id, key\) \{ const p = data\.players\[id\]/, 'the development store answers the same question');
assert.match(serverCode, /if \(body && body\.founderCue\) \{ try \{ founderCueFirst = await store\.markProgressFirst\(player\.id, 'founderCue'\); \}/, 'the ping calls it on the authenticated request');
assert.match(serverCode, /founderCueFirst: founderCueFirst \|\| undefined, firstGot/, 'and the answer rides the response');
console.log('founder cue: ok');
