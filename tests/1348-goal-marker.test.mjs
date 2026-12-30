/* #1348 the panel and the slot both decide which goal the day is about, and #1343 left the panel computing it a second way. The
   slot holds a goal (#309) and only falls back to the rotation; the panel always took the rotation. They disagreed in the two
   cases that actually happen: company arriving while the held goal already has progress, and a tab left open past midnight.

   The property: one answer, and the panel reads it. Fails on 1347, where the marker is recomputed from the rotation alone and
   nothing ends the hold when the day rolls. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const panel = app.slice(app.indexOf('function renderGoals('), app.indexOf('\n}', app.indexOf('function renderGoals(')) + 2);
assert.ok(/state\._dailyKey/.test(panel), 'the panel reads the slot\'s held goal');
/* #1534 added one more condition to the same trust: the held goal is not trusted once it is done, because the marker says what
   the day is about and a finished row is not that. The property this line guards is unchanged - the panel still only trusts the
   held key while the goal can still be worked - so the assertion moves with the expression rather than being dropped. */
/* #1547 added the third condition: the key is trusted only for the day it was picked for, so a marker cannot outlive its day. The
   property this line guards is unchanged and the assertion moves with the expression again rather than being dropped. */
assert.ok(/_dailyKey && state\._dailyKeyDay === s\.day && !heldDone && offeredKeys\.has\(state\._dailyKey\)/.test(panel), 'and only trusts it for its own day, while it is offered and not finished');
assert.ok(/\? state\._dailyKey : \(pick \? pick\[0\] : null\)/.test(panel), 'falling back to the rotation pick');

/* the hold ends with the day, so a tab left open does not keep yesterday's goal in the slot */
assert.ok(/state\._goalDay !== s\.day/.test(app), 'the slot notices the day rolling');
assert.ok(/_goalDay = s\.day;\s*state\._dailyKey = null;/.test(app), 'and drops the held goal when it does');

/* both surfaces still use the same offered set, so the marker cannot point at a goal that is not offered */
assert.ok(/offeredKeys\.has\(g\[0\]\)/.test(panel), 'the fallback pick is from the offered set');
