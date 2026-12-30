/* #1534 THE TODAY MARKER NEVER SITS ON A FINISHED ROW.

   Photographed, not reasoned: the all-done day with the day's goal held produced one row carrying a struck-through label, an orange
   Done and an orange TODAY badge in the same corner. The HUD releases a held goal the moment it is done; the panel did not, so the
   two surfaces disagreed for the tick between finishing the goal and the HUD letting go.

   The two branches below are the panel's two sources: the server's rows (#1522) and the client's own list before the first answer.
   app.js is a browser module, so this is a fence around the rule rather than a driven test - the driven evidence is the capture in
   the PR: `marked-done` before this change reported one marked row, after it reports none. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the server-row branch marks only a row the server has not finished', () => {
  /* #1547 added the day condition in front of the finished check; the property is unchanged - a finished row is never marked */
  assert.match(app, /const feat = \(state\._dailyKey && state\._dailyKeyDay === srv\.day && srv\.rows\.some\(r => r\.key === state\._dailyKey && !r\.done\)\) \? state\._dailyKey : null;/,
    'the marked row must be held for this day and unfinished');
});

test('the local branch marks only a goal the day has not finished', () => {
  assert.match(app, /const heldDone = !!\(heldGoal && \(Math\.min\(s\.n\[heldGoal\[0\]\] \|\| 0, heldGoal\[2\]\)\) >= heldGoal\[2\]\);/,
    'a held goal at or past its need is done');
  assert.match(app, /const feat = \(state\._dailyKey && state\._dailyKeyDay === s\.day && !heldDone && offeredKeys\.has\(state\._dailyKey\)\)/,
    'and a done goal is not marked on this branch either, nor one from another day');
});

test('neither branch marks a row without asking whether it is done', () => {
  const marks = app.match(/const feat = .*/g) || [];
  assert.equal(marks.length, 2, 'the panel has exactly two feat computations');
  for (const m of marks) assert.match(m, /done|heldDone/i, 'every feat computation consults the done state: ' + m.slice(0, 90));
});
