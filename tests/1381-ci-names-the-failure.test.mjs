/* #1381 a red check has to name itself.

   The suite workflow printed `tail -25` of the run and nothing else. On 20 Dec a PR failed 593 pass / 1 fail in CI, passed on
   re-run, and the failing test could not be recovered afterwards - the full output only ever existed on the runner, and the
   job log carries just the tail. That is the machinery version of "a mark written where the fact is known": the fact was
   known in /tmp/suite.txt and the report never read it.

   This runs the reporter against fixture output rather than pinning its text: a failing file must name the test and show its
   assertion block, and a green file must say so without inventing a failure. It fails on d6f70b0, where the script does not
   exist and the workflow prints only the tail. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = new URL('../ops/deploy/print-failures.sh', import.meta.url).pathname;
assert.ok(existsSync(script), 'the reporter exists at ops/deploy/print-failures.sh');

const dir = mkdtempSync(join(tmpdir(), 'pf-'));
const run = (text) => {
  const f = join(dir, 'suite-' + Math.random().toString(36).slice(2) + '.txt');
  writeFileSync(f, text);
  return execFileSync('bash', [script, f], { encoding: 'utf8' });
};

/* a failing run: the name and the reason both have to appear */
const failing = [
  'ok 1 - a passing test',
  'not ok 42 - tests/1234-something.test.mjs',
  '  ---',
  '  duration_ms: 12.3',
  '  error: |',
  "    AssertionError [ERR_ASSERTION]: the thing did not hold",
  '    actual: false',
  '  ...',
  'not ok 43 - tests/5678-another.test.mjs',
  '# pass 2',
  '# fail 2',
].join('\n');
const out = run(failing);
assert.match(out, /2 failing test\(s\)/, 'it counts the failures');
assert.match(out, /tests\/1234-something\.test\.mjs/, 'it names the first failing test');
assert.match(out, /tests\/5678-another\.test\.mjs/, 'and the second');
assert.match(out, /AssertionError \[ERR_ASSERTION\]: the thing did not hold/, 'and shows why it failed');

/* a green run: no invented failures */
const green = run(['ok 1 - a passing test', 'ok 2 - another', '# pass 2', '# fail 0'].join('\n'));
assert.match(green, /no failing tests/, 'a green run says so');
assert.ok(!/AssertionError/.test(green), 'and does not print a failure block');

/* a missing file is reported, not thrown */
const missing = execFileSync('bash', [script, join(dir, 'nope.txt')], { encoding: 'utf8' });
assert.match(missing, /no suite output/, 'a missing file is said out loud');

/* the reporter never decides the verdict */
assert.equal(execFileSync('bash', ['-c', 'true']).length, 0);
const rc = (() => { try { execFileSync('bash', [script, join(dir, 'nope.txt')]); return 0; } catch (e) { return e.status; } })();
assert.equal(rc, 0, 'the reporter always exits 0: the caller owns the verdict');

/* and the workflow calls it where the verdict is decided */
const wf = readFileSync(new URL('../.github/workflows/suite.yml', import.meta.url), 'utf8');
assert.match(wf, /bash ops\/deploy\/print-failures\.sh \/tmp\/suite\.txt/, 'the workflow prints the failures');
assert.match(wf, /if \[ "\$fail" != "0" \] \|\| \[ "\$pass" -lt 1 \]; then bash ops\/deploy\/print-failures\.sh/, 'on the failing branch only');
assert.match(wf, /echo "suite reported failures"; exit 1; fi/, 'and still fails the check');

console.log('1381 CI: failing runs name their tests, green runs stay quiet, the verdict is unchanged');
