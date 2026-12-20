/* #1424o the deployed tree must be the tested tree.

   The gate's manifest compares path names, and a squash merge is a different commit by design, so two different changes to
   public/app.js give an identical path set, count and hash. This test proves the guard that closes it: deploy/tree-assert.sh
   refuses when the two commits have different trees, even when they touch exactly the same paths.

   WHAT THIS CANNOT SEE: it exercises the assertion, not the deploy. That the assertion is called on the merge path is a
   source pin below, and the deploy refusing on a real mismatch is what the next wrong-gate incident will show. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const repo = readFileSync(new URL('../deploy/deploy-tail.sh', import.meta.url), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'tree-assert-'));
const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
const script = new URL('../deploy/tree-assert.sh', import.meta.url).pathname;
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
} finally { rmSync(dir, { recursive: true, force: true }); }

/* the assertion is called on both merge paths: the fresh merge and the already-merged resume */
assert.match(repo, /sh deploy\/tree-assert\.sh "\$TSHA" "\$MSHA" \|\| fail/, 'the fresh merge asserts the tree before building');
assert.match(repo, /sh deploy\/tree-assert\.sh "\$SHA" "\$ASHA" \|\| fail/, 'and so does the resume of an already-merged PR');
assert.ok(repo.indexOf('TSHA=$SHA') < repo.indexOf('$API/pulls/$PR/merge'), 'the tested sha is captured before the merge reassigns it');

console.log('tree assert: the deployed tree is the tested tree');
