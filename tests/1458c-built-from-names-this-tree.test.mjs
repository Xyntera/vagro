/* #1458 THE HALF OF THE MANIFEST THAT CARRIES THE CLAIM.

   `verify_dist` compared the chunk list and never looked at `built_from` - the field `/api/health` serves and the one a person reads
   to answer "which commit is running". A manifest with a right chunk list and a wrong sha passed the gate and was caught later by
   `liveness.sh`, which is two checks disagreeing rather than one check being right.

   THE RULE: the manifest names the SOURCE commit the bundle was built from, and the tree commit that carries it is either that
   commit itself or its child. That relationship is checked, not noted.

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
const git = (args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();

const tree = git(['rev-parse', 'HEAD']);
const parent = git(['rev-parse', 'HEAD^']);
const dir = mkdtempSync(join(tmpdir(), 'builtfrom-'));
const manifest = (obj) => { const p = join(dir, 'm.json'); writeFileSync(p, JSON.stringify(obj)); return p; };
const run = (man, t, p) => {
  try {
    return { code: 0, out: execFileSync('bash', [script, man, t, p], { encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status === undefined ? 1 : e.status, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

/* the real manifest on the real tree: it names the source commit, which is this commit's parent */
{
  const r = run(join(root, 'public/dist/preload.json'), tree, parent);
  assert.equal(r.code, 0, 'the committed manifest describes this tree: ' + r.out.trim());
  assert.match(r.out, /is this commit or the source commit it sits on/);
}

/* the same manifest names this commit itself - the case where no dist commit was made */
{
  const bf = JSON.parse(execFileSync('cat', [join(root, 'public/dist/preload.json')], { encoding: 'utf8' })).built_from;
  assert.equal(run(manifest({ built_from: bf, chunks: [] }), bf, 'none').code, 0, 'a manifest naming the tree commit itself passes');
}

/* built from other code: neither this commit nor its parent */
{
  const r = run(manifest({ built_from: 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef' }), tree, parent);
  assert.equal(r.code, 1, 'a manifest built from other code is blocked: ' + r.out.trim());
  assert.match(r.out, /is neither this commit/);
}

/* a manifest that names no commit at all - the "unknown" fallback for a tree without git */
{
  for (const bf of ['unknown', '']) {
    const r = run(manifest({ built_from: bf }), tree, parent);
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
