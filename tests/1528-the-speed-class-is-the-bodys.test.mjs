/* #1528 THE (b) ROWS OF ops/STATE-MAP.md, DRIVEN RATHER THAN PINNED.

   #1494 pins the map to the source: if a call site moves, the row that names it goes red. That catches a document that has rotted.
   It cannot catch a document that is WRONG - "the client can assert this" is a judgement about behaviour, and only a request can
   answer it. Three rows are marked (b). Two already have drives: `facts.flew` in tests/pilot-badge.test.mjs (a ping with plane at
   15 m earns the badge, car at 20 m and plane at 9 m do not) and `tz` in tests/1496 (the offset is recorded at join and a later
   ping cannot move it). This is the third, `pos.veh`, the speed class the movement gate enforces.

   WHAT IT PINS: the class comes from the ping body, per request, with no ownership behind it. A player on foot cannot take a 25 m
   step in a second; the same step with `veh: 'supercar'` in the body is accepted; the next step with no vehicle is judged at walking
   speed again. That is the map's claim, in requests.

   IF THIS ROW IS EVER CLOSED - an owned-vehicle list, a class the server decides - this test goes red on purpose. Closing a row in
   the map is a deliberate act, and a red here is how it gets recorded; do not delete the file to make it green. */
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
const DATA = path.join(mkdtempSync(path.join(tmpdir(), 'lk-1528-')), 'world.json'); /* #1616 a temp file per run, not a pid */
const J = { 'content-type': 'application/json' };

/* #1616 no port from a pid: the shared helper starts the server with PORT=0 and reads the port from the boot line the
   child printed, so the port is the kernel's and the server is provably this test's own. */
async function boot(t) {
  delete process.env.DATABASE_URL;
  const started = await localServerDetailed(t, { env: Object.assign({ DATA_FILE: DATA, PGSSL: 'false' }) });
  const B = started.base, child = started.child;
  return { srv: child, B }; /* the helper kills the child through t.after */
}

test('#1528 the movement gate takes its speed class from the ping body', async (t) => {
  const { srv, B } = await boot(t);
  const H = { 'content-type': 'application/json' };
  try {
    const j = async (p, o) => { const r = await fetch(B + p, o); return { s: r.status, b: await r.json().catch(() => ({})) }; };
    const A = (t, b) => ({ method: 'POST', headers: Object.assign({ authorization: 'Bearer ' + t }, H), body: JSON.stringify(b || {}) });
    const p = (await j('/api/join', { method: 'POST', headers: H, body: JSON.stringify({ name: 'Speed' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true, tz: 330 }) })).b;
    const city = p.player.city;
    const ping = (b) => j('/api/players/' + p.player.id + '/ping', A(p.token, Object.assign({ x: 0, z: 0, dir: 0, city }, b)));
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));

    const first = await ping({ x: 0, z: 0 });
    assert.notEqual(first.b.positionAccepted, false, 'the first point is accepted: ' + JSON.stringify(first.b).slice(0, 120));

    /* 25 m in about a second, on foot: the gate allows speed x min(60 s, gap) + 12, which is about 17 m at walking speed */
    await wait(1000);
    const walk = await ping({ x: 25, z: 0 });
    assert.equal(walk.b.positionAccepted, false, 'a 25 m step in a second is refused with no vehicle named: ' + JSON.stringify(walk.b).slice(0, 160));
    assert.ok(walk.b.at && walk.b.at.city === city, 'and the refusal carries the point the server believes');

    /* the same step, the same player, the same second - only the body changed */
    await wait(1000);
    const supercar = await ping({ x: 25, z: 0, veh: 'supercar' });
    assert.notEqual(supercar.b.positionAccepted, false, 'the same step is accepted when the body says supercar: ' + JSON.stringify(supercar.b).slice(0, 160));

    /* and the class is per request, not remembered: the next step with no vehicle is walking again */
    await wait(200);
    const walkAgain = await ping({ x: 50, z: 0 });
    assert.equal(walkAgain.b.positionAccepted, false, 'the class is not stored: the next step with no vehicle is judged at walking speed: ' + JSON.stringify(walkAgain.b).slice(0, 160));

    /* the map is the thing being kept honest: it must still call this row (b) and name the speed class as the reason */
    const map = fs.readFileSync(path.join(ROOT, 'ops', 'STATE-MAP.md'), 'utf8');
    assert.match(map, /pos\.veh/, 'the map still lists the vehicle row');
    assert.match(map, /speedFor\(body\.veh\)/, 'and still names the call site this test drives');
  } finally {
    try { srv.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 200));
    try { fs.rmSync(DATA, { force: true }); } catch {}
  }
});
