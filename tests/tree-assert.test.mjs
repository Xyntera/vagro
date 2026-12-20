/* #1424o the deployed tree must be the tested tree.

   The gate's manifest compares path names, and a squash merge is a different commit by design, so two different changes to
   public/app.js give an identical path set, count and hash. This test proves the guard that closes it: deploy/tree-assert.sh
   refuses when the two commits have different trees, even when they touch exactly the same paths.

   WHAT THIS CANNOT SEE: it exercises the assertion, not the deploy. That the assertion is called on the merge path is a
   source pin below, and the deploy refusing on a real mismatch is what the next wrong-gate incident will show. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/* #1424p the file that RUNS, not a twin: the assertion shipped in deploy/deploy-tail.sh while the gate ran the ops copy. */
const repo = readFileSync(new URL('../ops/deploy/deploy-tail.sh', import.meta.url), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'tree-assert-'));
const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
const script = new URL('../ops/deploy/tree-assert.sh', import.meta.url).pathname;
const helper = readFileSync(script, 'utf8');
/* #1424r the merge commit is created on GitHub and does not exist locally until it is fetched. The first version resolved it
   before the fetch and read the unresolvable sha as a different tree, refusing a correct release for the wrong reason. */
assert.match(helper, /git cat-file -e "\$\{x\}\^\{commit\}" 2>\/dev\/null \|\| git fetch -q origin "\$x"/, 'each argument is fetched when it is not local, before it is resolved');
/* #1424w ORDER: shape, then fetch, then commit. The first version did the commit test inside the shape loop, before the
   fetch, so a merge commit that is on GitHub and not yet here was rejected at the commit test and the fetch never ran - it
   failed closed with the wrong reason, which is what #1424r exists to stop. Proven by position, not by the presence of lines. */
