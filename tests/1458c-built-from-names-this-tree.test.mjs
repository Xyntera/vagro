/* #1458 THE HALF OF THE MANIFEST THAT CARRIES THE CLAIM.

   `verify_dist` compared the chunk list and never looked at `built_from` - the field `/api/health` serves and the one a person reads
   to answer "which commit is running". A manifest with a right chunk list and a wrong sha passed the gate and was caught later by
   `liveness.sh`, which is two checks disagreeing rather than one check being right.

   THE GUARANTEE IS NOT EQUALITY, and the reviewer said it better than the first version of this file did: the manifest names the
   source commit, and the tree that carries it is usually that commit's child, so equality would fail on every merge that carries a
   dist change - which is most of them. The rule is the one liveness.sh already applies on the deployed side: **this commit, or an
   ancestor whose public source is identical**.

   THE SCRIPT IS DRIVEN with real shas from this repository and manifests built for the case, so a rule that stops holding fails
   here rather than in a deploy.

   A RED HERE MEANS: a manifest built from other code would pass the gate, or one that names no commit would. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const script = join(root, 'ops/deploy/built-from-check.sh');
/* the gate runs the suite inside `git archive`, which has no .git: the repository is named rather than assumed, and the gate
   exports VAGRO_GIT_REPO for exactly this. A test that reads history and does not know where it is reads nothing. */
const repo = process.env.VAGRO_GIT_REPO || root;
const git = (args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();

const tree = git(['rev-parse', 'HEAD']);
const dir = mkdtempSync(join(tmpdir(), 'builtfrom-'));
const manifest = (obj) => { const p = join(dir, 'm.json'); writeFileSync(p, JSON.stringify(obj)); return p; };
const run = (man, t, p) => {
  try {
    return { code: 0, out: execFileSync('bash', [script, man, t, repo], { encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status === undefined ? 1 : e.status, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

/* the real manifest on the real tree: it names the source commit, which is this commit's parent */
{
  const r = run(join(root, 'public/dist/preload.json'), tree, repo);
  assert.equal(r.code, 0, 'the committed manifest describes this tree: ' + r.out.trim());
  assert.match(r.out, /is an ancestor of .* with identical public source|is this commit/);
}

/* the same manifest names this commit itself - the case where no dist commit was made */
{
  const bf = JSON.parse(execFileSync('cat', [join(root, 'public/dist/preload.json')], { encoding: 'utf8' })).built_from;
  const r = run(manifest({ built_from: bf, chunks: [] }), bf, '.');
  assert.equal(r.code, 0, 'a manifest naming the tree commit itself passes: ' + r.out.trim());
  assert.match(r.out, /is this commit/);
}

/* an ancestor whose public source has moved on since the build: the bundle in this commit is not what that source produces */
{
  const older = git(['rev-list', '--max-parents=0', 'HEAD']); /* the root commit: an ancestor with a very different public source */
  const r = run(manifest({ built_from: older }), tree, repo);
  assert.equal(r.code, 1, 'an ancestor with changed public source is blocked: ' + r.out.trim());
  assert.match(r.out, /public source changed after the build/);
}

/* built from other code: not an ancestor at all */
{
  const r = run(manifest({ built_from: 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef' }), tree, repo);
  assert.equal(r.code, 1, 'a manifest naming a commit outside this history is blocked: ' + r.out.trim());
  assert.match(r.out, /is not an ancestor/);
}

/* a manifest that names no commit at all - the "unknown" fallback for a tree without git */
{
  for (const bf of ['unknown', '']) {
    const r = run(manifest({ built_from: bf }), tree, repo);
    assert.equal(r.code, 1, 'built_from=' + JSON.stringify(bf) + ' is blocked: ' + r.out.trim());
    assert.match(r.out, /names no commit/);
  }
}

/* and it is wired into the gate's verify_dist, before the line that says the bundle is verified */
{
  const gate = execFileSync('cat', [join(root, 'ops/deploy/deploy-pr.sh')], { encoding: 'utf8' });
  const call = gate.indexOf('built-from-check.sh');
  const verified = gate.indexOf('bundle verified:');
  assert.ok(call > -1, 'verify_dist calls it');
  assert.ok(verified > -1 && call < verified, 'and before it announces the bundle verified');
}

rmSync(dir, { recursive: true, force: true });
console.log('built_from names this tree: ok');
