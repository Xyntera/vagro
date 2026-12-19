/* #1344 #1339 guarded the once-per-trail announcement with a pref, and prefSet swallows a failed write while prefGet returns
   the default. With storage blocked - Safari private mode, quota, storage switched off - the guard reads empty every time and
   the same trail announces on every arrival, which is the defect #1339 was written to fix. Same class as #1322's share window.

   This runs the real branch against a store that refuses every write, three times, and requires one announcement. Fails on
   1343, where the branch trusts the pref alone. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the completion branch, found by the line it prints, then walked back to its enclosing else-if and brace-matched */
const line = app.indexOf("complete. Badge earned in your Passport.");
assert.ok(line > 0, 'the completion line exists');
const start = app.lastIndexOf('else if (', line);
assert.ok(start > 0, 'and it is inside a guarded branch');
const open = app.indexOf('{', start);
let depth = 0, i = open;
for (; i < app.length; i++) {
  if (app[i] === '{') depth++;
  else if (app[i] === '}') { depth--; if (!depth) break; }
}
const branch = app.slice(app.indexOf('if (', start), i + 1);
const run = new Function('prefGet', 'prefSet', 'pushToast', 'sfxTrail', 'state', 't', branch);

/* a store that fails every write, the way private mode does */
const toasts = [], cues = [];
const state = {};
const t = { name: 'Riverside' };
const call = () => run(() => '', () => { /* write fails silently, as prefSet does */ },
  (...a) => toasts.push(a), () => cues.push(1), state, t);

call(); call(); call();
assert.equal(toasts.length, 1, 'three arrivals at the same finished trail announce once');
assert.equal(cues.length, 1, 'and play the cue once');
assert.ok(state._trailAnn && state._trailAnn.Riverside === 1, 'the session remembers it in memory, not only in storage');

/* a different trail still announces, so the fallback is per trail */
call();
assert.equal(toasts.length, 1, 'still one for the same trail');
run(() => '', () => {}, (...a) => toasts.push(a), () => cues.push(1), state, { name: 'Coastline' });
assert.equal(toasts.length, 2, 'and another trail gets its own');
