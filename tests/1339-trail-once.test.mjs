/* #1339 the trail completion line and the #1331 cue fired on every arrival at a landmark in a finished trail, because
   showArrival runs per arrival and its only guard (_lmArrived) resets on a city change. Walking back to Big Ben replayed
   "complete. Badge earned" and the fanfare each time, and my #1331 comment claimed once per trail while the code did not.

   This runs the guarded branch for real, twice, against a stub store: the first call announces, the second does not. Fails on
   1338, where the branch has no guard and announces every time. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* found by the line it prints, then walked back to its enclosing else-if, so a change to the guard's shape (as #1344 made)
   does not break the test that checks the guard's meaning */
const lineAt = app.indexOf('complete. Badge earned in your Passport.');
assert.ok(lineAt > 0, 'the completion line exists');
const at = app.lastIndexOf('else if (', lineAt);
assert.ok(at > 0, 'the completion branch is guarded by a per-trail flag');
const open = app.indexOf('{', at);
let depth = 0, i = open;
for (; i < app.length; i++) {
  if (app[i] === '{') depth++;
  else if (app[i] === '}') { depth--; if (!depth) break; }
}
const branch = app.slice(app.indexOf('if (', at), i + 1);

const store = new Map();
const toasts = [], cues = [];
const run = new Function('prefGet', 'prefSet', 'pushToast', 'sfxTrail', 'state', 't', branch);
const t = { name: 'Riverside' };
const state = {};
const call = () => run(k => (store.has(k) ? store.get(k) : undefined), (k, v) => store.set(k, v),
  (...a) => toasts.push(a), () => cues.push(1), state, t);

call();
assert.equal(toasts.length, 1, 'the first arrival at a finished trail announces it');
assert.equal(cues.length, 1, 'and plays the cue once');
call();
assert.equal(toasts.length, 1, 'walking back does not announce it again');
assert.equal(cues.length, 1, 'and does not play the cue again');

/* per trail, not per session: a second trail still gets its own announcement */
run(k => (store.has(k) ? store.get(k) : undefined), (k, v) => store.set(k, v),
  (...a) => toasts.push(a), () => cues.push(1), state, { name: 'Coastline' });
assert.equal(toasts.length, 2, 'another trail still announces');

/* and the cue lives inside the guarded branch, so it cannot outrun the line */
assert.ok(/prefSet\('trailann:' \+ t\.name, '1'\)[\s\S]*sfxTrail\(\)/.test(branch), 'the flag is written before the cue');
