/* #1519 dbBackup, dbPrune and dbSweep were boot-memory counters, so a deploy between two backups reset the surface to "runs: 1" and
   a reader would conclude the sweep runs once per deploy rather than once a day. The last ok run is written to the store and read
   back on boot; the process counter stays beside it, and `source` says which one answered.
   This is the "deploy twice with no backup in between" test: two boots over the same file, and the second one still names the last
   success rather than null or a reset count. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const LAST_OK = '2026-12-29T17:40:17.000Z';

async function boot(port, dataFile) {
  const env = Object.assign({}, process.env, { PORT: String(port), DATA_FILE: dataFile, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const B = 'http://127.0.0.1:' + port;
  let up = false;
  for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
  assert.ok(up, 'the dev-store server started');
  return { srv, B };
}

test('#1519 the last success survives a restart, and says where it came from', async () => {
  const PORT = 9091 + (process.pid % 20);
  const DATA = '/tmp/lk-1519-' + process.pid + '.json';
  /* the file the first process would have written when its backup succeeded */
  fs.writeFileSync(DATA, JSON.stringify({ lastSuccess: { backup: { okAt: LAST_OK, bytes: 375730 } } }));
  const cleanup = () => { try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    for (const pass of [1, 2]) {
      const { srv, B } = await boot(PORT, DATA);
      try {
        const h = await fetch(B + '/api/health').then((r) => r.json());
        assert.equal(h.dbBackup.lastOkAt, LAST_OK, 'pass ' + pass + ': the surface names the last successful backup, not this process');
        assert.equal(h.dbBackup.bytes, 375730, 'pass ' + pass + ': and its size, which is what makes the row evidence of a real copy');
        assert.equal(h.dbBackup.source, 'store', 'pass ' + pass + ': and says the number came from the store rather than from a counter that just reset');
        assert.equal(h.dbBackup.runs, 0, 'pass ' + pass + ': the process counter is still honest about this process having run nothing');
        assert.ok(h.dbBackup.readAt, 'pass ' + pass + ': readAt moves, so a stale reading is distinguishable from a fresh one');
      } finally { try { srv.kill(); } catch {} await new Promise((r) => setTimeout(r, 200)); }
    }
  } finally { cleanup(); }
});

test('#1519 each scheduled success writes the store, not only the counter', async () => {
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  for (const name of ['backup', 'prune', 'sweep']) {
    assert.ok(src.includes("recordLastSuccess('" + name + "'"), name + ' success must be written to the store, or a restart forgets it');
  }
});
