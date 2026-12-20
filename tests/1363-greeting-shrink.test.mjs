/* #1363 the day can close without a goal completing: when company leaves, the chat goal drops out of the offered set, the
   count reaches zero by subtraction, and bumpGoal never runs - so the mark stayed unset and the greeting came back when
   company returned, for a day that had already closed.

   The property: the mark is written wherever the zero is first seen. Both places are needed - one covers a completion while
   the pill is hidden, the other covers a shrink with no completion - so this test pins both and says why. Fails on 1362. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* run the real fgWelcome: a returning player whose offered set has just shrunk to zero must retire the greeting */
const at = app.indexOf('function fgWelcome(');
assert.ok(at > 0, 'fgWelcome exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
const state = { _returning: 1 };
const run = new Function('state', 'goalsLeft', body + '\nreturn fgWelcome;')(state, () => 0);
assert.equal(run(), null, 'no greeting when nothing is left');
assert.equal(state._fgWelcomeDone, 1, 'and the session is marked, even though no goal completed');

/* a first-timer is not marked by a zero */
const st2 = { _returning: 0 };
new Function('state', 'goalsLeft', body + '\nreturn fgWelcome;')(st2, () => 0)();
assert.equal(st2._fgWelcomeDone, undefined, 'a first-timer is never marked');

/* both write sites exist and say why they are both needed */
const writes = [...app.matchAll(/_fgWelcomeDone = 1/g)].length;
/* three now: the completion, the shrink, and #1424h's minute window, which retires a greeting whose server answer landed too
   late to be true. The two this test exists for are still both there, and the comment still says neither alone is enough. */
assert.equal(writes, 3, 'a completion, a shrink, and a greeting that arrived after its first minute');
assert.ok(/BOTH are needed/.test(app), 'and the comment says neither alone is the property');
