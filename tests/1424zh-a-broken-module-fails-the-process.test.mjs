/* A module that cannot load must look like a failed deploy, not like a stop.

   WHY. `presence.js` and `db-error-code.js` are required at the top of server.js, and the process handlers for uncaughtException
   and unhandledRejection are installed a few lines below them. With the requires BELOW the handlers, a missing file or a syntax
   error is caught, logged, and then the event loop empties: the process exits 0, Heroku reads a clean exit as a normal stop, and
   the dyno cycles quietly instead of failing a release. A build that cannot start should fail loudly enough to stop the release.

   HOW THIS PROVES IT: a real directory, a real server.js, and one deliberately broken presence.js. Everything else is symlinked,
   so the only thing that can fail is the module under test. The assertion is on the process's exit code, which is the thing
   Heroku reads. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('a presence.js that throws on load exits non-zero', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vagro-broken-'));
  try {
    for (const name of readdirSync(ROOT)) {
      if (name === 'presence.js' || name === 'world.json') continue;
      /* server.js is COPIED, not linked: node resolves a module's requires from its real path, so a symlinked server.js would load
         the real presence.js from the real repo and this test would prove nothing */
      try {
        if (name === 'server.js') copyFileSync(join(ROOT, name), join(dir, name));
        else symlinkSync(join(ROOT, name), join(dir, name));
      } catch { /* a name we cannot link is not this test's subject */ }
    }
    writeFileSync(join(dir, 'presence.js'), 'throw new Error("presence module is broken on purpose");\n');
    const r = spawnSync(process.execPath, ['server.js'], {
      cwd: dir,
      env: { PORT: '0', DATA_FILE: join(dir, 'world.json'), PATH: process.env.PATH || '' },
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.notEqual(r.status, 0, 'the process must not exit 0 with a module it could not load: status=' + r.status + ' signal=' + r.signal);
    assert.match(String(r.stderr), /presence module is broken on purpose/, 'and the failure names itself: ' + String(r.stderr).slice(0, 200));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

console.log('a broken module fails the process instead of being swallowed by the handlers');
