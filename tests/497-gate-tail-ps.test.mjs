/* The gate's tail check asks ps a question and can get three answers, not two.

   Main, 6:02am, with the reviewer's citation: ops/deploy/deploy-all.sh tail_alive() ran `ps -p "$p" -o args= | grep -q
   deploy-tail.sh`, so ps's exit status never reached the decision - grep's did. With kill -0 answering and ps missing or
   erroring, the pipeline produced nothing, grep failed, and the function returned "the tail is gone". That starts a second
   tail beside a live one, which is two builds and possibly two merges: the double-merge #416 exists to prevent, in the one
   file where it does the most damage. kill is a bash builtin and answers on a box with no ps on PATH, so it is not a
   theoretical case.

   The same pipeline shape also had the mirror bug: when ps plainly reported no such process, the second branch treated it
   as "cannot prove" and returned alive, so a dead tail with a stale pidfile could never be replaced.

   These tests take the two functions out of the real script and run them against a stub ps and a stub PATH, so they fail
   on the old code for the right reason and pass on the new one. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, symlinkSync, chmodSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sh = readFileSync(new URL('../ops/deploy/deploy-all.sh', import.meta.url), 'utf8');

/* the input exists first: an extraction that silently returns nothing would make every case below pass for the wrong reason */
const psAsk = sh.match(/^ {2}ps_ask\(\) \{[\s\S]*?\n {2}\}$/m);
const tailAlive = sh.match(/^ {2}tail_alive\(\) \{[\s\S]*?\n {2}\}$/m);
assert.ok(psAsk, 'ps_ask is in the gate script');
assert.ok(tailAlive, 'tail_alive is in the gate script');
assert.match(tailAlive[0], /ps_ask/, 'and tail_alive decides on ps_ask, so one function owns the three answers');
assert.match(psAsk[0], /rc=\$\?/, 'ps_ask keeps ps\'s own exit status instead of handing it to a pipeline');
assert.match(psAsk[0], /1\) return 1/, 'with 1 meaning "ran and there is no such process"');
assert.match(psAsk[0], /\*\) return 2/, 'and everything else meaning "could not answer"');

/* the shape that caused it cannot come back: ps's status must not be piped into grep */
assert.ok(!/ps -p "\$p" -o args= 2>\/dev\/null \| grep/.test(sh), 'no ps | grep pipeline in the gate');

const work = mkdtempSync(join(tmpdir(), 'tail-ps-'));
const stubDir = join(work, 'stub'), noPs = join(work, 'nops');
mkdirSync(stubDir); mkdirSync(noPs);
for (const b of ['cat', 'grep']) { try { symlinkSync('/usr/bin/' + b, join(noPs, b)); } catch {} }

const pidfile = join(work, 'tail.pid');
const harness = join(work, 'run.sh');
const stub = (body) => { writeFileSync(join(stubDir, 'ps'), '#!/bin/bash\n' + body + '\n'); chmodSync(join(stubDir, 'ps'), 0o755); };
chmodSync(stubDir, 0o755);

const run = (path) => execFileSync('/usr/bin/bash', [harness], { encoding: 'utf8', env: { PATH: path, PIDF: pidfile, HOME: work } }).trim();

const writeHarness = () => writeFileSync(harness, [
  '#!/bin/bash',
  'PIDF="$PIDF"',
  psAsk[0],
  tailAlive[0],
  'tail_alive; echo "RC=$?"',
].join('\n') + '\n');
writeHarness();

/* a live pid is this harness's own shell; a dead one is a child that has already been reaped */
const deadPid = () => {
  const script = join(work, 'dead.sh');
  writeFileSync(script, '#!/bin/bash\n( exit 0 ) &\nd=$!\nwait $d\necho $d\n');
  return execFileSync('/usr/bin/bash', [script], { encoding: 'utf8' }).trim();
};

