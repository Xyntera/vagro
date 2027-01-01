/* #1456 A COMMIT MESSAGE IS A CLAIM; THE STAT IS THE ARTIFACT.

   Four times on 23 Dec 2026 a message was right and the commit was not:
     - a report said tests/collect-city-mismatch.test.mjs was relaxed when the file was byte-identical;
     - a fixture presented as "the exact pre-#865 line" had the alternation removed, which is the only reason a rule appeared to work;
     - a commit titled "the pin lint cannot be built" did not remove the lint, because `git rm` failed on modified files;
     - a merge re-added both files it was supposed to delete.
   Every one was caught by reading the artifact back, never by the command that claimed to do the work.

   TWO OF THOSE FOUR ARE MECHANICALLY CHECKABLE, and unlike the pin rule the signal is structural: a message that says something was
   removed must show a deletion, and one that says something was added must show an insertion.

   THE FIXTURES ARE COMMITS, not strings retyped here - which is the rule the failed pin lint taught, applied to its replacement.
   Two are real commits from this history (`b540b223` passes, `03828651` is a merge and is skipped). The failing one is BUILT here,
   in a throwaway repository, because the commit that exhibits the failure - `7bb21de8`, which said the lint was removed and kept
   it - lives only in the session that produced it and never reached the remote. A fixture the CI clone cannot resolve is a red on
   a tree that is fine, which is how this test first went red in Actions. So the failure case is a real commit with a real message
   and a real stat, made a few lines up, and the rule is driven against it the same way.

   WHAT THIS DOES NOT COVER: a merge commit is skipped (its stat against one parent is not the change it describes), and a message
   that describes nothing in either direction is not checked at all. It is the check for the class it can see.

   THE BUG THIS TEST FOUND, ON ITS FIRST GATE RUN: the check was wired into the gate but the gate runs from `git archive`, which has
   no .git, so the check could not read its commit and exited 0. It passed without looking at anything. That is why there is a
   fail-closed case below and why the repo is named explicitly: a check that cannot read its input is not a passing check.

   A RED HERE MEANS: the checker stopped catching the real commit, started failing commits whose messages and stats agree, or went
   back to passing when it cannot read its input. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const tree = dirname(here);
/* The gate runs the suite inside `git archive`, which has no .git, so the repository is passed in rather than assumed: the gate
   exports VAGRO_GIT_REPO, and a developer running this file by hand gets the clone it lives in. */