assert.ok(helper.indexOf('is not a full commit id') < helper.indexOf('git fetch -q origin "$x"'), 'the shape check runs before any fetch');
assert.ok(helper.indexOf('git fetch -q origin "$x"') < helper.indexOf('is not a commit in this repository after one unauthenticated fetch attempt'), 'and the commit test runs after it, so an unfetched object reaches it as unfetched');
assert.match(helper, /git rev-parse --verify --quiet "\$BSHA\^\{tree\}"/, 'and resolved with --verify, so an absent object reads as unreadable rather than echoing the argument');
/* #1424v a full commit id, not something that resolves to one: a branch name would compare the built tree with itself */
assert.match(helper, /\[ "\$\{#x\}" -eq 40 \]/, 'both arguments must be a 40-character commit id');
assert.match(helper, /git cat-file -e "\$\{x\}\^\{commit\}"/, 'and must be a commit in this repository, not a tree or a missing object');
/* the helper runs git in its own working directory, so it is exercised inside the throwaway repo, not in this one */
const run = (a, b) => {
  try { execFileSync('bash', [script, a, b], { cwd: dir, encoding: 'utf8' }); return 0; }
  catch (e) { return e.status; }
};
try {
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  writeFileSync(join(dir, 'app.js'), 'one\n'); git('add', '-A'); git('commit', '-qm', 'first');
  const a = git('rev-parse', 'HEAD');
  /* the same path, different content: the case a path list cannot see */
  writeFileSync(join(dir, 'app.js'), 'two\n'); git('commit', '-qam', 'second');
  const b = git('rev-parse', 'HEAD');
  assert.equal(run(a, a), 0, 'the same commit is the same tree');
  assert.equal(run(a, b), 1, 'a different change to the same path is refused');
  assert.equal(run(a, ''), 1, 'a missing sha is refused, not waved through');
  assert.equal(run(a, 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef'), 1, 'an unreadable tree is refused');
  /* #1424w and it says which failure it is: an object that is not here after a fetch attempt, not one that was never looked for */
  let msg = '';
  try { execFileSync('bash', [script, a, 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef'], { cwd: dir, encoding: 'utf8' }); }
  catch (e) { msg = String(e.stdout || ''); }
  assert.match(msg, /after one unauthenticated fetch attempt/, 'an absent object is reported as absent after the fetch attempt, not as a bad argument, and the message says the attempt was unauthenticated because on a private repo it cannot succeed on its own');
} finally { rmSync(dir, { recursive: true, force: true }); }

/* #1424p the running script must be the committed script, and the log must say which one ran */
assert.match(repo, /\[ "\$\(git hash-object "\$SELF" 2>\/dev\/null\)" = "\$SELFHEAD" \] \|\| fail/, 'the script refuses to run when it is not the blob at HEAD');
assert.match(repo, /echo "deploy script: \$SELF \(sha256 \$\{SELFSUM:-unreadable\}\)"/, 'and prints its own path and hash');
assert.match(repo, /echo "invoked by:    \$\{INVOKER:-unknown\}/, 'and the entry point that called it, which is the invisible half of a wrapper chain');
/* and the twins are gone: one file contains deploy logic */
for (const twin of ['../deploy/deploy-tail.sh', '../deploy/deploy-pr.sh']) {
  assert.equal(existsSync(new URL(twin, import.meta.url)), false, 'the stale twin is deleted, not left to diverge: ' + twin);
}

/* #1424o both merge paths assert the tree before anything is built, and the tested sha is captured before the merge */
assert.match(repo, /bash "\$DEPLOY_DIR\/tree-assert\.sh" "\$TSHA" "\$MSHA" \|\| fail/, 'the fresh merge asserts the tree before building');
assert.match(repo, /bash "\$DEPLOY_DIR\/tree-assert\.sh" "\$SHA" "\$ASHA" \|\| fail/, 'and so does the resume of an already-merged PR');
assert.ok(repo.indexOf('TSHA=$SHA') < repo.indexOf('$API/pulls/$PR/merge'), 'the tested sha is captured before the merge reassigns it');

/* #1424q the manifest is this run's, or it is not evidence: the id it carries must be the state file's, and it dies with the run */
assert.match(repo, /read -r grid; \} < "\$mf"/, 'the manifest carries a run id');
assert.match(repo, /\[ "\$grid" = "\$RID" \] \|\| fail/, 'and a manifest from another run is refused, not read');
assert.match(repo, /echo "manifest run id: \$\{grid:-none\} \(this run: \$\{RID:-none\}\)/, 'both ids are printed, so a mixed path is a line in the log');
assert.match(repo, /fail\(\) \{ echo "DEPLOY FAILED: \$1"; rm -f \/tmp\/deploy-manifest;/, 'the manifest is deleted on the failure path');
assert.match(repo, /rm -f "\$S" \/tmp\/deploy-manifest/, 'and on the success path');
const pr = readFileSync(new URL('../ops/deploy/deploy-pr.sh', import.meta.url), 'utf8');
assert.match(pr, /RID="run-\$\(date \+%s\)-\$\$"/, 'the gate makes one run id');
assert.match(pr, /"\$RID" > \/tmp\/deploy-manifest/, 'and writes it into the manifest');
assert.match(pr, /"\$RID" "\$\(date \+%s\)" "" > \/tmp\/deploy-state/, 'and into the state file, so the two cannot disagree');

/* #1424v every printed claim requires non-empty, and shaped like the thing it claims */
assert.match(repo, /\[ -n "\$SELFHEAD" \] \|\| fail/, 'the identity check refuses when HEAD:$SELFREL cannot be resolved, rather than passing on two empty strings');
assert.ok(!/rm -f "\$S"; exit 1/.test(repo), 'no exit bypasses fail() and leaves the manifest behind');
assert.equal((repo.match(/no Heroku token/g) || []).length, 2, 'both token refusals exist');
assert.ok(!/no Heroku token in HEROKU_API_TOKEN \(or HEROKU_TOKEN_FILE\)"; exit 1/.test(repo), 'and both go through fail(), so the manifest dies with the run');
assert.match(repo, /\[ "\$MSTATUS" = "true" \] \|\| fail "PR #\$PR is not mergeable/, 'the tail refuses a PR that cannot merge before it polls for a check that cannot exist');
/* #1424w one sha can have several suite runs, so the check must not read whichever GitHub lists first */
assert.ok(!/select\(\.name=="suite"\)[^\n]*\| head -1/.test(repo), 'the suite check reads every run for the sha, not head -1');
assert.ok(repo.includes('any(.[]; .status == "completed" and .conclusion == "success")'), 'any completed success among the runs is accepted');
assert.ok(repo.includes('elif any(.[]; .status != "completed") then "pending"'), 'and while any run is still going the gate waits rather than reporting a failure');
assert.match(repo, /sort_by\(\.started_at \/\/ \.completed_at \/\/ ""\)/, 'when nothing passed, the failure reported is the latest by start time');

console.log('tree assert: the deployed tree is the tested tree');
