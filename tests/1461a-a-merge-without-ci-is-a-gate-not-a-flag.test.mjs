/* #1461 A MERGE WITHOUT CI IS A DIFFERENT GATE, NOT A BYPASS FLAG.

   GitHub Actions stopped on 23 December 2026 with a billing failure: the job never started, so every head's verdict is `failed:`
   and `merge-pr.sh` - correctly - refused everything. The decision was to keep building without paying and without making the repo
   public, which means the merge needs a path that does not depend on CI. This file pins what that path is allowed to be.

   EACH CONDITION IS DRIVEN THROUGH THE SHIPPED SCRIPT, hermetically: the API base is a file:// URL serving a captured check-runs
   response, so the verdict is a real one and the merge call is the only thing that cannot complete. A case that reaches "refused the
   merge" got past every condition; a case that stops earlier names the condition it failed.

   A RED HERE MEANS: a merge without CI became possible with no reason, with a gate line from another head, with a failing gate line,
   or after the exception expired. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const script = join(root, 'ops/deploy/merge-pr.sh');
const sha = 'abcdef0123456789abcdef0123456789abcdef01';
const dir = join('/tmp', 'merge-noci-' + process.pid);
mkdirSync(join(dir, 'commits', sha), { recursive: true });
/* #1463 the script now reads the PR before the PUT (ported from deploy-tail.sh), so the fixture serves one */
mkdirSync(join(dir, 'pulls'), { recursive: true });
const prState = (obj) => writeFileSync(join(dir, 'pulls', '874'), JSON.stringify(obj));
prState({ state: 'open', merged: false });
/* #1462g the exception has to prove CI is broken: the script reads the repo's most recent completed workflow run */
mkdirSync(join(dir, 'actions'), { recursive: true });
const lastRun = (obj) => writeFileSync(join(dir, 'actions', 'runs'), JSON.stringify(obj));
lastRun({ workflow_runs: [{ id: 990, status: 'completed', conclusion: 'failure', created_at: '2026-12-23T11:00:00Z' }] });
/* #1462ab the annotations read must be a real answer: unreadable is a refusal, so every ordinary case serves a clean, non-billing one */
const annDir = join(dir, 'check-runs', '5550001');
mkdirSync(annDir, { recursive: true });
const annotations = (arr) => writeFileSync(join(annDir, 'annotations'), JSON.stringify(arr));
annotations([{ message: 'the job failed' }]);
/* a captured CI failure: exactly the state a billing outage produces */
writeFileSync(join(dir, 'commits', sha, 'check-runs'), readFileSync(join(here, 'fixtures/check-runs-failed.json'), 'utf8'));

const run = (args, extraEnv = {}) => {
  try {
    return { code: 0, out: execFileSync('bash', [script, '874', sha, ...args], {
      cwd: root, encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: process.env.HOME, API: 'file://' + dir, GH_TOKEN: 'x', WAIT_SECONDS: '8', GATE_ARTIFACT_DIR: artDir, ...extraEnv },
    }) };
  } catch (e) {
    return { code: e.status === undefined ? 1 : e.status, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};
const GOOD = 'GATE GREEN for ' + sha + ' (suite pass=801 fail=0 skipped=3)';
/* #1462 THE GATE WRITES THE ARTIFACT AND THE MERGE READS IT: a typed line is a claim, a file is provenance */
const artDir = join('/tmp', 'gate-art-' + process.pid);
mkdirSync(artDir, { recursive: true });
const artifact = (obj) => writeFileSync(join(artDir, 'gate-' + sha + '.json'), JSON.stringify(obj));
const FRESH = { sha, pass: 801, fail: '0', skipped: '3', at: new Date().toISOString(), verdict: 'green' };

/* no reason: a merge that cannot say why it had no CI does not happen */
{
  const r = run(['--no-ci', '--gate-line', GOOD]);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /needs --reason/);
}

/* the commit body must still quote THIS head's line, even when the artifact is good */
{
  artifact(FRESH);
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', 'GATE GREEN for deadbeefdeadbeefdeadbeefdeadbeefdeadbeef (suite pass=1 fail=0)']);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /must still quote this head's line/);
}

/* the exception expires on its own date, whatever CI is doing */
{
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', GOOD], { CI_EXCEPTION_END: '20260101' });
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /expired on 20260101/);
}

/* #1463 an already-merged PR: the case that actually happened. GitHub answers a merge PUT on it with merged:true and the OLD sha. */
{
  artifact(FRESH);
  prState({ state: 'closed', merged: true });
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', GOOD]);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /was already merged at a different head, so this head was NOT merged/);
  prState({ state: 'open', merged: false });
}

/* #1463 closed WITHOUT merging is a different state from merged, and it gets its own sentence */
{
  artifact(FRESH);
  prState({ state: 'closed', merged: false });
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', GOOD]);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /closed WITHOUT merging/);
  assert.doesNotMatch(r.out, /already merged/, 'and does not describe a merge that did not happen');
  prState({ state: 'open', merged: false });
}

