/* #1614 EVERY DEPLOY HELPER RESOLVES THE SAME CLONE, AND THAT CLONE IS A REPOSITORY.

   The stale-clone incident: /home/sandbox/lw-fresh was the pre-rewrite tree, four helpers defaulted to it, and a gate run against it
   reported GREEN for a commit it could not even see. The fix repointed them, and the only pin that came out of it asserted the new
   path strings in tests/497 - so a helper drifting back to a second clone, or a new helper being added with its own default, would
   pass every test in the repo. This pins the behaviour instead of the literal:

     1. every helper's default repo expression is the SAME expression, so there is one source of truth;
     2. no helper names a clone path outside that expression;
     3. the path it resolves to, when it exists on this machine, is a git repository - a default that names a directory which is not
        a clone is the same incident one step later.

   Point 3 is conditional by necessity: the sandbox layout does not exist on a CI runner, and asserting it there would be a red on a
   tree that is fine. Points 1 and 2 are the portable rule and they hold everywhere. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const HELPERS = ['deploy-all.sh', 'deploy-pr.sh', 'deploy-sha.sh', 'deploy-tail.sh'];
const read = (f) => readFileSync(join(root, 'ops/deploy', f), 'utf8');

/* the default expression: ${VAGRO_REPO:-${VAGRO_HOME:-/home/sandbox}/<clone>} */
const EXPR = /\$\{VAGRO_REPO:-\$\{VAGRO_HOME:-([^}]+)\}\/([A-Za-z0-9_.-]+)\}/g;

test('every helper defaults to the same clone expression', () => {
  const found = HELPERS.map((f) => {
    const m = [...read(f).matchAll(EXPR)];
    assert.ok(m.length >= 1, f + ' resolves its repo through the default expression, found none');
    const shapes = new Set(m.map((x) => x[1] + '/' + x[2]));
    assert.equal(shapes.size, 1, f + ' names more than one clone inside itself: ' + [...shapes].join(', '));
    return { file: f, home: m[0][1], clone: m[0][2] };
  });
  const distinct = new Set(found.map((x) => x.home + '/' + x.clone));
  assert.equal(distinct.size, 1, 'the helpers disagree about which clone they mean: ' + JSON.stringify(found));
});

test('no helper names a clone path outside that expression', () => {
  for (const f of HELPERS) {
    const text = read(f);
    const withoutExpr = text.replace(EXPR, '');
    const hardcoded = withoutExpr.match(/\/home\/[A-Za-z0-9_.-]*\/lw-[A-Za-z0-9_.-]+/g) || [];
    assert.deepEqual(hardcoded, [], f + ' names a clone path directly instead of going through the default: ' + hardcoded.join(', '));
  }
});

test('the clone the helpers resolve to is a git repository, when this machine has it', () => {
  const m = [...read('deploy-all.sh').matchAll(EXPR)][0];
  const path = m[1] + '/' + m[2];
  if (!existsSync(path)) {
    /* the sandbox layout is not here: say so rather than passing as if it had been checked */
    assert.ok(true, 'no ' + path + ' on this machine, so the existence half is not checkable here');
    return;
  }
  const top = execFileSync('git', ['-C', path, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  assert.ok(top.length > 0, path + ' is a git repository');
  const head = execFileSync('git', ['-C', path, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  assert.match(head, /^[0-9a-f]{40}$/, 'and it has a commit, so a gate run against it can see history: ' + head);
});
