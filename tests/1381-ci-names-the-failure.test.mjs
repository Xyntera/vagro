/* #1381 a red check has to name itself.

   The suite workflow printed `tail -25` of the run and nothing else. On 20 Dec a PR failed 593 pass / 1 fail in CI, passed on
   re-run, and the failing test could not be recovered afterwards - the full output only ever existed on the runner, and the
   job log carries just the tail. That is the machinery version of "a mark written where the fact is known": the fact was
   known in /tmp/suite.txt and the report never read it.

   This runs the reporter against fixture output rather than pinning its text: a failing file must name the test and show its
   assertion block, and a green file must say so without inventing a failure. It fails on d6f70b0, where the script does not
   exist and the workflow prints only the tail.

   #1387 closes two holes: the reason above the first `not ok` (a file that throws while loading), and the branch that exits
   before the reporter when the run printed no summary at all. */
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

/* #1424zf THE WORKFLOW NO LONGER DECIDES THE VERDICT, ops/deploy/suite.sh DOES. The workflow used to run `node --test` inline and
   call the reporter from its own failing branch, and this test pinned that text. Moving the verdict into one script meant the pins
   had to move with it - and the thing worth pinning is now stronger: the workflow runs the script, and the SCRIPT calls the reporter
   from the same file it read the verdict from, on both the red branch and the no-summary branch. */
const wf = readFileSync(new URL('../.github/workflows/suite.yml', import.meta.url), 'utf8');
const sh = readFileSync(new URL('../ops/deploy/suite.sh', import.meta.url), 'utf8');
/* #1424zf BY SHAPE, NOT BY SPELLING, AND THIS ONE WAS THE SAME TRAP TWICE. The first version of these pins matched the workflow's
   own inline call down to the output path. Matching the exact command line is barely better: an added flag, a quoted path, a `run: |`
   wrapper or a moved output file all break it while the wiring is intact. What matters is (a) the workflow runs ops/deploy/suite.sh,
   and (b) it does not run the tests itself any more - because a step that runs `node --test` and prints its own count is the hole this
   whole change was about. The script's own branches are pinned by the verdicts it can print, which are its contract. */
/* the SUITE step's RUN LINES specifically - not the whole file, because the database step legitimately runs `node --test` per file,
   and not the step's comments either, because the comment explaining this change says the words "node --test" out loud. A check that
   trips over its own documentation is the same defect in a smaller place. */
/* THE SLICE ENDS AT THE STEP, NOT AT THE FILE. `wf.slice(wf.indexOf('- name: suite'))` runs to the end of the workflow, so any step
   added after this one is inside the slice - and a future smoke step that legitimately runs `node --test` would turn this red with
   the wiring intact. The step ends at the next `      - ` at the same indent (a new step or a new `uses:`). If the marker cannot be
   found the slice is the whole file and the assertion fails closed, which is the direction it should fail. */
const suiteAt = wf.indexOf('- name: suite');
assert.ok(suiteAt > -1, 'there is a suite step');
const afterSuite = wf.slice(suiteAt + 1);
const nextStep = afterSuite.search(/\n\s{6}- /);
const suiteStep = nextStep > -1 ? afterSuite.slice(0, nextStep) : afterSuite;
assert.ok(suiteStep.length > 0, 'the suite step has a body');
const suiteRun = suiteStep.split('\n').filter(l => !l.trim().startsWith('#')).join('\n');
assert.match(suiteRun, /bash ops\/deploy\/suite\.sh/, 'the suite step runs the one script that owns the verdict');
assert.ok(!/node --test/.test(suiteRun), 'and does not run the tests itself, which is how a count without a verdict got printed before');
assert.ok(sh.includes('print-failures.sh'), 'the script prints the failures');
assert.ok(sh.includes('VERDICT=red'), 'and fails the caller on a red run');

/* #1387 the reason can sit above the first `not ok`. A test file that throws while it loads prints its AssertionError
   before TAP names the file, so a report that starts at the first `not ok` shows the file and not why it failed. */
const threw = [
  'tests/9999-throws.test.mjs:3',
  '  assert.ok(false);',
  '  ^',
  'AssertionError [ERR_ASSERTION]: module-level boom',
  '    at file:///runner/tests/9999-throws.test.mjs:3:8',
  '# Subtest: tests/9999-throws.test.mjs',
  'not ok 1 - tests/9999-throws.test.mjs',
  '  ---',
  '  duration_ms: 11.2',
  '  ...',
  '# fail 1',
].join('\n');
const threwOut = run(threw);
assert.match(threwOut, /tests\/9999-throws\.test\.mjs/, 'a load-time throw still names the file');
assert.match(threwOut, /module-level boom/, 'and the lines before the first failure are printed, which is where the reason is');

/* #1387 a run that dies before its summary prints no `not ok` at all. The old branch said "no failing tests" about a run
   that never finished; the reason is in the tail and nowhere else. */
const died = [
  'node:internal/modules/esm/loader:1',
  "Error: Cannot find module './missing.mjs'",
  '    at async ModuleLoader.resolve (node:internal/modules/esm/loader:1:1)',
].join('\n');
const diedOut = run(died);
assert.match(diedOut, /Cannot find module/, 'a run with no summary prints its reason');
assert.ok(!/no failing tests/.test(diedOut), 'and does not call an unfinished run green');

/* and the script reports from that branch, which used to exit before the reporter */
assert.ok(sh.includes('VERDICT=NO-SUMMARY'), 'the no-summary branch reports too');
assert.match(sh, /print-failures\.sh"? "\$out"/, 'from the same file it read the verdict from');

console.log('1381 CI: failing runs name their tests, green runs stay quiet, the verdict is unchanged');
