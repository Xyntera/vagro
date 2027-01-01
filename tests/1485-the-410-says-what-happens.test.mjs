/* #1485 THE 410 SAYS WHAT ACTUALLY HAPPENS, AND IT IS COUNTED SOMEWHERE THAT SURVIVES A DEPLOY.

   With `LEGACY_MODE=off` an old client's collect is refused with 410. Two things were wrong with how that answer was delivered:
   the body said only "please reload the game" while the CURRENT client answers a 410 with `recoverCollecting()` - a panel and a
   points resync, no reload - so the app told the player to do something it then did not do; and the hit was counted in a counter
   that a dyno restart resets, which cannot answer the only question worth asking, "is a real person stuck on an old client".

   THIS TEST DRIVES BOTH PATHS THROUGH THE ROUTE: the body a stale client reads, and the row a per-day count is read from. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { localServerDetailed } from './support/local-server.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DATA = path.join(mkdtempSync(path.join(tmpdir(), 'lk-1485-')), 'world.json'); /* #1616 a temp file per run, not a pid */

/* #1616 no port from a pid: the shared helper starts the server with PORT=0 and reads the port from the boot line the
   child printed, so the port is the kernel's and the server is provably this test's own. */
async function boot(t, extraEnv) {
  delete process.env.DATABASE_URL;
  const started = await localServerDetailed(t, { env: Object.assign({ DATA_FILE: DATA, PGSSL: 'false' }, extraEnv || { }, extraEnv || {}) });
  const B = started.base, child = started.child;
  return { B, cleanup: () => {} }; /* the helper kills the child through t.after */
}

const J = { 'content-type': 'application/json' };
/* #1505 A JOIN THAT MEANS TO BE A PERSON HAS TO LOOK LIKE ONE: Node's fetch sends `undici`, a strong automation signal, so a join with
   no user agent is now a test account and `marked` comes back true. The default in a test should be the ordinary case. */
const join = async (B) => { const r = await fetch(B + '/api/join', { method: 'POST', headers: Object.assign({ 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', 'accept-language': 'en-IN' }, J), body: JSON.stringify({ name: 'L' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true }) }); const b = await r.json(); return { id: b.player.id, auth: Object.assign({ authorization: 'Bearer ' + b.token }, J) }; };

test('with legacy off, the 410 tells the truth and leaves a row', async (t) => {
  const { B, cleanup } = await boot(t, { LEGACY_COLLECT: 'off' });
  try {
    const p = await join(B);
    const r = await fetch(B + '/api/players/' + p.id + '/collect', { method: 'POST', headers: p.auth, body: JSON.stringify({ item: 'banana', city: 'kerala' }) });
    assert.equal(r.status, 410, 'an old client is refused, not paid');
    const body = await r.json();
    assert.match(body.error, /out of date/i, 'the body says the game is out of date: ' + body.error);
    assert.match(body.error, /reload/i, 'and that a reload is how to get the current version');
    assert.match(body.error, /login and saved points stay/i, 'and the promise the current client actually delivers: nothing is lost');
    /* the row, read from the store the server wrote, not from a counter in its memory */
    const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    const rows = saved.legacy410s || [];
    assert.equal(rows.length, 1, 'one hit, one row');
    assert.equal(rows[0].player_id, p.id, 'the row names the account, so a real person can be found');
    assert.equal(rows[0].marked, false, 'and whether it is a rig');
  } finally { cleanup(); }
});
