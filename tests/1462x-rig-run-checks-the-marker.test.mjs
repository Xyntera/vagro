/* #1462x A driver run that forgot the marker fails the run.

   Between 12:44 and 15:01 on 23 Dec eleven unmarked players joined production from ad-hoc CDP drivers, each cleaned up by hand after
   the watch found it an hour later. The helper exists (lib/cdp.mjs) but nothing makes a driver import it; what IS enforceable is that
   the run fails when the marker did not get set. `ops/rig/run.mjs` runs the driver, then runs unmarked-check.mjs, and fails the run.

   WHAT THIS CANNOT SEE: it does not connect to a database, so it pins the failure paths only - the check that could not run, and a
   driver that exits non-zero. The success path is a real run with DATABASE_URL set. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const runner = join(root, 'ops/rig/run.mjs');
const dir = join('/tmp', 'rig-run-test-' + process.pid);
mkdirSync(dir, { recursive: true });
const driver = (name, code) => { const p = join(dir, name); writeFileSync(p, code); return p; };

const run = (driverPath, env = {}) => spawnSync(process.execPath, [runner, driverPath], {
  encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env },
});

test('a run whose marker check could not run is a failure, not a pass', () => {
  /* the blank-red lesson: a check that reports nothing looks exactly like a check that passed */
  const r = run(driver('ok.mjs', 'process.exit(0);'), { DATABASE_URL: '' });
  assert.equal(r.status, 3, String(r.stdout) + String(r.stderr));
  assert.match(String(r.stderr), /THE MARKER CHECK DID NOT PASS/);
  assert.match(String(r.stderr), /not a cleanup task/);
});

test('a driver that exits non-zero fails the run even when the check passes', () => {
  const r = run(driver('bad.mjs', 'process.exit(5);'), { DATABASE_URL: '' });
  assert.notEqual(r.status, 0, 'the run failed');
  assert.match(String(r.stderr), /THE MARKER CHECK DID NOT PASS|the driver exited 5/);
});

test('the runner runs the check after the driver, not instead of it', () => {
  const src = readFileSync(runner, 'utf8');
  assert.match(src, /unmarked-check\.mjs/, 'it runs the check that already exists');
  assert.ok(src.indexOf('spawnSync(process.execPath, [driver') < src.indexOf("join(here, 'unmarked-check.mjs')"),
    'after the driver, so the rows it created are the ones counted');
});

/* the module body finishes before the tests run, so cleanup has to be registered, not executed here */
after(() => rmSync(dir, { recursive: true, force: true }));
