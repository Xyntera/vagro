/* #1534 THE TODAY MARKER NEVER SITS ON A FINISHED ROW.

   Photographed, not reasoned: the all-done day with the day's goal held produced one row carrying a struck-through label, an orange
   Done and an orange TODAY badge in the same corner. The HUD releases a held goal the moment it is done; the panel did not, so the
   two surfaces disagreed for the tick between finishing the goal and the HUD letting go.

   The two branches below are the panel's two sources: the server's rows (#1522) and the client's own list before the first answer.
   app.js is a browser module, so this is a fence around the rule rather than a driven test - the driven evidence is the capture in
   the PR: `marked-done` before this change reported one marked row, after it reports none.

   READ THIS BEFORE TIDYING THE TWO feat LINES: the fences are expression-exact, so hoisting the comparison into a named local with
   identical behaviour turns them red. That is the safe direction and it is on purpose - a fence that cannot tell a revert from a
   refactor would not be a fence. The drive (ops/rig/stub-render.mjs rollover, which exits 7 when a finished day marks a row) is the
   BEHAVIOURAL guard; these fences are the REVERT ALARM. A red fence here is not evidence of a behaviour change, and the drive
   staying green is the thing that says the behaviour still holds. */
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

test('each branch asks the finished question in its own terms, and a missing question goes red', () => {
  /* #1555 THE THIRD TEST USED TO COUNT. It asserted there were two feat computations and that each mentioned done or heldDone,
     which stayed green under both mutations the reader ran: deleting the check still leaves the word somewhere in the line, and
     the count is a fact about the file rather than about the rule. It now names the QUESTION each branch has to ask - the server
     branch must require `!r.done` on the row it marks, the local branch must require `!heldDone` - so removing either check from
     the expression turns this red. Expression-exact like the fences above, with the same trade: a refactor goes red, a revert goes
     red, and neither can pass by accident. */
  const marks = app.match(/const feat = .*/g) || [];
  assert.equal(marks.length, 2, 'the panel has exactly two feat computations');
  const server = marks.find((m) => /srv\.rows/.test(m));
  const local = marks.find((m) => /offeredKeys/.test(m));
  assert.ok(server && local, 'one branch reads the server rows, the other the local list');
  assert.match(server, /srv\.rows\.some\(r => r\.key === state\._dailyKey && !r\.done\)/,
    'the server branch marks a row only when that row is unfinished: ' + server.slice(0, 120));
  assert.match(local, /!heldDone/, 'the local branch marks a goal only when it is unfinished: ' + local.slice(0, 120));
});