const repo = process.env.VAGRO_GIT_REPO || tree;
const git = (args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
const run = (rev, repoArg = repo) => {
  try {
    return { code: 0, out: execFileSync('bash', ['ops/deploy/commit-message-check.sh', rev, repoArg], { cwd: tree, encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status === undefined ? 1 : e.status, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

/* THE HISTORY FIXTURES ARE RESOLVED FROM THIS HISTORY, NOT HARDCODED. They used to be two literal shas, and a history rewrite
   renamed every commit: the test then failed on a tree that was fine, with "Not a valid object name", which says nothing about
   the checker. A pin that a correct rewrite breaks is not pinning the checker. The merge case takes the newest merge in this
   history; the main-line case scans recent non-merge commits and requires that real commits pass, without naming one. */
const merges = git(['log', '--merges', '-1', '--format=%H']).split('\n').filter(Boolean);
assert.ok(merges.length >= 1, 'this history has a merge commit to use as the skipped fixture');
const mergeFixture = merges[0];
const recent = git(['log', '--no-merges', '-50', '--format=%H']).split('\n').filter(Boolean);
assert.ok(recent.length >= 1, 'this history has non-merge commits to judge');
for (const rev of [mergeFixture, recent[0]]) {
  assert.equal(git(['cat-file', '-t', rev]).trim(), 'commit', 'fixture commit ' + rev + ' must be readable in ' + repo);
}

/* the failure fixture, built here: a real commit whose message says something was removed and whose stat removes nothing.
   The message is the shape of 7bb21de8's, which claimed exactly that and edited two files instead. */
const fx = mkdtempSync(join(tmpdir(), 'msgcheck-'));
const at = (args) => execFileSync('git', ['-C', fx, ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME,
  GIT_AUTHOR_NAME: 'Xyntera', GIT_AUTHOR_EMAIL: '139567708+Xyntera@users.noreply.github.com',
  GIT_COMMITTER_NAME: 'Xyntera', GIT_COMMITTER_EMAIL: '139567708+Xyntera@users.noreply.github.com' } });
at(['init', '-q', '-b', 'main']);
writeFileSync(join(fx, 'a.txt'), 'one\ntwo\nthree\nfour\nfive\nsix\n');
at(['add', '-A']); at(['commit', '-qm', 'a base']);
writeFileSync(join(fx, 'a.txt'), 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\n');
writeFileSync(join(fx, 'b.txt'), 'a second file\n');
at(['add', '-A']);
at(['commit', '-qm', 'The pin lint cannot be built, and three attempts say why\n\nThis removes the lint, and the reason is that it cannot be built.']);
const claimsRemoval = at(['rev-parse', 'HEAD']).trim();
writeFileSync(join(fx, 'c.txt'), 'a line this commit says it adds\n');
at(['add', '-A']); at(['commit', '-qm', 'This adds a line to a new file']);
const agrees = at(['rev-parse', 'HEAD']).trim();

/* the failure: a commit whose message says something was removed and whose stat removes nothing */
{
  const r = run(claimsRemoval, fx);
  assert.equal(r.code, 1, 'the commit that said "removed" and removed nothing must fail');
  assert.match(r.out, /says something was removed, but the stat shows no deleted file/, 'and say why');
}

/* a commit whose message and stat agree passes - an addition */
{
  const r = run(agrees, fx);
  assert.equal(r.code, 0, 'a commit that adds what it says it adds passes: ' + r.out.trim());
}

/* real main-line commits pass: at least one of the last fifty must, or the checker is failing commits it should not */
{
  const passing = recent.filter(rev => run(rev).code === 0);
  assert.ok(passing.length >= 1, 'at least one of the last ' + recent.length + ' non-merge commits passes the checker, so it does not fail real commits');
}

/* a merge is skipped rather than judged against one parent - the newest merge in this history stands in for that case */
{
  const r = run(mergeFixture);
  assert.equal(r.code, 0);
  assert.match(r.out, /is a merge, skipped/, 'and says so rather than passing silently');
}

/* A CHECK THAT CANNOT READ ITS COMMIT DOES NOT PASS. This is the bug the first gate run of this test found: the gate runs from a
   `git archive` export with no .git, the check could not read the commit, printed one line and exited 0. */
{
  const r = run(claimsRemoval, '/tmp/definitely-not-a-git-repo-' + process.pid);
  assert.equal(r.code, 2, 'an unreadable commit exits 2, not 0: ' + r.out.trim());
  assert.match(r.out, /CANNOT READ/, 'and says it could not read it rather than saying ok');
}

/* the check is wired into the gate before the push, not left as advice */
{
  const { readFileSync } = await import('node:fs');
  const gate = readFileSync(new URL('../ops/deploy/deploy-pr.sh', import.meta.url), 'utf8');
  assert.match(gate, /bash "\$G\/ops\/deploy\/commit-message-check\.sh" "\$SHA" "\$REPO"/, 'the gate runs it against the repo, not the .git-less export');
  const exportAt = gate.indexOf('export VAGRO_GIT_REPO="$REPO"');
  const suiteAt = gate.indexOf('bash ops/deploy/suite.sh');
  assert.ok(exportAt > -1 && suiteAt > -1 && exportAt < suiteAt, 'and hands the repo to the suite, which also runs inside the export, before the suite runs');
  assert.match(gate, /\[ "\$CMC" != 0 \]; then block /, 'the gate blocks on a message that does not match its stat');
  const pushAt = gate.indexOf('git "${AUTH_GIT[@]}" push -q origin "$BR"');
  const checkAt = gate.indexOf('commit-message-check.sh" "$SHA"');
  assert.ok(checkAt > -1 && (pushAt === -1 || checkAt < pushAt), 'and it runs before the push');
}

rmSync(fx, { recursive: true, force: true });
console.log('a commit message matches its stat: ok');
