/* #1345 sfxSaved was one note at 1319, which is exactly sfxGoal's third note and also sits inside the pickup's jitter band.
   A single-note cue has nothing but its pitch to tell it apart, so that is the one kind of cue that must be clear of
   everything else - and the doc claimed the bar while the code did not meet it.

   The property, enforced over every single-note cue rather than the one that broke: a cue that plays one literal note holds at
   least 40 cents from every note any other cue plays, and from the whole pickup band. Fails on 1344, where sfxSaved is 1319. */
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

/* the pickup's real band, computed from its base and spread */
const pick = bodyOf(app.indexOf('function sfxPickup('));
const base = Number(pick.match(/const f = (\d+)/)[1]);
const spread = Number(pick.match(/Math\.random\(\) - 0\.5\) \* ([0-9.]+)/)[1]);
const band = [[base * (1 - spread / 2), base * (1 + spread / 2)], [base * 1.5 * (1 - spread / 2), base * 1.5 * (1 + spread / 2)]];

const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
const single = cues.filter(([, sets]) => sets.length === 1 && !sets[0].includes(','));
assert.ok(single.length >= 2, 'the single-note cues are found: ' + single.map(c => c[0]).join(', '));

for (const [name, sets] of single) {
  const note = Number(sets[0]);
  for (const [other, osets] of cues) {
    if (other === name) continue;
    for (const set of osets) for (const n of set.split(',')) {
      assert.ok(cents(note, Number(n)) >= 40, name + ' at ' + note + ' is ' + cents(note, Number(n)).toFixed(1) + ' cents from ' + other + ' ' + n);
    }
  }
  for (const [lo, hi] of band) {
    assert.ok(note < lo || note > hi, name + ' at ' + note + ' sits inside the pickup band ' + lo.toFixed(1) + '-' + hi.toFixed(1));
    assert.ok(cents(note, lo) >= 40 && cents(note, hi) >= 40, name + ' at ' + note + ' is too close to the pickup band edge');
  }
}

/* named, so a revert to the colliding note cannot pass */
const saved = Number(cues.find(c => c[0] === 'sfxSaved')[1][0]);
assert.notEqual(saved, 1319, 'the confirmation is not the goal chime note');
assert.ok(!cues.find(c => c[0] === 'sfxGoal')[1].some(s => s.split(',').map(Number).includes(saved)), 'and not any note of the goal chime');
