/* #1518 The sampler keeps only gaps under 2000 ms so one backgrounded-tab gap cannot dominate the median, and `worstMs` was the
   largest of the KEPT gaps - so a five-second freeze reported a worst of two. The number whose whole purpose is the hitch a player
   complains about could not show it. `worstMs` is now the largest gap of any length, taken before the filter; `frames` counts the
   gaps kept and `sampled` counts the frames seen, because they are different populations. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('#1518 a freeze survives to the row, and the two frame counts are both stored', async () => {
  const PORT = 9051 + (process.pid % 20);
  const DATA = '/tmp/lk-1518-' + process.pid + '.json';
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
    const post = (body) => fetch(B + '/api/perf', { method: 'POST', headers: J, body: JSON.stringify(body) }).then((r) => r.status);
    /* a session whose worst frame is a five-second freeze, with median and p95 over the kept gaps */
    assert.equal(await post({ sessionId: 'freeze1', why: 'frames', frames: 600, sampled: 640, medianMs: 40, p95Ms: 50, worstMs: 5000, device: 'test', w: 390, h: 844 }), 200, 'a freeze longer than two seconds is a valid report');
    const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    const row = (data.clientPerf || []).find((r) => r.session === 'freeze1');
    assert.ok(row, 'the report was recorded');
    assert.equal(row.worst, 5000, 'the worst frame is the freeze, not the largest kept gap');
    assert.equal(row.frames, 600, 'frames is the gaps kept');
    assert.equal(row.sampled, 640, 'and sampled is the frames seen, so a session that dropped long gaps says so');
  } finally { cleanup(); }
});

test('#1518 the stored hash is not a bearer', async () => {
  /* the perf route found its owner with `token = ANY([hashToken(given), given])`, so a row holding `h:<sha256>` matched when the
     client sent `h:<sha256>` itself. A leak of that column would then be an authentication leak. The row is verified with
     checkToken now, which hashes what was given - so a digest presented as a token hashes to something else and fails. */
  const { createHash } = await import('node:crypto');
  const PORT = 9071 + (process.pid % 20);
  const DATA = '/tmp/lk-1518b-' + process.pid + '.json';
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
    const b = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'H' + Math.random().toString(36).slice(2, 8), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const digest = 'h:' + createHash('sha256').update(String(b.token)).digest('hex');
    const report = (auth) => fetch(B + '/api/perf', { method: 'POST', headers: Object.assign({ authorization: 'Bearer ' + auth }, J), body: JSON.stringify({ sessionId: 'hash' + Math.random().toString(36).slice(2, 8), why: 'frames', frames: 600, medianMs: 40, p95Ms: 50, worstMs: 60, device: 't', w: 390, h: 844 }) }).then((r) => r.status);
    assert.equal(await report(b.token), 200, 'the real token is accepted');
    const rows1 = JSON.parse(fs.readFileSync(DATA, 'utf8')).clientPerf;
    assert.equal(rows1[rows1.length - 1].player, b.player.id, 'and it attributes the row to its owner');
    await report(digest);
    const rows2 = JSON.parse(fs.readFileSync(DATA, 'utf8')).clientPerf;
    assert.equal(rows2[rows2.length - 1].player, null, 'the digest of that token is not a token: it is stored material, and presenting it must not authenticate');
  } finally { cleanup(); }
});
