/* #1525 THE MERGE AUDIT WAS NEVER MEASURED ON A DEPLOY.

   build-info.js serves `public/dist/merge-audit.json` and reports `note: merge-audit.json could not be read` when it is absent, which
   is the honest thing to do with a missing measurement. The deploy wrote it to `$BG/dist/merge-audit.json` - `$BG` is the extracted
   ARCHIVE ROOT, whose dist is `public/dist` - so node exited with ENOENT, a `|| echo` swallowed it, and every deploy this line has
   run shipped with the health body saying the audit was not measured. A number nobody could read looked like a number.

   Two more holes in the same file family: the normal merge-and-deploy path (deploy-tail.sh) did not derive the audit at all, so it
   shipped the BUILD-time number, which by #1467's own reasoning lags the merges that landed after the branch was cut; and that same
   file asked GitHub for a SQUASH merge, which this repository bans - a squash replaces the commits the suite ran on with one new
   commit, and tree-assert compares trees, so a squash passed it unnoticed.

   THE PROPERTY: the path the deploy writes is the path the server reads, every deploy path derives it, and no script asks for a
   squash. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

const info = read('build-info.js');
const sha = read('ops/deploy/deploy-sha.sh');
const tail = read('ops/deploy/deploy-tail.sh');
const pr = read('ops/deploy/deploy-pr.sh');
const merge = read('ops/deploy/merge-pr.sh');

/* one path: what the server reads is what the deploy writes */
assert.match(info, /readFileSync\(join\(dir, 'public\/dist\/merge-audit\.json'\)/, 'the server reads public/dist/merge-audit.json');
assert.match(sha, /\$BG\/public\/dist\/merge-audit\.json/, 'deploy-sha writes that same path');
assert.match(tail, /\$BG\/public\/dist\/merge-audit\.json/, 'and so does the normal merge-and-deploy tail');

/* the wrong path is gone, not just supplemented */
assert.ok(!/\$BG\/dist\/merge-audit\.json/.test(sha), 'deploy-sha no longer writes into a directory the archive does not have');
assert.ok(!/\$BG\/dist\/merge-audit\.json/.test(tail), 'and neither does the tail');

/* the build path keeps writing into its staging tree, whose dist becomes public/dist (deploy-pr copies $B/public/dist) */
assert.match(pr, /node "\$DEPLOY_DIR\/merge-audit\.mjs" "\$T\/dist\/merge-audit\.json"/, 'the build writes its own staging dist');
assert.match(pr, /build_tree "\$B\/public"/, 'and the staging tree it writes into is the one that is copied to public/dist');

/* every deploy path derives it, and derives it before the archive is packed */
assert.match(tail, /node "\$DEPLOY_DIR\/merge-audit\.mjs" "\$BG\/public\/dist\/merge-audit\.json" "\$SHA"/, 'the tail runs the audit against the sha that is shipping');
const writes = [...tail.matchAll(/node "\$DEPLOY_DIR\/merge-audit\.mjs" "\$BG\/public\/dist\/merge-audit\.json" "\$SHA"/g)].length;
const tars = [...tail.matchAll(/tar -czf \/tmp\/src\.tgz/g)].length;
assert.equal(writes, 2, 'both paths in the tail derive it: the fresh merge and the resume');
assert.equal(tars, 2, 'and there are exactly two archives');
for (const m of tail.matchAll(/tar -czf \/tmp\/src\.tgz/g)) {
  const before = tail.slice(0, m.index);
  /* the anchor is build-id.txt, which is written on the same line that extracts the tree: naming the extraction command itself would
     put a command name in this file that the absence rule (#1460) then has to judge as git use, and this file runs no commands */
  assert.ok(before.lastIndexOf('node "$DEPLOY_DIR/merge-audit.mjs"') > before.lastIndexOf('build-id.txt'), 'the audit is written after the tree is extracted and before it is tarred');
}

/* a missing audit still does not stop a deploy, but it names itself */
assert.match(sha, /\[ -s "\$BG\/public\/dist\/merge-audit\.json" \] \|\| echo "merge-audit: /, 'deploy-sha checks the file exists and says so when it does not');

/* no script asks for a squash */
for (const [name, src] of [['deploy-tail.sh', tail], ['merge-pr.sh', merge], ['deploy-pr.sh', pr]]) {
  assert.ok(!/"merge_method"\s*:\s*"squash"/.test(src), name + ' does not ask GitHub for a squash merge');
}
assert.match(tail, /"merge_method":"merge"/, 'the tail asks for a merge commit');
assert.match(merge, /merge_method:"merge"/, 'and merge-pr.sh has always asked for one');

console.log('1525 merge audit: one path, derived on every deploy path, and no squash');
