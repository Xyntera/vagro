/* #1333 #1330 gave the returning player's welcome the invite cue's exact notes (659, 988), so a welcome and an invite were the
   same sound - two different events sharing one cue, which is the thing the sound pass exists to prevent.

   The property is general, not a list of the two pairs: no two cue functions may play the same set of notes. A test that only
   named the two pairs would miss the next one. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* every sfx* function, its body found by brace matching so a ternary chime is included */
const cues = [];
for (const m of app.matchAll(/^function (sfx[A-Za-z]+)\(/gm)) {
  const open = app.indexOf('{', m.index);
  let depth = 0, i = open;
  for (; i < app.length; i++) {
    if (app[i] === '{') depth++;
    else if (app[i] === '}') { depth--; if (!depth) break; }
  }
  const body = app.slice(open, i + 1);
  /* literal note sets only: a computed cue (pickup's f, f*1.5) is its own shape and is skipped by construction */
  const sets = [...body.matchAll(/\[([0-9][0-9.,\s]*)\]/g)].map(x => x[1].replace(/\s+/g, ''));
  if (sets.length) cues.push([m[1], sets]);
}

const bySet = new Map();
for (const [name, sets] of cues) for (const set of sets) {
  if (!bySet.has(set)) bySet.set(set, []);
  bySet.get(set).push(name);
}
const shared = [...bySet.entries()].filter(([, names]) => names.length > 1);
assert.deepEqual(shared, [], 'no two cues play the same notes: ' + JSON.stringify(shared));

/* and the palette bar the gate enforces: every note of this cue at least 40 cents from every note any other cue plays, which
   is the rule the first attempt at this fix broke (932 against the mute cue's 945, 24 cents) */
const get = n => cues.find(c => c[0] === n)[1];
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
const others = new Set();
for (const [name, sets] of cues) {
  if (name === 'sfxReturn') continue;
  for (const set of sets) for (const n of set.split(',')) others.add(Number(n));
}
for (const set of get('sfxReturn')) for (const n of set.split(',')) {
  for (const o of others) assert.ok(cents(Number(n), o) >= 40, n + ' is ' + cents(Number(n), o).toFixed(1) + ' cents from ' + o);
}

/* and the pair that did, named, so a revert of this fix cannot pass */
assert.notDeepEqual(get('sfxReturn'), get('sfxInvite'), 'a welcome is not an invite');
assert.ok(cues.length >= 15, 'the scan found the cues: ' + cues.length);
