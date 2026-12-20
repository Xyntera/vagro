/* #1366 #1343 made an unoffered goal say "Needs company" instead of a count it cannot move, but it checked the offer before the
   result: a player who said hello in chat and then found themselves alone again watched a finished goal turn back into
   "Needs company". The panel forgot work they had done.

   The property: a finished goal reads Done whatever the world looks like now; "Needs company" is only for one that is not
   done and cannot be done here. Fails on 1365. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function renderGoals(');
assert.ok(at > 0, 'the panel still renders');
const body = app.slice(at, app.indexOf('\n}', at) + 2);

/* #1405 the row is now skipped when the goal cannot be done here, so the precedence moved to the skip: a done goal is drawn
   whatever the offer says, and only a goal that is neither offered nor done disappears. */
const skip = body.slice(body.indexOf('for (const [k, label, need] of GOALS)'), body.indexOf('const li ='));
assert.ok(/if \(!on && !done\) continue;/.test(skip), 'done beats the offer at the skip: ' + skip.slice(0, 200));
assert.ok(skip.indexOf('done') > skip.indexOf('on'), 'and the skip reads both, so a finished goal is never erased');

/* the cell no longer has a third state to get wrong */
const cell = body.slice(body.indexOf("createElement('b')"), body.indexOf("createElement('b')") + 160);
assert.ok(/done \? 'Done' : n \+ '\/' \+ need/.test(cell), 'done is tested first: ' + cell.slice(0, 120));

/* #1367 the bar follows the same rule as the label: a done goal fills it, whatever the offer says */
assert.ok(/Math\.round\(\(done \? need : n\) \/ need \* 100\)/.test(body), 'the fill agrees with the label');
assert.ok(body.indexOf("done ? 'Done'") < body.indexOf('done ? need'), 'and both read done from the same value');
