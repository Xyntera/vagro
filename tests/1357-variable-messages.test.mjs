/* #1357 two families say nothing, and both are invisible to a scan of literal text because the message arrives as a variable:
   the voice join failure (built into msg, then pushToast(msg)) and losing a parked vehicle (loseParkedClaim(message)).

   The property is the one from #1351: the cue is decided where the thing happened, so the words can be anything. Fails on
   1356, where both are plain toasts. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the parked-vehicle loss */
const at = app.indexOf('function loseParkedClaim(');
assert.ok(at > 0, 'loseParkedClaim exists');
assert.ok(/function loseParkedClaim\(message, kind\)/.test(app), 'it takes a kind');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
assert.ok(/refuse\(message,'park',true\)/.test(body), 'a refusal refuses');
assert.ok(/kind === 'info'\) pushToast\(message/.test(body), 'and information stays a toast');

for (const text of ["loseParkedClaim('That vehicle is taken.', 'refusal')", "loseParkedClaim('Someone else got in first.', 'refusal')"]) {
  assert.ok(app.includes(text), 'both call sites are refusals: ' + text);
}

/* the voice join failure */
const v = app.indexOf("'Voice service unavailable. Try again soon.'");
assert.ok(v > 0, 'the voice failure message still exists');
/* #1386 the sentence is now the fallback argument of refusalText, so the refusal is a little further from the string than
   it used to be - the property is unchanged: this failure refuses rather than toasting */
const line = app.slice(v, v + 400);
assert.ok(/refuse\(msg\)/.test(line), 'and the failure refuses');
assert.ok(!/pushToast\(msg\)/.test(line), 'instead of a plain toast');

/* the default that is a bet on the next call site is written down where the next call site will look */
const taxiAt = app.indexOf('function cancelTaxi(');
const taxi = app.slice(taxiAt, app.indexOf('\n}', taxiAt) + 2);
assert.ok(/a bet on the next call site/.test(taxi), 'the taxi default is recorded as a bet, not as a rule');
