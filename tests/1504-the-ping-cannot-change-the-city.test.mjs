/* #1507 ONE PING COULD TELEPORT A PLAYER, AND THAT IS THE HOLE THE MOVEMENT GATE EXISTS TO CLOSE.

   `acceptPosition` accepted a city change at ANY distance for a ping (`OR (NOT $8::boolean AND last_city IS DISTINCT FROM $4)`) and
   reset `last_x`/`last_z` with it. So a client in Kerala pinging `{city:'tokyo', x:0, z:0}` was at Tokyo's origin with a fresh
   movement anchor: the next ping could be anywhere in Tokyo and the gate had nothing to compare against. The walking default, the
   250 m cap and the whole distance bound were bypassed by one field, and the `travelled` and `city` funnel steps were paid for it.

   What this drives, on the effect: a ping naming a different city is refused with `positionAccepted: false` and the point the server
   believes, it does not move the player's recorded city, and it pays no city funnel step. What it does NOT drive is the SQL branch
   that was deleted - the dev store accepts every position, so the route refusal is what a dev run can see. The database side is
   `tests/db/accept-position-spec.mjs`, which is skipped in the gate and says so. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { localServer } from './support/local-server.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/* #1615 NO PORT FROM A PID. This file picked 8981 + pid % 20 and lk-1504-<pid>.json; on #1143 attempt 1 another test's server held
   that port, the health probe answered from it, the joins went there and this file's data file was never written - ENOENT, a red
   check on a green tree. The shared helper starts the server with PORT=0 and reads the port from the boot line the child printed. */
const J = { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', 'accept-language': 'en-IN' };

test('a ping that names another city is refused, and the player stays where the server has them', async (t) => {
  const DATA = path.join(mkdtempSync(path.join(tmpdir(), 'lk-1504-')), 'world.json');
  delete process.env.DATABASE_URL;
  const B = await localServer(t, { env: { DATA_FILE: DATA, PGSSL: 'false' } });
  {

    const b = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Trip' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const auth = Object.assign({ authorization: 'Bearer ' + b.token }, J);
    const ping = (body) => fetch(B + '/api/players/' + b.player.id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify(body) }).then((r) => r.json());

    /* the mutation first: a ping in the stored city is accepted, so a refusal below cannot be the route refusing everything */
    const home = await ping({ city: b.player.city, x: 0, z: 0 });
    assert.notEqual(home.positionAccepted, false, 'a ping in the stored city is not refused: ' + JSON.stringify(home.positionAccepted));

    const away = await ping({ city: 'tokyo', x: 0, z: 0 });
    assert.equal(away.positionAccepted, false, 'a ping naming another city is refused: ' + JSON.stringify(away.positionAccepted));
    assert.ok(away.at && away.at.city === b.player.city, 'and it says where the server believes the player is: ' + JSON.stringify(away.at));

    const saved = JSON.parse(fs.readFileSync(DATA, 'utf8')).players || {};
    assert.equal((saved[b.player.id] || {}).city, b.player.city, 'the recorded city did not move: ' + JSON.stringify((saved[b.player.id] || {}).city));

    const h = await fetch(B + '/api/health').then((r) => r.json());
    assert.ok(h.rejects && h.rejects.city >= 1, 'and it is counted as a city refusal, not as a fast step: ' + JSON.stringify(h.rejects));

    /* the same city still works afterwards: a refusal must not lock the account out of its own city */
    const again = await ping({ city: b.player.city, x: 1, z: 1 });
    assert.notEqual(again.positionAccepted, false, 'the player can still move inside their own city: ' + JSON.stringify(again.positionAccepted));
  }
});
