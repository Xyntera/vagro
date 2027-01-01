/* #1489 A STAMP THAT PAID MUST KEEP THE DAY. THE MECHANIC IN FOUR CALLS.

   This is the probe that found #976, written down as a test. On 29 December the stamp route answered `awarded: 120, stampsEver: 1`
   against production and `kept_days` had no row: the day write had been inserted at the first matching COMMIT, which belonged to
   `claimTravelerPaid`. The suite was green throughout, because nothing drove a stamp and then looked at the row - the route's own
   test only checked that the payout was in a transaction.

   What this asserts is the invariant main named: everything that was paid is counted. A stamp that pays and keeps no day is a player
   who did the thing and got nothing for it, which is the failure the whole mechanic exists to remove. */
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
const DATA = path.join(mkdtempSync(path.join(tmpdir(), 'lk-1489-')), 'world.json'); /* #1616 a temp file per run, not a pid */

/* #1616 no port from a pid: the shared helper starts the server with PORT=0 and reads the port from the boot line the
   child printed, so the port is the kernel's and the server is provably this test's own. */
async function boot(t) {
  delete process.env.DATABASE_URL;
  const started = await localServerDetailed(t, { env: Object.assign({ DATA_FILE: DATA, PGSSL: 'false' }) });
  const B = started.base, child = started.child;
  return { B, cleanup: () => {} }; /* the helper kills the child through t.after */
}

test('a stamp that pays keeps the day it was paid in', async (t) => {
  const { B, cleanup } = await boot(t);
  try {
    const J = { 'content-type': 'application/json' };
    const joined = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Stamp' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const id = joined.player.id, city = joined.player.city;
    const auth = Object.assign({ authorization: 'Bearer ' + joined.token }, J);
    /* the player has to be in the city to stamp it, and now the dev store answers that question from the positions it recorded
       rather than from a constant `true` - so the test pings first, which is what a player does. */
    await fetch(B + '/api/players/' + id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify({ tz: 330, x: 0, z: 0, city }) }).then((r) => r.json());
    const stamp = await fetch(B + '/api/players/' + id + '/stamp', { method: 'POST', headers: auth, body: JSON.stringify({ city }) }).then((r) => r.json());
    assert.equal(stamp.awarded, 120, 'the stamp paid: ' + JSON.stringify(stamp));

    /* the row, read from the store the server wrote */
    const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    const perDay = (saved.keptDays || {})[id] || {};
    const days = Object.keys(perDay);
    assert.equal(days.length, 1, 'exactly one day row: ' + JSON.stringify(perDay));
    assert.equal(perDay[days[0]].stamps, 1, 'and it is the stamp that is counted in it');

    const ping = await fetch(B + '/api/players/' + id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify({ tz: 330, x: 0, z: 0, city }) }).then((r) => r.json());
    assert.equal(ping.keptDay, ping.today, 'and the server tells the client the day is kept: keptDay=' + ping.keptDay + ' today=' + ping.today);
    assert.equal(Number(ping.streak), 1, 'the streak moves because the server saw the award');
  } finally { cleanup(); }
});
