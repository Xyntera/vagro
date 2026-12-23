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
/* a captured CI failure: exactly the state a billing outage produces */
writeFileSync(join(dir, 'commits', sha, 'check-runs'), readFileSync(join(here, 'fixtures/check-runs-failed.json'), 'utf8'));

const run = (args, extraEnv = {}) => {
  try {
    return { code: 0, out: execFileSync('bash', [script, '874', sha, ...args], {
      cwd: root, encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: process.env.HOME, API: 'file://' + dir, GH_TOKEN: 'x', WAIT_SECONDS: '8', ...extraEnv },
    }) };
  } catch (e) {
    return { code: e.status === undefined ? 1 : e.status, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};
const GOOD = 'GATE GREEN for ' + sha + ' (suite pass=801 fail=0 skipped=3)';

/* no reason: a merge that cannot say why it had no CI does not happen */
{
  const r = run(['--no-ci', '--gate-line', GOOD]);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /needs --reason/);
}

/* a gate line from an earlier head is not a green for this one */
{
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', 'GATE GREEN for deadbeefdeadbeefdeadbeefdeadbeefdeadbeef (suite pass=1 fail=0)']);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /fresh GATE GREEN for THIS head/);
}

/* a gate line that reports failures does not pass */
{
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', 'GATE GREEN for ' + sha + ' (suite pass=798 fail=2)']);
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /reports a failure/);
}

/* the exception expires on its own date, whatever CI is doing */
{
  const r = run(['--no-ci', '--reason', 'CI down', '--gate-line', GOOD], { CI_EXCEPTION_END: '20260101' });
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /expired on 20260101/);
}

/* every condition met: it announces the merge, and is stopped only by the file:// API refusing the PUT */
{
  const r = run(['--no-ci', '--reason', 'Actions stopped on a billing failure', '--gate-line', GOOD]);
  assert.match(r.out, new RegExp('MERGE WITHOUT CI: ' + sha), 'the line a report can quote: ' + r.out.trim());
  assert.match(r.out, /reason=Actions stopped on a billing failure/);
  assert.match(r.out, /refused the merge/, 'and it reached the merge call: ' + r.out.trim());
}

/* the marker the counter will read, and the gate line, travel in the merge commit body */
{
  const s = readFileSync(script, 'utf8');
  assert.match(s, /CI-absent: true/, 'the commit body carries the marker the counter reads');
  assert.match(s, /\$GATELINE/, 'and the gate line verbatim');
}

rmSync(dir, { recursive: true, force: true });
console.log('a merge without CI is a gate, not a flag: ok');
