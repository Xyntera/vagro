/* #1512 The perf row is evidence about a device, so it belongs to the player the request proved it was. The route used to record
   `body.playerId`, and the client's own id was null by construction (it read `state.player.id`, a property nothing assigns).
   This drives the routes: a report that carries player A's token while the body names player B must land on A, and a report with
   no token must land on nobody. Sending the wrong id on purpose is the only way to show the body is ignored - a play that sends
   the right one cannot tell the two apart. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('#1512 a perf report belongs to the token holder, and to nobody without one', async () => {
  const PORT = 9011 + (process.pid % 20);
  const DATA = '/tmp/lk-1512-' + process.pid + '.json';
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the dev-store server started');
    const J = { 'content-type': 'application/json' };
    const join = async () => fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'P' + Math.random().toString(36).slice(2, 8), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const a = await join(), b = await join();
    assert.ok(a.player && a.player.id && a.token, 'the first join returned an id and a token');
    assert.ok(b.player && b.player.id && b.token, 'the second join returned an id and a token');
    assert.notEqual(a.player.id, b.player.id, 'the two joins are different players');

    const report = (sid, bodyPlayer, token) => fetch(B + '/api/perf', {
      method: 'POST',
      headers: token ? Object.assign({ authorization: 'Bearer ' + token }, J) : J,
      body: JSON.stringify({ sessionId: sid, playerId: bodyPlayer, why: 'frames', frames: 600, medianMs: 40, p95Ms: 50, worstMs: 120, device: 'test', w: 390, h: 844 })
    }).then((r) => r.status);

    /* A's token, B's id in the body: the row must be A's. */
    assert.equal(await report('sess-a1', b.player.id, a.token), 200, 'an authenticated report is accepted');
    /* no token at all: the row must carry nobody, not the id it typed. */
    assert.equal(await report('sess-b1', b.player.id, null), 200, 'an unauthenticated report is still accepted, just unattributed');

    const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    const rows = data.clientPerf || [];
    assert.equal(rows.length, 2, 'both reports were recorded');
    const bySession = Object.fromEntries(rows.map((r) => [r.session, r]));
    assert.equal(bySession['sess-a1'].player, a.player.id, 'the row landed on the token holder, not on the id the body named');
    assert.notEqual(bySession['sess-a1'].player, b.player.id, 'the body id must never decide the owner');
    assert.equal(bySession['sess-b1'].player, null, 'a report with no token is recorded with no player rather than the name it typed');
  } finally { cleanup(); }
});
