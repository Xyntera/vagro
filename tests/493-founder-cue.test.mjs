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
const others = { hop: [392, 587], drop: [294, 392, 494], pickup: [523, 659, 784, 1047, 2093, 2637] };
/* #495 proximity in cents for all three, not membership: an exact `includes` passes a note one or two hertz away that sounds
   the same, and a hertz tolerance means different things at different pitches. 40 cents is below the point where two notes read
   as the same note. */
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
for (const d of notes) {
  for (const [name, set] of Object.entries(others)) {
    for (const p of set) assert.ok(cents(d, p) > 40, 'the founder note ' + d + ' is ' + cents(d, p).toFixed(1) + ' cents from the ' + name + ' note ' + p);
    if (name === 'pickup') for (const st of [0, 2, 4, 7, 9]) {
      for (const p of set) assert.ok(cents(d, p * Math.pow(2, st / 12)) > 40, 'nor at step ' + st + ': ' + d + ' against ' + p);
    }
  }
}

/* 2. the client asks, and only the server's first answer plays it */
assert.match(appCode, /state\._founderCuePending = true;/, 'the passport asks for the cue once it knows there is a number');
assert.equal((appCode.match(/founderCue: !!state\._founderCuePending/g) || []).length, 2, 'both shapes of the ping body carry the ask');
assert.match(appCode, /if \(state\.account === account && pr && 'founderCueFirst' in pr\) \{ state\._founderCuePending = false; if \(pr\.founderCueFirst\) sfxFounder\(\); \}/, 'one reply ends the ask (#495: presence means answered), and only a true answer plays the cue');
assert.match(serverCode, /founderCueFirst: founderCueAsked \? !!founderCueFirst : undefined/, 'the server answers both polarities when the ask was processed, and omits the field when it was not');
assert.ok(!/localStorage[^\n]*founderCue|prefSet\('founderCue/.test(appCode), 'nothing about it is stored locally, which is what would play twice on a second device');

/* 3. the server writes it once and reports which request did */
assert.match(serverCode, /async markProgressFirst\(id, key\) \{/, 'the Postgres store has a first-touch write that reports the answer');
assert.match(serverCode, /WHERE id=\$1 AND NOT \(progress \? \$2\) RETURNING id/, 'the write is guarded in the statement itself, so two tabs cannot both be first');
assert.match(serverCode, /return r\.rowCount > 0;/, 'and the answer is the write, not a re-read');
assert.match(serverCode, /async markProgressFirst\(id, key\) \{ const p = data\.players\[id\]/, 'the development store answers the same question');
assert.match(serverCode, /if \(body && body\.founderCue\) \{ founderCueAsked = true; try \{ founderCueFirst = await store\.markProgressFirst\(player\.id, 'founderCue'\); \}/, 'the ping calls it on the authenticated request, and records that the ask was processed');
assert.match(serverCode, /founderCueFirst: founderCueAsked \? !!founderCueFirst : undefined, streak: streakNow != null \? streakNow : \(Number\(player\.streak\) \|\| 0\), keptDay: keptDayNow != null \? keptDayNow : \(player\.lastDay \|\| null\), today: todayNow \|\| dayOf\(Date\.now\(\) \+ \(Number\(player\.tzOffset\) \|\| 0\) \* 60000\), firstGot/, 'and the answer rides the response');
console.log('founder cue: ok');
