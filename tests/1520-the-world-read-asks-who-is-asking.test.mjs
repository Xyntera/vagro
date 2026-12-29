/* #1520 `/api/world` returned up to 60 players with unrounded positions to anyone who asked: a bearer was checked only when `near`
   was present, and only to decide the ordering origin. So the wider read handed out exactly what `/api/near` had just been made to
   protect, one call instead of one per id. It now requires the caller's own token, which every legitimate caller already sends. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('#1520 the world read requires the caller, and refuses somebody else\'s id', async () => {
  const PORT = 9111 + (process.pid % 20);
  const DATA = '/tmp/lk-1520-' + process.pid + '.json';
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
    const join = async () => fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'W' + Math.random().toString(36).slice(2, 8), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const a = await join(), b = await join();
    const get = (q, token) => fetch(B + '/api/world?city=' + a.player.city + q, { headers: token ? { authorization: 'Bearer ' + token } : {} }).then((r) => r.status);

    assert.equal(await get(''), 401, 'no token and no near: refused');
    assert.equal(await get('&near=' + a.player.id), 401, 'a named caller with no token: refused');
    assert.equal(await get('&near=' + a.player.id, b.token), 401, 'somebody else\'s token does not open the caller\'s world read');
    assert.equal(await get('&near=' + a.player.id, a.token), 200, 'the caller with their own token reads the world');
  } finally { cleanup(); }
});
