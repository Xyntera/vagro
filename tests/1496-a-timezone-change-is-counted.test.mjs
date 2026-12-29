/* #1496 THE DAY IS BUILT FROM AN OFFSET THE CLIENT SENDS, AND NOTHING STOPPED IT BEING MOVED.

   The reader drove `streak.js` on 29 Dec: at 07:07Z an offset of -720 or -480 makes today yesterday, so a streak day can be banked or
   a missed one repaired, and the +/-840 window spans 26 hours so two dates are reachable at any instant. Rejecting the change would
   punish the honest traveller that #1477a exists for, so the change is allowed and made VISIBLE: every change is counted, per player,
   with the size of the shift in hours, and the last five are kept on the account.

   What this drives: a ping that moves the offset is counted once, a second ping with the same offset is not counted again, and the
   size of the shift is the one that happened. What it does NOT do is stop the day moving - that is the product decision, and this
   file exists so the moving is visible in the data rather than only in the arithmetic. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8941 + (process.pid % 20);
const DATA = '/tmp/lk-1496-' + process.pid + '.json';
const J = { 'content-type': 'application/json' };

test('a timezone change is counted once, with the size of the shift', async () => {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');
    const health0 = await fetch(B + '/api/health').then((r) => r.json());
    /* the mutation first: the counters exist and are readable, so a zero below means zero counted and not a missing field */
    assert.ok(health0.tzChanges && typeof health0.tzChanges.total === 'number', 'health carries the counter at all');
    assert.equal(health0.tzChanges.total, 0, 'and it starts at zero');

    const b = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Tz' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const auth = Object.assign({ authorization: 'Bearer ' + b.token }, J);
    const ping = (tz) => fetch(B + '/api/players/' + b.player.id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify({ tz, x: 0, z: 0, city: b.player.city }) }).then((r) => r.json());

    await ping(330); /* unchanged: nothing to count */
    const same = await fetch(B + '/api/health').then((r) => r.json());
    assert.equal(same.tzChanges.total, 0, 'a ping that repeats the offset is not a change');

    const moved = await ping(-720); /* 17.5 hours: the shift the reader used to claim yesterday */
    assert.equal(moved.today, '2026-12-28', 'and the day the server reports has moved with it: ' + moved.today);
    const after = await fetch(B + '/api/health').then((r) => r.json());
    assert.equal(after.tzChanges.total, 1, 'one change, counted: ' + JSON.stringify(after.tzChanges));
    assert.equal(after.tzChanges.players, 1, 'for one player');
    assert.ok(after.tzChanges.largestHours >= 17 && after.tzChanges.largestHours <= 18, 'and the shift is 17.5 hours: ' + after.tzChanges.largestHours);

    await ping(-720);
    const again = await fetch(B + '/api/health').then((r) => r.json());
    assert.equal(again.tzChanges.total, 1, 'repeating the new offset does not count again');

    const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    const log = ((saved.players[b.player.id] || {}).facts || {}).tzLog || [];
    assert.equal(log.length, 1, 'the account keeps the change: ' + JSON.stringify(log));
    assert.equal(log[0].from, 330, 'with the offset it came from');
    assert.equal(log[0].to, -720, 'and the one it moved to');
  } finally { cleanup(); }
});
