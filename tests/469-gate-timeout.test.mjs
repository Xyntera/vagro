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

const uses = pr.match(/timeout\s+"\$SUITE_TIMEOUT"\s+node --test/g) || [];
assert.equal(uses.length, 1, 'the suite is run once, through that variable: ' + uses.length);
assert.ok(!/timeout 105 node --test/.test(pr), 'and no inline number is left behind');