/* 1. ps answers and the pid is the tail */
writeFileSync(pidfile, String(process.pid));
stub('echo "bash /home/sandbox/lw-fresh/ops/deploy/deploy-tail.sh"; exit 0');
assert.equal(run(stubDir + ':/usr/bin:/bin'), 'RC=0', 'a pid that is the tail is alive');

/* 2. ps answers and the pid is some other process: reused, so the tail is gone */
stub('echo "bash /home/sandbox/lw-fresh/ops/deploy/deploy-pr.sh"; exit 0');
assert.equal(run(stubDir + ':/usr/bin:/bin'), 'RC=1', 'a pid that answers and is not the tail is a reused pid, so dead');

/* 3. ps cannot answer at all, and the pid answers to kill -0. This is the reported defect: it used to read as dead and
      start a second tail beside a live one. */
assert.equal(run(noPs), 'RC=0', 'ps missing with a live pid must read as alive, not as "the tail is gone"');

/* 4. ps cannot answer at all and the pid is gone: still cannot prove, still alive */
writeFileSync(pidfile, deadPid());
assert.equal(run(noPs), 'RC=0', 'ps missing with a dead pid cannot prove the tail dead, so it stays alive');

/* 5. ps runs and reports no such process, and the pid does not answer either: the one case that is proved dead */
stub('exit 1');
assert.equal(run(stubDir + ':/usr/bin:/bin'), 'RC=1', 'ps says no such process and kill -0 agrees, so the tail is dead');

/* 6. ps says no such process while the pid answers to kill -0: the two disagree, so it is not proved dead */
writeFileSync(pidfile, String(process.pid));
assert.equal(run(stubDir + ':/usr/bin:/bin'), 'RC=0', 'a contradiction between ps and kill -0 stays alive');

/* 7. no pidfile is not a question about processes at all */
execFileSync('/bin/rm', ['-f', pidfile]);
assert.equal(run(stubDir + ':/usr/bin:/bin'), 'RC=1', 'no pidfile means no tail');

/* 8. ps exits 0 and prints nothing: a real process whose command line we cannot read. It reads as "not the tail", which is
      right for a reused pid and wrong for a tail whose args are hidden - safe only because the gate and the tail run as the
      same user, and that assumption is written down in the script. Pinned here so a change to it is deliberate. */
writeFileSync(pidfile, String(process.pid));
stub('exit 0');
assert.equal(run(stubDir + ':/usr/bin:/bin'), 'RC=1', 'ps ran, answered, and named nothing: read as a process that is not the tail');

