/* #1333 #1330 gave the returning player's welcome the invite cue's exact notes (659, 988), so a welcome and an invite were the
   same sound - two different events sharing one cue, which is the thing the sound pass exists to prevent.

   WHAT THIS CHECKS, AND WHAT IT DOES NOT. The real property is (1): no two cue functions may play the same set of notes. That
   is checked for every cue that spells its notes out. It is NOT a general 40-cent palette bar - the shipped palette shares
   exact notes across cues on purpose (a single note inside a longer figure is not the same cue), so a global 40-cent rule
   would be false and would have to be deleted the first time it ran. The 40-cent bar below applies only to the two-note
   welcome, which has nothing but its notes to tell it apart.

   (2) covers the cue that spells nothing out: sfxPickup is computed from a base and a random spread, so a regex over literal
   note arrays skips it - which is how #1333's first version left it outside every check while its comment claimed otherwise.
   Its band is computed here from the source, and its closest approach to any other note is pinned, because that distance is
   the thing a future change to the spread would move. It is 2.8 cents from the streak note today and deliberately so: a
   triangle blip at .055s and a sine pair at .12s are not confusable, and the jitter is what stops five pickups in a row
   beating against each other (#490). If someone widens the spread, this fails and the decision gets made again on purpose.

   Fails on 1332, where the welcome still plays the invite's notes. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const bodyOf = (from) => {
  const open = app.indexOf('{', from);
  let depth = 0, i = open;
  for (; i < app.length; i++) {
    if (app[i] === '{') depth++;
    else if (app[i] === '}') { depth--; if (!depth) break; }
  }
  return app.slice(open, i + 1);
};

const cues = [];
for (const m of app.matchAll(/^function (sfx[A-Za-z]+)\(/gm)) {
  const body = bodyOf(m.index);
  const sets = [...body.matchAll(/\[([0-9][0-9.,\s]*)\]/g)].map(x => x[1].replace(/\s+/g, ''));
  if (sets.length) cues.push([m[1], sets]);
}
const get = n => cues.find(c => c[0] === n)[1];

/* (1) no two cues play the same set of notes */
const bySet = new Map();
for (const [name, sets] of cues) for (const set of sets) {
  if (!bySet.has(set)) bySet.set(set, []);
  bySet.get(set).push(name);
}
const shared = [...bySet.entries()].filter(([, names]) => names.length > 1);
assert.deepEqual(shared, [], 'no two cues play the same notes: ' + JSON.stringify(shared));
assert.notDeepEqual(get('sfxReturn'), get('sfxInvite'), 'a welcome is not an invite');
assert.ok(cues.length >= 15, 'the scan found the cues: ' + cues.length);

/* the bar the two-note welcome is held to, because it has nothing else to separate it */
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
const literal = new Set();
for (const [name, sets] of cues) {
  if (name === 'sfxReturn') continue;
  for (const set of sets) for (const n of set.split(',')) literal.add(Number(n));
}
for (const set of get('sfxReturn')) for (const n of set.split(',')) {
  for (const o of literal) assert.ok(cents(Number(n), o) >= 40, n + ' is ' + cents(Number(n), o).toFixed(1) + ' cents from ' + o);
}

/* (2) the computed cue is inside the check, not skipped */
const pick = bodyOf(app.indexOf('function sfxPickup('));
const base = Number(pick.match(/const f = (\d+)/)[1]);
const spread = Number(pick.match(/Math\.random\(\) - 0\.5\) \* ([0-9.]+)/)[1]);
const low = [base * (1 - spread / 2), base * (1 + spread / 2)];
const high = [low[0] * 1.5, low[1] * 1.5];
let closest = { c: 1e9 };
for (const [name, sets] of cues) {
  if (name === 'sfxPickup') continue;
  for (const set of sets) for (const v of set.split(',')) {
    for (const b of [...low, ...high]) {
      const c = cents(b, Number(v));
      if (c < closest.c) closest = { c, name, v, b };
    }
  }
}
assert.ok(closest.c > 2 && closest.c < 4,
  'the pickup band sits just inside the palette bar by design and must not drift: ' + closest.c.toFixed(2) + ' cents from ' + closest.name + ' ' + closest.v);
