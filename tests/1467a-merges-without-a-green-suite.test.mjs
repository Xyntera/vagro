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
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
/* #1606 A PIN MAY ASSERT A RELATIONSHIP, NEVER A VALUE THAT ONLY EXISTS ON THE MACHINE THAT RAN IT. This assertion used to demand
   `locallyGated >= 1`, which was true only while /tmp still held the gate artifacts from the merges on this machine. Artifacts do
   not survive, and a fresh CI runner has none, so the number there is 0 by construction and the pin was failing a correct tree -
   the same defect as the hardcoded sha in 1456zh, one layer down. What the pin owns is the relationship: locallyGated is exactly the
   merges whose claimed sha has an artifact that proves it, and every marked merge is either locally gated or listed as unproven.
   Zero is then an answer, not a failure. The fixture at the end of this file is what keeps #1516 pinned: a typed gate line with no
   artifact must NOT count. */
const marked = execFileSync('git', ['-C', repo, 'log', 'HEAD', '--merges', '--format=%H%x1f%b%x1e'], { encoding: 'utf8' })
  .split('\x1e').map(r => r.trim()).filter(Boolean)
  .map(r => { const [sha, body = ''] = r.split('\x1f'); return { sha, body }; })
  .filter(m => /CI-absent:\s*true/.test(m.body));
/* the artifact rule, computed here rather than taken from the audit: gate-<sha>.json in GATE_ARTIFACT_DIR, pass>0, fail 0 */
const artDir = process.env.GATE_ARTIFACT_DIR || '/tmp';
const proves = (sha) => {
  try { const a = JSON.parse(readFileSync(join(artDir, 'gate-' + sha + '.json'), 'utf8')); return Number(a.pass) > 0 && Number(a.fail || 0) === 0; } catch { return false; }
};
const expectedLocal = marked.filter(m => { const l = m.body.match(/GATE GREEN for ([0-9a-f]{7,40})/); return l && proves(l[1]); }).length;
assert.equal(audit.locallyGated, expectedLocal, 'locallyGated is exactly the marked merges whose artifact proves them: ' + JSON.stringify({ audit: audit.locallyGated, computed: expectedLocal, artifacts: artDir }));
assert.equal(audit.locallyGated + audit.count, marked.length, 'and every marked merge is either locally gated or listed as unproven: ' + JSON.stringify({ locallyGated: audit.locallyGated, count: audit.count, marked: marked.length }));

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

/* #1516, DRIVEN ON A HISTORY BUILT HERE: A TYPED GATE LINE IS NOT PROOF. The real history cannot prove this - every old merge has
   lost its artifact, so "0 locally gated" there is also what a broken audit would say. So the rule gets a history where the answer
   is known: one merge that carries CI-absent: true and a GATE GREEN line, with no artifact for that sha. The audit must call it
   unproven and name the missing artifact as the reason; then the artifact is written, and the same merge must become locally gated.
   Without this half the test only proves arithmetic. */
{
  const fx = mkdtempSync(join(tmpdir(), 'merge-audit-fx-'));
  const art = mkdtempSync(join(tmpdir(), 'merge-audit-art-'));
  const gitenv = { PATH: process.env.PATH, HOME: process.env.HOME,
    GIT_AUTHOR_NAME: 'Xyntera', GIT_AUTHOR_EMAIL: '139567708+Xyntera@users.noreply.github.com',
    GIT_COMMITTER_NAME: 'Xyntera', GIT_COMMITTER_EMAIL: '139567708+Xyntera@users.noreply.github.com' };
  const at = (args) => execFileSync('git', ['-C', fx, ...args], { encoding: 'utf8', env: gitenv });
  at(['init', '-q', '-b', 'main']);
  writeFileSync(join(fx, 'a.txt'), 'one\n');
  at(['add', '-A']); at(['commit', '-qm', 'a base']);
  at(['checkout', '-qb', 'side']);
  writeFileSync(join(fx, 'b.txt'), 'two\n');
  at(['add', '-A']); at(['commit', '-qm', 'a side change']);
  at(['checkout', '-q', 'main']);
  writeFileSync(join(fx, 'c.txt'), 'three\n');
  at(['add', '-A']); at(['commit', '-qm', 'a main change']);
  at(['merge', '--no-ff', '-q', 'side', '-m', 'Merge #1 without CI: the suite could not run in the runner\n\nCI-absent: true\nGATE GREEN for deadbeefdeadbeefdeadbeefdeadbeefdeadbeef']);
  const mergeSha = at(['rev-parse', 'HEAD']).trim();
  const runAudit = (artifactDir) => {
    const o = join(fx, 'audit-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.json');
    execFileSync(process.execPath, [join(root, 'ops/deploy/merge-audit.mjs'), o, 'HEAD'], { cwd: fx, encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: process.env.HOME, GATE_ARTIFACT_DIR: artifactDir } });
    return JSON.parse(readFileSync(o, 'utf8'));
  };
  const without = runAudit(art);
  assert.equal(without.count, 1, 'a marked merge with a typed gate line and no artifact is unproven: ' + JSON.stringify(without));
  assert.equal(without.locallyGated, 0, 'and it is NOT counted as locally gated - the line alone proves nothing');
  assert.equal(without.merges[0].why, 'typed-line-without-an-artifact', 'and the entry says the artifact is what is missing');
  assert.equal(without.merges[0].claimed, 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef', 'and names the sha the body claimed');

  /* now the artifact exists and passes: the same merge becomes provable, which is what makes the first half a test rather than a rule */
  writeFileSync(join(art, 'gate-deadbeefdeadbeefdeadbeefdeadbeefdeadbeef.json'), JSON.stringify({ sha: 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef', pass: 1090, fail: 0 }));
  const withArt = runAudit(art);
  assert.equal(withArt.locallyGated, 1, 'an artifact that proves the claimed sha moves the merge to locally gated: ' + JSON.stringify(withArt));
  assert.equal(withArt.count, 0, 'and out of the unproven list');
  assert.equal(mergeSha.length, 40, 'the fixture merge is a real commit, so the log walk had something to read');

  rmSync(fx, { recursive: true, force: true });
  rmSync(art, { recursive: true, force: true });
}

rmSync(dir, { recursive: true, force: true });
console.log('merges without a green suite: ok');