/* 9. both warnings tell the operator how to get unstuck, because cannot-prove deliberately leaves the gate waiting */
for (const m of sh.match(/echo "tail pid \$p[^\n]*/g) || []) {
  assert.match(m, /remove \/tmp\/deploy-tail\.pid/, 'the warning names the escape hatch: ' + m.slice(0, 80));
}
assert.match(sh, /remove \/tmp\/deploy-tail\.pid and run --resume again/, 'and says what to do after removing it');
assert.equal((sh.match(/remove \/tmp\/deploy-tail\.pid/g) || []).length, 2, 'both warnings carry it: the contradiction and ps-unavailable');

/* 10. errexit-safety, proved by behaviour rather than by the text of the assignment. The failure mode is errexit turning
       cannot-prove into a crash, and that is only observable under set -e, so a second harness sets it. With the shipped
       code the ps-unavailable case reaches "RC=0"; with a bare `a=$(ps_ask "$p")` the shell exits at the assignment and no
       RC line is printed at all. Asserted both ways below: the real script passes, and the bare-assignment variant is shown
       to fail, so the case cannot pass for a reason other than the one it exists for. */
assert.match(sh, /errexit-safe on purpose/, 'the set -e dependency is stated where ps_ask is defined');

const errexitHarness = join(work, 'errexit.sh');
const writeErrexit = (bare) => {
  const psAskText = psAsk[0];
  const tailText = bare
    ? tailAlive[0].replace(/local a rc=0; a=\$\(ps_ask "\$p"\) \|\| rc=\$\?/, 'local a rc; a=$(ps_ask "$p"); rc=$?')
    : tailAlive[0];
  if (bare) assert.notEqual(tailText, tailAlive[0], 'the variant differs from the shipped function');
  writeFileSync(errexitHarness, ['#!/bin/bash', 'set -e', 'PIDF="$PIDF"', psAskText, tailText, 'tail_alive; echo "RC=$?"'].join('\n') + '\n');
  return tailText;
};
const runErrexit = () => {
  try { return execFileSync('/usr/bin/bash', [errexitHarness], { encoding: 'utf8', env: { PATH: noPs, PIDF: pidfile, HOME: work } }).trim(); }
  catch (e) { return 'EXITED ' + (e.status === null ? 'signal' : e.status); }
};

writeFileSync(pidfile, String(process.pid));
const shipped = writeErrexit(false);
assert.match(shipped, /\|\| rc=\$\?/, 'the shipped tail_alive keeps the status without a bare assignment');
assert.equal(runErrexit(), 'RC=0', 'under set -e, ps unavailable with a live pid still answers alive rather than crashing');

const bare = writeErrexit(true);
assert.ok(!/a=\$\(ps_ask "\$p"\) \|\| rc=\$\?/.test(bare), 'the variant really is a bare assignment');
const bareResult = runErrexit();
assert.notEqual(bareResult, 'RC=0', 'and with a bare assignment the same case dies under set -e, which is the failure this case exists to catch');
console.log('# errexit harness: shipped=' + 'RC=0' + ' bare=' + bareResult);
writeErrexit(false);

/* 11. the same pipeline-status shape in deploy-pr.sh: a find piped into head decides on head, so an errored find looked like
       a fresh bundle. The guard exists to catch a stale bundle, so it has to decide on find's own status. */
const pr = readFileSync(new URL('../ops/deploy/deploy-pr.sh', import.meta.url), 'utf8');
assert.ok(!/NEWER=\$\(find [^)]*\| *head/.test(pr), 'no find | head pipeline in the newer-than-bundle guard');
assert.match(pr, /NEWER=\$\(find [^)]*\) \|\| FR=\$\?/, 'the guard keeps find\'s status');
assert.match(pr, /if \[ "\$FR" -ne 0 \]; then echo "BLOCKED: the sources-newer-than-bundle check could not run/, 'and blocks when find could not answer');
assert.ok(pr.indexOf('if [ -n "$NEWER" ]') > pr.indexOf('FR='), 'the emptiness test comes after the status test, not instead of it');

/* 12. the stale #319 advisory is gone: it read as "expected before #319 ships" and now means "something broke" */
assert.ok(!/thumb-cue/.test(pr), 'no #319 advisory left in the css build');

/* 13. the find guard rests on one fact about the tool: GNU find exits non-zero when its -newer reference does not exist.
       Proved in three lines here rather than by a one-off run, so it keeps being proved. */
const findDir = mkdtempSync(join(tmpdir(), 'find-newer-'));
writeFileSync(join(findDir, 'a.js'), '// one file\n');
let findStatus = 0;
try { execFileSync('/usr/bin/find', ['.', '-name', '*.js', '-newer', '/nonexistent-reference'], { cwd: findDir, stdio: 'pipe' }); }
catch (e) { findStatus = e.status; }
assert.equal(findStatus, 1, 'find exits 1 when the -newer reference is missing, which is what makes the guard able to block');
let findOk = 0;
try { execFileSync('/usr/bin/find', ['.', '-name', '*.js', '-newer', join(findDir, 'a.js')], { cwd: findDir, stdio: 'pipe' }); }
catch (e) { findOk = e.status; }
assert.equal(findOk, 0, 'and exits 0 on a normal run, so the guard does not block a healthy build');
