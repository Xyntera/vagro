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
const body = app.slice(at, app.indexOf('\n}', at) + 2);

assert.ok(/goalsOffered\(\)/.test(body), 'the panel reads the offered set');
assert.ok(/offeredKeys\.has\(k\)/.test(body), 'per row');
assert.ok(/Needs company/.test(body), 'an unoffered goal says why instead of showing a count');
assert.ok(/offeredKeys\.has\(g\[0\]\)/.test(body), 'and the day marker comes from the offered set');

/* the marker is chosen the same way the slot chooses: the rotation over GOALS, filtered to what is offered */
assert.ok(/GOALS\.slice\(dayIdx\)\.concat\(GOALS\.slice\(0, dayIdx\)\)/.test(body), 'same rotation as the slot');

/* and the dead helper whose comment contradicted the rule is gone */
assert.equal((app.match(/dailyGoalLocal/g) || []).length, 0, 'the dead helper is deleted, not left to mislead');

/* the leaving path says what would make it unsafe */
assert.ok(/this has to keep a started goal the way the arriving path does/.test(app), 'the partial-count risk is written down where it would bite');
