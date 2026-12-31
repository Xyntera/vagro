/* #1468 A live pid is not proof of a live gate.

   The gate lock refuses while its pid answers kill -0. A pid can be REUSED by an unrelated long-lived process, and from then on
   the gate refuses forever - with the same words it uses for a real gate, so a wedged gate looks exactly like a gate with nothing
   to do. #1466 made the lock enforced instead of remembered; this bounds it in time.

   The lock now carries when it was taken. A lock older than any real gate run (90 minutes by default, VAGRO_GATE_LOCK_MAX_MINUTES)
   whose pid still answers kill -0 is REPORTED as suspect, with the command to check it by hand, and still refuses: an old lock that
   really is a gate must not be broken by a second one either.

   WHAT THIS CANNOT SEE: it drives the shipped script's lock branch, not a real pid reuse. The case is built by writing a lock with
   the current shell's pid and a timestamp in the past, which is the state reuse produces.

   AND THE EDGE THAT STAYS: kill -0 answering EPERM is read as "gone", because on a single-user sandbox the only process we cannot
   signal is one that does not exist. That is documented in ops/deploy/README.md rather than left quietly correct. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const script = join(root, 'ops/deploy/deploy-pr.sh');

const lock = join('/tmp', 'gate-lock-test-' + process.pid);
const fakeRepo = join('/tmp', 'not-a-repo-' + process.pid);
mkdirSync(fakeRepo, { recursive: true }); /* the script cd's into REPO before it reads the lock */
const writeLock = (pid, at) => writeFileSync(lock, pid + (at === null ? '' : ' ' + at) + '\n');

/* run only far enough to reach the lock branch: the tree is not a repo, so anything past the lock exits on its own */
const run = () => {
  if (!require('node:fs').existsSync(fakeRepo)) require('node:fs').mkdirSync(fakeRepo, { recursive: true });
  const r = spawnSync('bash', [script], {
    cwd: '/tmp', encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: process.env.HOME, VAGRO_GATE_LOCK: lock, VAGRO_REPO: fakeRepo },
  });
  return { code: r.status, out: String(r.stdout || '') + String(r.stderr || '') };
};

const ME = String(process.pid);

/* #1585 THE RULE CHANGED AND THIS TEST FOLLOWS IT. Staleness is the age of the HEARTBEAT, not a pid that answers kill -0: a lock
   whose beat is older than VAGRO_GATE_LOCK_STALE_SECONDS means that gate is gone, whatever its pid number now belongs to. So this
   case is no longer "report it and refuse" - it is "say how stale it is and take it", which is the whole point of the change. */
test('a lock whose heartbeat stopped is taken, and says how stale it was', () => {
  writeLock(ME, Math.floor(Date.now() / 1000) - 3 * 60 * 60); /* three hours without a beat */
  const r = run();
  assert.match(r.out, /has not been refreshed for \d+s \(holder pid \d+\)/, 'it says how stale the beat is: ' + r.out.trim());
  assert.match(r.out, /so that gate is gone: taking it/, 'and takes it rather than wedging the tree');
});

test('a fresh lock still refuses in the ordinary words', () => {
  writeLock(ME, Math.floor(Date.now() / 1000) - 60);
  const r = run();
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /another gate is running in this tree/, r.out.trim());
  assert.doesNotMatch(r.out, /minutes old/, 'a young lock is not reported as suspect');
});

test('a lock whose pid is gone is taken, as before', () => {
  writeLock('999999', Math.floor(Date.now() / 1000) - 3 * 60 * 60);
  const r = run();
  assert.match(r.out, /so that gate is gone: taking it/, r.out.trim());
});

test('a lock from before this change, with no timestamp, is still read', () => {
  writeLock(ME, null); /* the old format: a bare pid */
  const r = run();
  assert.equal(r.code, 1, r.out.trim());
  assert.match(r.out, /another gate is running in this tree/, 'an unreadable age does not become a pass: ' + r.out.trim());
});

test('the lock records when it was taken, and the take is atomic', () => {
  const s = readFileSync(script, 'utf8');
  assert.match(s, /printf '%s %s\\n' "\$\$" "\$\(date \+%s\)" > "\$LOCK" \) 2>\/dev\/null; \}/, 'the lock carries its own timestamp');
  assert.match(s, /set -o noclobber/, 'and is created by a redirect that cannot overwrite an existing lock');
});

rmSync(lock, { force: true });
rmSync(fakeRepo, { recursive: true, force: true });
