/* #1343 #1338 made bumpGoal refuse a goal that is not offered, and the Goals panel kept drawing every goal from GOALS. So a
   solo player opening the panel saw "Say hello in chat 0/1" - a row that could never move while they were alone, with nothing
   on screen saying why - and on a day the rotation landed on chat it was marked as today's goal while the slot showed another.
   The same defect #1324 fixed on the pill, on a different surface.

   The property: the panel is a view of the same set. A goal that is not offered says so instead of showing a count, and the
   day's marker is chosen from the offered set by the same rotation the slot uses. Fails on 1342. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function renderGoals(');
assert.ok(at > 0, 'the panel still renders');
/* #1522 the panel has two branches now (the server rows, and the client list before the first reply), so the body runs to the
   next top-level function rather than to the first closing brace. */
const _nextFn = app.indexOf('\nfunction ', at + 10);
const body = app.slice(at, _nextFn > at ? _nextFn : app.length);

assert.ok(/goalsOffered\(\)/.test(body), 'the panel reads the offered set');
assert.ok(/offeredKeys\.has\(k\)/.test(body), 'per row');
/* #1405 the label is gone with the row: a goal that cannot be done here is not drawn at all, so there is nothing to explain.
   What must stay is that the row goes for the right reason - not offered AND not already done - and that the panel still
   reads the offered set rather than GOALS. */
assert.ok(/if \(!on && !done\) continue;/.test(body), 'an unoffered goal is skipped, and a done one is not');
/* read the code, not the prose: the comment above the skip still names the old label on purpose */
const code = body.replace(/\/\*[\s\S]*?\*\//g, '');
assert.ok(!/Needs company/.test(code), 'the company label is gone with the row it explained');
assert.ok(/offeredKeys\.has\(g\[0\]\)/.test(body), 'and the day marker comes from the offered set');

/* the marker is chosen the same way the slot chooses: the rotation over GOALS, filtered to what is offered */
assert.ok(/GOALS\.slice\(dayIdx\)\.concat\(GOALS\.slice\(0, dayIdx\)\)/.test(body), 'same rotation as the slot');

/* and the dead helper whose comment contradicted the rule is gone */
assert.equal((app.match(/dailyGoalLocal/g) || []).length, 0, 'the dead helper is deleted, not left to mislead');

/* the leaving path says what would make it unsafe */
assert.ok(/this has to keep a started goal the way the arriving path does/.test(app), 'the partial-count risk is written down where it would bite');
