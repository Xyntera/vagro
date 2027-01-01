/* #1514 Two read routes took any id and returned that player's data to anyone who named them. `/api/visits` is one player's own
   record and now requires that player's token; `/api/near` returns somebody else's position and now requires a signed-in caller,
   which stops anonymous scraping even though the server cannot check a friendship the client keeps. Leaderboards and the founder
   number are deliberately untouched: their openness is the point. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { localServer } from './support/local-server.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('#1514 visits are the owner\'s, near needs a signed-in caller, public reads stay open', async (t) => {
  /* #1616 the server picks its own port and the helper reads it back from the boot line, so two runs of this file cannot collide */
  const DATA = path.join(mkdtempSync(path.join(tmpdir(), 'lk-1514-')), 'world.json');
  const env = Object.assign({}, process.env, { DATA_FILE: DATA, PGSSL: 'false'  });
  const B = await localServer(t, { env });
    const J = { 'content-type': 'application/json' };
    const join = async () => fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'R' + Math.random().toString(36).slice(2, 8), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const a = await join(), b = await join();
    const bearer = (t) => ({ authorization: 'Bearer ' + t });
    const get = (p, t) => fetch(B + p, { headers: t ? bearer(t) : {} }).then((r) => r.status);

    assert.equal(await get('/api/visits?id=' + a.player.id), 401, 'a visit history with no token is refused');
    assert.equal(await get('/api/visits?id=' + a.player.id, b.token), 401, 'somebody else\'s token does not open it');
    assert.equal(await get('/api/visits?id=' + a.player.id, a.token), 200, 'the owner reads their own visits');

    assert.equal(await get('/api/near?id=' + a.player.id), 401, 'somebody else\'s position with no token is refused');
    assert.equal(await get('/api/near?id=' + a.player.id, b.token), 200, 'a signed-in caller may ask');

    /* the public reads are untouched on purpose */
    assert.equal(await get('/api/founder?id=' + a.player.id), 200, 'the founder number stays public');
});
