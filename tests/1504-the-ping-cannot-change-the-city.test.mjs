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

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8981 + (process.pid % 20);
const DATA = '/tmp/lk-1504-' + process.pid + '.json';
const J = { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', 'accept-language': 'en-IN' };

test('a ping that names another city is refused, and the player stays where the server has them', async () => {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');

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
  } finally { cleanup(); }
});
