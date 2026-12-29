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
/* #1510 180 WAS A NUMBER FITTED TO A SUITE THAT COULD TELEPORT. Once the dev store ran the movement gate the route tests had to walk,
   the suite took ~215 s, and the gate blocked a 928/928 green tree at exit=124. The budget is 360 now, and the assertion below is what
   stops it drifting quietly: every gate run prints its duration beside its limit. */
assert.equal(decl[1], '360', 'and it is 360 s: ' + decl[1]);
/* #1510 EVERY TIMED INVOCATION, NOT JUST THE ONE THAT LOOKS FAMILIAR. The old pattern matched `timeout ... node ... --test`, and the
   main pass runs `timeout ... env ... bash ops/deploy/suite.sh`, so it matched neither regex, both counts were 1, they were equal, and
   the test was green on the invocation that actually blocked at 180. The pattern now names the invocation that timed out. */
const INVOKE = String.raw`timeout\s+"?\$SUITE_TIMEOUT"?\s+(?:env\b[^\n]*?\s)?(?:node\s+(?:[^\s|]+\s+)*--test|bash\s+ops\/deploy\/suite\.sh)`;
const through = pr.match(new RegExp(INVOKE, 'g')) || [];
const anyTimeout = pr.match(new RegExp(String.raw`timeout\s+\S+\s+(?:env\b[^\n]*?\s)?(?:node\s+(?:[^\s|]+\s+)*--test|bash\s+ops\/deploy\/suite\.sh)`, 'g')) || [];
assert.equal(through.length, 2, 'both timed passes - the all-cities pass and the main suite - run through the variable: ' + through.length);
assert.equal(through.length, anyTimeout.length, 'and no invocation of the suite bypasses it: ' + through.length + ' of ' + anyTimeout.length);

/* #1510 ONE DURATION IS HALF THE GATE. Each pass prints its own duration and limit, and one line prints the sum labelled as the gate
   total, so a budget decided from the output is decided on the whole gate rather than on the pass that happens to be measured. */
assert.ok(/slow=\$\{SLOW_SECS\}s limit=\$\{SUITE_TIMEOUT\}s/.test(pr), 'the all-cities pass prints its duration and its limit');
assert.ok(/suite=\$\{SUITE_SECS\}s limit=\$\{SUITE_TIMEOUT\}s/.test(pr), 'the main pass prints its duration and its limit');
assert.ok(/gate total: slow=\$\{SLOW_SECS\}s \+ suite=\$\{SUITE_SECS\}s/.test(pr), 'and one line prints the gate total, labelled as one');
/* the override announces itself: the one path an operator reaches for under pressure has to be visible in the output it produces */
assert.ok(/limit=\$\{SUITE_TIMEOUT\}s \(\$\{SUITE_LIMIT_SRC\}\)/.test(pr), 'the limit says whether it is the default or an env override');
assert.ok(/SUITE_LIMIT_SRC=\$\(\[ -n "\$\{SUITE_TIMEOUT:-\}" \] && echo env \|\| echo default\)/.test(pr), 'and that label is computed from whether the variable was set');
assert.ok(!/timeout 105 node --test/.test(pr), 'and no inline number is left behind');