/* no artifact: the typed line alone is a claim, not provenance */
{
  rmSync(join(artDir, 'gate-' + sha + '.json'), { force: true });
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', GOOD]);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /no gate artifact .* A typed GATE GREEN line is a claim, not provenance/);
}

/* an artifact for a different head */
{
  artifact({ ...FRESH, sha: 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef' });
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', GOOD]);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /the gate artifact names deadbeef/);
}

/* an artifact that reports failures */
{
  artifact({ ...FRESH, fail: '2' });
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', GOOD]);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /the gate artifact reports fail=2/);
}

/* an artifact older than this run */
{
  artifact({ ...FRESH, at: new Date(Date.now() - 7 * 3600 * 1000).toISOString() });
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', GOOD]);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /older than six hours/);
}

/* every condition met: it reaches the merge call, and the announcement is NOT printed - because the merge did not happen.
   #1463 the success line is printed only after the parent check proves the merge, and this case proves the line is not printed
   when it does not. A test that pinned the announcement would have passed while the real bug happened. */
{
  artifact(FRESH);
  const r = run(['--no-ci', '--reason', 'Actions stopped on a billing failure', '--gate-line', GOOD]);
  assert.match(r.out, /refused the merge/, 'it reached the merge call: ' + r.out.trim());
  assert.doesNotMatch(r.out, /MERGE WITHOUT CI: /, 'and did not announce a merge that did not happen: ' + r.out.trim());
}

/* the marker the counter will read, and the gate line, travel in the merge commit body */
{
  const s = readFileSync(script, 'utf8');
  assert.match(s, /CI-absent: true/, 'the commit body carries the marker the counter reads');
  assert.match(s, /\$GATELINE/, 'and the gate line verbatim');
}

console.log('a merge without CI is a gate, not a flag: ok');
/* #1462g CI WORKING SHUTS THE EXCEPTION, whatever the date says. A head pushed before the first successful run could otherwise
   still go through --no-ci after Actions came back: the exception closed for some heads and not others, decided by timing. */
{
  artifact(FRESH);
  lastRun({ workflow_runs: [{ id: 991, status: 'completed', conclusion: 'success', created_at: '2026-12-23T12:00:00Z' }] });
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', GOOD]);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /concluded success, so CI works/);
  assert.match(r.out, /991/, 'and it names the run it read');
  lastRun({ workflow_runs: [{ id: 990, status: 'completed', conclusion: 'failure', created_at: '2026-12-23T11:00:00Z' }] });
}
/* #1462s A BILLING FAILURE CREATES NO COMPLETED RUN, so the last success stays the newest one and the exception would refuse
   forever. The head's own annotation is the evidence of breakage, and it opens the exception even when the newest completed run
   is a success. */
{
  artifact(FRESH);
  annotations([{ message: 'The job was not started because recent account payments have failed or your spending limit needs to be increased.' }]);
  lastRun({ workflow_runs: [{ id: 992, status: 'completed', conclusion: 'success', created_at: '2026-12-23T12:00:00Z' }] });
  const r = run(['--no-ci', '--reason', 'Actions stopped on a billing failure', '--gate-line', GOOD]);
  assert.match(r.out, /billing annotation, so Actions cannot run/, 'the annotation opens the exception: ' + r.out.trim());
  assert.doesNotMatch(r.out, /concluded success, so CI works/, 'and the stale success does not close it');
  annotations([{ message: 'the job failed' }]);
  lastRun({ workflow_runs: [{ id: 990, status: 'completed', conclusion: 'failure', created_at: '2026-12-23T11:00:00Z' }] });
}

/* and a check that could not run is not a pass */
{
  artifact(FRESH);
  rmSync(join(dir, 'actions', 'runs'), { force: true });
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', GOOD]);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /could not read the most recent completed workflow run/);
  lastRun({ workflow_runs: [{ id: 990, status: 'completed', conclusion: 'failure', created_at: '2026-12-23T11:00:00Z' }] });
}



/* #1462ab AN UNREADABLE ANSWER IS NOT A DIRECTION. A 403 or a 404 on the annotations call used to fall through to "no billing
   evidence" and let an unrelated workflow's last conclusion decide. */
{
  artifact(FRESH);
  rmSync(join(dir, 'check-runs', '5550001', 'annotations'), { force: true });
  lastRun({ workflow_runs: [{ id: 990, status: 'completed', conclusion: 'failure', created_at: '2026-12-23T11:00:00Z' }] });
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', GOOD]);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /annotations could not be read/, 'it refuses rather than choosing a direction: ' + r.out.trim());
  assert.match(r.out, /an unread answer is not a direction/);
  annotations([{ message: 'the job failed' }]);
}

rmSync(dir, { recursive: true, force: true });
