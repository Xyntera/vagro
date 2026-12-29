/* #1467 THE COUNT IS DERIVED FROM THE COMMITS, NOT INCREMENTED BY ANYONE.

   Actions stopped on a billing failure and merges continued through merge-pr.sh --no-ci, each writing `CI-absent: true` into its merge
   commit body. A promise was made to the user on the strength of a number: anything merged without a green CI run gets counted and
   shown on health. A counter is a claim; the commit body is a fact, so the number is read out of the history.

   THE SCRIPT IS DRIVEN against this repository through VAGRO_GIT_REPO (the gate runs the suite inside `git archive`, which has no
   .git). Every merge it lists must actually carry the marker - the test re-reads each commit body and checks, rather than trusting the
   audit's own count.

   ZERO IS 0, NEVER ABSENT: the reader returns an object on every path, and the unmeasurable path says so in its own words.

   A RED HERE MEANS: the audit stopped reading the marker, started counting merges that were not merged without CI, or the health
   reader started returning something that reads as "nothing to report" when nothing was measured. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const repo = process.env.VAGRO_GIT_REPO || root;
const require = createRequire(import.meta.url);
const { readMergeAudit } = require(join(root, 'build-info.js'));
const dir = mkdtempSync(join(tmpdir(), 'merge-audit-'));
const out = join(dir, 'merge-audit.json');

/* drive the shipped script against the real history */
execFileSync(process.execPath, [join(root, 'ops/deploy/merge-audit.mjs'), out, 'HEAD'], { cwd: repo, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } });
const audit = JSON.parse(readFileSync(out, 'utf8'));
assert.equal(typeof audit.count, 'number', 'the count is a number, never absent: ' + JSON.stringify(audit).slice(0, 200));
/* #1504 THE COUNT IS NOW THE UNGATED ONES, NOT EVERY MERGE WITH THE MARKER. Actions is billing-blocked, so every merge carries
   `CI-absent: true`; counting the marker counted the billing failure. A merge is unproven only when it carries the marker AND no
   `GATE GREEN for <sha>` line. So the assertion moves from "at least one" to the two facts that make the number true: the locally
   gated merges are counted separately and there are some, and every merge the count DOES list lacks a gate line. */
assert.ok(audit.locallyGated >= 1, 'the locally gated merges are counted separately: ' + JSON.stringify({ count: audit.count, locallyGated: audit.locallyGated }));

/* every merge it lists carries the marker AND no gate line - checked against the commit, not taken from the audit */
for (const m of audit.merges) {
  const body = execFileSync('git', ['-C', repo, 'log', '-1', '--format=%B', m.sha], { encoding: 'utf8' });
  assert.match(body, /CI-absent:\s*true/, 'the listed merge carries the marker in its own body: ' + m.sha);
  /* #1516 A TYPED GATE LINE IS NOT PROOF. A merge is provable only when the artifact suite.sh wrote for that exact sha exists and
     passes; a line without one is unproven, and the entry says which of the two reasons applies. */
  const line = body.match(/GATE GREEN for ([0-9a-f]{7,40})/);
  if (line) {
    assert.equal(m.why, 'typed-line-without-an-artifact', 'a listed merge that carries a gate line must say the artifact is what is missing: ' + m.sha);
    assert.equal(m.claimed, line[1], 'and the entry names the sha the body claimed: ' + m.sha);
  } else assert.equal(m.why, 'no-gate-line', 'a listed merge with no line says so: ' + m.sha);
}
assert.equal(audit.merges.length, audit.count, 'the list and the count are the same set');
assert.equal(audit.unproven, audit.count, 'unproven is the name of what the list counts');
assert.equal(typeof audit.provable, 'number', 'and provable is beside it, so a reader can tell debt from an unchecked history');

/* the reader: an object on every path, and the unmeasurable path says so */
{
  const ok = readMergeAudit(root);
  assert.equal(typeof ok.count === 'number' || ok.count === null, true, 'count is a number or an explicit null');
  const missing = readMergeAudit(dir);
  assert.equal(missing.count, null, 'no file means null, not zero');
  assert.match(missing.note, /NOT measured/, 'and the note refuses the reading a null invites: ' + missing.note);
}

/* #1462g THE COUNT SAYS WHAT IT COUNTS TO. "count 8" could be 8-as-merged-history or 8-as-a-head-that-predates the newest merge
   it lists. newestUnprovenSha is the newest merge included, so the reader compares it to the merge they are asking about. It is
   NOT the build's own sha: that made the file differ in every commit, and the bundle check refuses a shipped file a fresh build
   of the same commit cannot reproduce - a field that identifies the build cannot live in the build. */
{
  /* #1504 AND AN EMPTY LIST IS A REAL ANSWER: with every merge locally gated the count is 0 and there is no newest entry, so null is
     the honest value rather than a name. The assertion follows the count instead of assuming one. */
  if (audit.count === 0) {
    assert.equal(audit.newestUnprovenSha, null, 'no unproven merge, so nothing is named');
  } else {
    assert.equal(typeof audit.newestUnprovenSha, 'string', 'the payload names the newest merge it counted: ' + JSON.stringify(Object.keys(audit)));
    assert.match(audit.newestUnprovenSha, /^[0-9a-f]{40}$/, 'a full sha, not a branch name: ' + audit.newestUnprovenSha);
    assert.equal(audit.newestUnprovenSha, audit.merges[0].sha, 'and it is the newest entry in the list');
  }
  assert.equal(audit.rev, undefined, 'the build sha is not in the file: it would make the bundle non-deterministic');
}

/* #1462u EVERY KEY IN THE FILE REACHES THE READER. newestUnprovenSha was dropped once because nothing asserted the reader's key
   set, and a field that exists in the artifact and not in the output is a field nobody can read. */
{
  const fileKeys = Object.keys(audit).sort();
  const readKeys = Object.keys(readMergeAudit(root)).sort();
  for (const k of fileKeys) assert.ok(readKeys.includes(k), 'the reader drops "' + k + '" from the artifact');
  assert.ok(audit.merges.length <= 10000, 'the list is not truncated by the reader: ' + audit.merges.length);
}

rmSync(dir, { recursive: true, force: true });
console.log('merges without a green suite: ok');
