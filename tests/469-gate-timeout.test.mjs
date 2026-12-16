/* The gate's suite time budget is one number, and it is generous enough to mean "hung", not "slow".

   On 2026-12-14 the suite reached 85 s against a 105 s inline budget and one gate run was killed at the limit: a whole deploy
   cycle lost to a slow machine, which is the wrong thing for a fail-closed gate to be sensitive to. Main, 12:15am: "the gate
   timeout to 180 s ... take it off the deploy path first and confirm the gate still passes on a clean export."

   Source assertion on the deploy script, which is the only place the number can live. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pr = readFileSync(new URL('../ops/deploy/deploy-pr.sh', import.meta.url), 'utf8');

const decl = pr.match(/^SUITE_TIMEOUT=\$\{SUITE_TIMEOUT:-(\d+)\}$/m);
assert.ok(decl, 'the budget is declared once, at the top, and can be overridden from the environment');
assert.equal(decl[1], '180', 'and it is 180 s: ' + decl[1]);

/* #482 there are two passes now - the all-cities pass and the default suite - and both must go through the same budget, so the
   assertion is that no invocation bypasses the variable rather than that there is only one. */
/* #601 both passes now run through `env -u DATABASE_URL VAGRO_SUITE=1` as well, so the budget variable is asserted with an
   optional env prefix in front of the command rather than directly against `node --test`. */
const uses = pr.match(/timeout\s+"\$SUITE_TIMEOUT"\s+(?:env [^|]*?\s+)?node\s+(?:[^\s|]+\s+)*--test/g) || [];
const all = pr.match(/timeout\s+\S+\s+(?:env [^|]*?\s+)?node\s+(?:[^\s|]+\s+)*--test/g) || [];
assert.ok(uses.length >= 1, 'the suite runs through the variable');
assert.equal(uses.length, all.length, 'and every node --test invocation goes through it: ' + uses.length + ' of ' + all.length);
assert.ok(!/timeout 105 node --test/.test(pr), 'and no inline number is left behind');
