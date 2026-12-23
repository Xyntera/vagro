/* #1462aa An edit that matched nothing must fail.

   Twice on 23 Dec a patch reported success and changed nothing: a rewrite that replaced everything from a test to the end of its
   file (deleting a desktop test that the next PR body then described as updated), and a `String.replace` whose pattern that rewrite
   had removed. Both printed ok. The second was found by a reviewer reading the tree, three PRs later.

   WHAT THIS CANNOT SEE: it drives dev/replace.mjs, not the many ad-hoc edits made in a shell. The guard only helps when an edit goes
   through it - which is the reason to make it the way edits are made rather than a thing to remember. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after } from 'node:test';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const tool = join(root, 'dev/replace.mjs');
const dir = join('/tmp', 'replace-test-' + process.pid);
mkdirSync(dir, { recursive: true });
after(() => rmSync(dir, { recursive: true, force: true }));

const run = (file, edits) => {
  const p = join(dir, 'edits.json');
  writeFileSync(p, JSON.stringify(edits));
  return spawnSync(process.execPath, [tool, file, p], { encoding: 'utf8' });
};

test('an edit that matches nothing fails and writes nothing', () => {
  const f = join(dir, 'a.txt');
  writeFileSync(f, 'alpha beta\n');
  const r = run(f, [{ old: 'gamma', new: 'delta' }]);
  assert.equal(r.status, 1, String(r.stderr));
  assert.match(String(r.stderr), /matched 0 time\(s\), expected 1/);
  assert.equal(readFileSync(f, 'utf8'), 'alpha beta\n', 'the file is untouched');
});

test('an edit that matches twice fails rather than taking the first', () => {
  const f = join(dir, 'b.txt');
  writeFileSync(f, 'x x\n');
  const r = run(f, [{ old: 'x', new: 'y' }]);
  assert.equal(r.status, 1);
  assert.match(String(r.stderr), /matched 2 time\(s\)/);
});

test('an edit whose replacement is identical is not a success', () => {
  const f = join(dir, 'c.txt');
  writeFileSync(f, 'alpha\n');
  const r = run(f, [{ old: 'alpha', new: 'alpha' }]);
  assert.equal(r.status, 1);
  assert.match(String(r.stderr), /left the file unchanged since the edit before it/);
});

test('a real edit is applied and counted', () => {
  const f = join(dir, 'd.txt');
  writeFileSync(f, 'alpha beta\n');
  const r = run(f, [{ old: 'beta', new: 'gamma' }]);
  assert.equal(r.status, 0, String(r.stderr));
  assert.equal(readFileSync(f, 'utf8'), 'alpha gamma\n');
  assert.match(String(r.stdout), /1 edit\(s\) applied/);
});

test('the later edit sees the earlier one, and a stale pattern is caught', () => {
  const f = join(dir, 'e.txt');
  writeFileSync(f, 'one two\n');
  /* the first edit removes the text the second expects: exactly the #896/#897 failure */
  const r = run(f, [{ old: 'two', new: 'three' }, { old: 'two', new: 'four' }]);
  assert.equal(r.status, 1, 'the stale second edit fails the whole file');
  assert.equal(readFileSync(f, 'utf8'), 'one two\n', 'and nothing is written');
});
