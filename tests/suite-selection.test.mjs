/* #1424x the gate's suite selection, exercised on recorded payloads.

   The gate asks GitHub for the check runs on a sha and turns them into one string the case statement consumes: "completed
   success", "pending", "", or "<status> <conclusion>". The first version took the first name=="suite" entry, so a sha with an
   older failed run listed first refused a green release with "the GitHub suite did not pass: completed failure" - a false red
   whose usual fix is to re-run the check, which is the habit that becomes a bypass.

   This runs the expression the script actually ships, extracted from it, over payloads that cover the cases: the pair that
   broke, the same pair reversed, one still going plus one passed, all still going, none at all, two failures, and a check named
   "suite" posted by another app. Because the expression prefers any success before it looks at order, the fixtures prove the
   property rather than one ordering - which a live sha with two runs could not, since it shows only the order GitHub chose.

   WHAT THIS CANNOT SEE: the poll loop around the expression, the timeout, and whether GitHub really returns these fields. It
   reads a string out of the script; a deploy printing "github check: completed success" is the run proof. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const repo = readFileSync(new URL('../ops/deploy/deploy-tail.sh', import.meta.url), 'utf8');

/* the expression the script runs, not a copy of it */
const filterMatch = repo.match(/SUITE_FILTER='([^']*)'/);
assert.ok(filterMatch, 'the suite filter is a named variable, so the expression can be exercised');
const filter = filterMatch[1];
const jqMatch = repo.match(/SUITE_JQ='([\s\S]*?)'\n/);
assert.ok(jqMatch, 'the selection expression is a named variable');
const expr = jqMatch[1].replace('\'"$SUITE_FILTER"\'', filter);
assert.ok(expr.includes('any(.[]; .status == "completed" and .conclusion == "success")'), 'the expression reads: ' + expr);

const select = (runs) => execFileSync('jq', ['-r', expr], { input: JSON.stringify({ check_runs: runs }), encoding: 'utf8' }).replace(/\n$/, '');
const run = (status, conclusion, started, slug = 'github-actions') => ({ name: 'suite', status, conclusion, started_at: started, app: { slug } });

/* the pair that broke, and the same pair reversed: order must not matter */
assert.equal(select([run('completed', 'failure', '2026-12-21T02:00:00Z'), run('completed', 'success', '2026-12-21T02:40:00Z')]), 'completed success', 'an older failure plus a newer success is a pass');
assert.equal(select([run('completed', 'success', '2026-12-21T02:00:00Z'), run('completed', 'failure', '2026-12-21T02:40:00Z')]), 'completed success', 'and so is the same pair in the other order');
/* still going: wait, do not judge */
assert.equal(select([run('in_progress', null, '2026-12-21T02:40:00Z'), run('completed', 'success', '2026-12-21T02:00:00Z')]), 'completed success', 'a pass wins even while another run is still going');
assert.equal(select([run('queued', null, '2026-12-21T02:40:00Z')]), 'pending', 'a run that has not concluded is pending, not a failure');
assert.equal(select([run('in_progress', null, '2026-12-21T02:00:00Z'), run('queued', null, '2026-12-21T02:40:00Z')]), 'pending', 'all still going is still pending');
/* nothing at all is its own answer, never a pass */
assert.equal(select([]), '', 'no runs is empty, which the gate reports as no check reported');
/* failures report the latest by start time, so the message is about the run a reader should look at */
assert.equal(select([run('completed', 'failure', '2026-12-21T02:00:00Z'), run('completed', 'failure', '2026-12-21T02:40:00Z')]), 'completed failure', 'two failures read as a failure');
assert.equal(select([run('completed', 'timed_out', '2026-12-21T02:00:00Z'), run('completed', 'cancelled', '2026-12-21T02:40:00Z')]), 'completed cancelled', 'and the one reported is the newest');
/* a check named "suite" from any other app is not this workflow */
assert.equal(select([run('completed', 'success', '2026-12-21T02:00:00Z', 'some-other-app')]), '', 'another app posting a check named suite is not the workflow');
assert.equal(select([run('completed', 'success', '2026-12-21T02:00:00Z', 'some-other-app'), run('completed', 'success', '2026-12-21T02:40:00Z')]), 'completed success', 'and it cannot mask the workflow either');

/* the timeout says it is a timeout, and names the run it was waiting on */
assert.match(repo, /pending\) PEND=/, 'an expired wait is handled as its own case, not as a verdict');
assert.match(repo, /still pending after 240 seconds of waiting \(newest run: \$\{PEND:-none\}\)/, 'and the message says how long it waited and which run was going');
const tailCase = repo.slice(repo.indexOf('case "$CS" in'));
assert.ok(tailCase.indexOf('pending) PEND=') < tailCase.indexOf('*) fail "the GitHub suite did not pass'), 'the pending case is reached before the did-not-pass case, so a timeout is never reported as a verdict');

console.log('suite selection: any completed success, wait while running, name the run on timeout');
