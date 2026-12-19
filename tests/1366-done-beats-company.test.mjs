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

/* the precedence, read from the expression that writes the cell */
const cell = body.slice(body.indexOf("createElement('b')"), body.indexOf("createElement('b')") + 160);
assert.ok(/done \? 'Done' : \(on \? n \+ '\/' \+ need : 'Needs company'\)/.test(cell), 'done is tested first: ' + cell.slice(0, 120));
assert.ok(cell.indexOf("done ?") < cell.indexOf("on ?"), 'and the offer test comes second');

/* the bar still shows progress for a done goal */
assert.ok(/Math\.round\(\(on \? n : 0\) \/ need \* 100\)/.test(body), 'the bar is unchanged by this');
