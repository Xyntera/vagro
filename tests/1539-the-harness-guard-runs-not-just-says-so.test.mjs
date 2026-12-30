/* #1539 THE HARNESS'S STALE-BUNDLE GUARD IS DRIVEN, NOT QUOTED.

   #1530 pinned the guard by matching the sentence it prints: `assert.match(harness, /the bundle is STALE/)`. That sentence is in the
   file whether or not the guard runs - delete the process.exit, invert the comparison, comment the block out, and the regex still
   matches. The one guard that makes every visual claim in this build trustworthy was pinned by the presence of a description of it,
   which is the same shape as a test whose expected value is read off the implementation.

   So this runs the harness instead. Two trees, built here, with the bundle on one side of the source and then the other; no browser
   and no server are needed, because the guard runs before anything spawns. What is asserted is the exit code and what the process
   said, and - for the stale case - that no capture was written at all. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, cpSync, utimesSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HARNESS = fileURLToPath(new URL('../ops/rig/stub-render.mjs', import.meta.url));
const SURFACE = 'guard-probe';                     /* a surface nobody else uses, so the PNG path is ours alone */
const PNG = '/tmp/stub-' + SURFACE + '.png';

/* a tree shaped the way the harness expects: itself under ops/rig, sources under public/, the bundle under public/dist */
function tree(distNewer) {
  const root = mkdtempSync(path.join(tmpdir(), 'harness-guard-'));
  mkdirSync(path.join(root, 'ops', 'rig'), { recursive: true });
  mkdirSync(path.join(root, 'public', 'dist'), { recursive: true });
  /* the harness imports its own helpers (ops/rig/lib), so the directory travels rather than the one file */
  cpSync(path.dirname(HARNESS), path.join(root, 'ops', 'rig'), { recursive: true });
  const src = path.join(root, 'public', 'app.js');
  const dist = path.join(root, 'public', 'dist', 'app.js');
  writeFileSync(src, '// the source\n');
  writeFileSync(dist, '// the bundle\n');
  const now = Date.now() / 1000;
  /* mtimes decide the answer, so they are set rather than hoped for */
  if (distNewer) { utimesSync(src, now - 600, now - 600); utimesSync(dist, now, now); }
  else { utimesSync(dist, now - 600, now - 600); utimesSync(src, now, now); }
  return root;
}

function run(root) {
  /* NODE_OPTIONS is cleared: the gate runs the suite with an --import of its own support module, and that path is relative to the
     gate's tree - inherited into this child it fails to resolve and the harness never runs. The guard is the subject here, not the
     runner's harness. */
  const env = Object.assign({}, process.env); delete env.NODE_OPTIONS;
  return spawnSync(process.execPath, [path.join(root, 'ops', 'rig', 'stub-render.mjs'), SURFACE], {
    cwd: root, env, encoding: 'utf8', timeout: 30000,
  });
}

test('a source newer than the bundle stops the harness with exit 2 and no capture', () => {
  if (existsSync(PNG)) rmSync(PNG);
  const root = tree(false);
  try {
    const r = run(root);
    assert.equal(r.status, 2, 'the harness exits 2 before it spawns anything');
    assert.match(r.stderr, /the bundle is STALE/, 'and says why');
    /* THE MUTATION THIS TEST EXISTS FOR: delete the process.exit(2) and the sentence above still prints, the process carries on,
       hits the missing server and exits 2 anyway - so exit code plus message passes with the guard removed. What only the guard
       produces is stopping BEFORE the spawn, so that is what is asserted. */
    assert.doesNotMatch(r.stderr, /the local server did not start/, 'and stops there, rather than falling through to the next failure');
    assert.equal(existsSync(PNG), false, 'and writes no capture: a screenshot of the previous commit is worse than none');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a bundle newer than the source gets past the guard', () => {
  const root = tree(true);
  try {
    const r = run(root);
    assert.doesNotMatch(r.stderr, /the bundle is STALE/, 'the guard is what changed, not the tree');
    /* it fails later, on a server this tree does not have - which is the point: the guard is behind it */
    assert.match(r.stderr, /the local server did not start/, 'and the next thing it does is boot the server, not capture');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
