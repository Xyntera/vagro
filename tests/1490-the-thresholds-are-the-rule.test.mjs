/* #1490 THE THRESHOLDS ARE THE RULE, AND NOTHING DROVE THEM.

   `streak.js` keeps the four numbers the day is judged by (collect 5, stamp 1, chat 1, route 400 m), and `tests/1480` compares them
   to the client's list - which can only ever say the two copies agree. Editing both copies to the wrong number left it green. The
   only test that touched the rule end to end was the chat, because chat = 1 is the cheapest goal to drive.

   This drives the two thresholds that are not 1, through the routes that pay, from below and at the boundary:
   - four awarded collects do NOT keep the day, the fifth does;
   - 399 m of accepted movement does NOT keep the day, the four hundredth metre does.

   A route that counts one collect as five, or 100 m as 400, is wrong in a way nothing else in the suite can see. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8995 + (process.pid % 40);
const DATA = '/tmp/lk-1490-' + process.pid + '.json';

async function boot() {
  /* #1510 WALKING TO A GEM TAKES DOZENS OF PINGS, which is more than the rate limit allows in a second - the limit is right for a
   player and wrong for a test that has to cross a city at walking speed. */
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false', PING_RL_PLAYER: '5000', PING_RL_IP: '5000' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  process.on('exit', cleanup);
  const B = 'http://127.0.0.1:' + PORT;
  let up = false;
  for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
  if (!up) { cleanup(); throw new Error('server did not start'); }
  return { B, cleanup };
}

const J = { 'content-type': 'application/json' };
async function join(B) {
  const r = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'T' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true, tz: 330 }) });
  const b = await r.json();
  return { id: b.player.id, city: b.player.city, auth: Object.assign({ authorization: 'Bearer ' + b.token }, J) };
}
const ping = (B, p, body) => fetch(B + '/api/players/' + p.id + '/ping', { method: 'POST', headers: p.auth, body: JSON.stringify(Object.assign({ tz: 330, city: p.city }, body || {})) }).then((r) => r.json());
const kept = (reply) => reply.keptDay === reply.today;
/* #1510 THE DEV STORE RUNS THE MOVEMENT GATE, so a route test that wants to be somewhere has to WALK there: the allowance is the
   vehicle's speed x the gap since the last accepted point + 12 m, and with pings a few milliseconds apart that is 12 m a step. This
   walks in 10 m steps from the last accepted point to the target, which is what a client does and what the gate is for. */
async function walkTo(B, p, at, x, z) {
  let cx = at.x, cz = at.z;
  for (let i = 0; i < 500; i++) {
    const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
    if (d < 0.5) break;
    const step = Math.min(10, d);
    cx += (dx / d) * step; cz += (dz / d) * step;
    const r = await ping(B, p, { x: cx, z: cz });
    assert.notEqual(r.positionAccepted, false, 'the walk step to ' + x + ',' + z + ' was accepted: ' + JSON.stringify(r.positionAccepted));
  }
  at.x = x; at.z = z;
}

test('four awarded collects do not keep the day, the fifth does', async () => {
  const { B, cleanup } = await boot();
  try {
    const p = await join(B);
    const at = { x: 0, z: 0 };
    for (let n = 1; n <= 4; n++) {
      const view = await fetch(B + '/api/players/' + p.id + '/pickups?city=' + p.city, { headers: p.auth }).then((r) => r.json());
      const slot = (view.slots || []).find((s) => !s.readyIn) || (view.slots || [])[0];
      assert.ok(slot && slot.nonce, 'the server issued a slot with a nonce: ' + JSON.stringify(view).slice(0, 200));
      await walkTo(B, p, at, slot.x, slot.z);
      await ping(B, p, { x: slot.x, z: slot.z }); /* the anchor is at the gem before the collect asks about it */
      const r = await fetch(B + '/api/players/' + p.id + '/collect', { method: 'POST', headers: p.auth, body: JSON.stringify({ slot: slot.id, city: p.city, x: slot.x, z: slot.z, nonce: slot.nonce }) });
      assert.equal(r.status, 200, 'collect ' + n + ' was paid');
    }
    const after4 = await ping(B, p, { x: at.x, z: at.z });
    assert.equal(kept(after4), false, 'four collects do not keep the day: keptDay=' + after4.keptDay + ' today=' + after4.today);

    const view = await fetch(B + '/api/players/' + p.id + '/pickups?city=' + p.city, { headers: p.auth }).then((r) => r.json());
    const slot = (view.slots || []).find((s) => !s.readyIn) || (view.slots || [])[0];
    await walkTo(B, p, at, slot.x, slot.z);
    const pre5 = await ping(B, p, { x: slot.x, z: slot.z });
    assert.notEqual(pre5.positionAccepted, false, 'the anchor is at the fifth gem before the collect: ' + JSON.stringify(pre5.positionAccepted));
    const fifth = await fetch(B + '/api/players/' + p.id + '/collect', { method: 'POST', headers: p.auth, body: JSON.stringify({ slot: slot.id, city: p.city, x: slot.x, z: slot.z, nonce: slot.nonce }) });
    assert.equal(fifth.status, 200, 'the fifth collect was paid: ' + fifth.status + ' ' + JSON.stringify(await fifth.clone().text()).slice(0, 200));
    const after5 = await ping(B, p, { x: at.x, z: at.z });
    assert.equal(kept(after5), true, 'the fifth keeps it: keptDay=' + after5.keptDay + ' today=' + after5.today);
    assert.equal(Number(after5.streak), 1, 'and the streak moves once');
  } finally { cleanup(); }
});

test('399 m of accepted movement does not keep the day, the four hundredth metre does', async () => {
  const { B, cleanup } = await boot();
  try {
    const p = await join(B);
    /* steps of at most 250 m each, because the route goal counts only distance between two accepted points that are close enough to
       be one ping apart - a single 399 m jump would be discarded, which is the cap doing its job. */
    const at = { x: 0, z: 0 };
    await ping(B, p, { x: 0, z: 0 });
    /* 399 m in 10 m steps, then the four hundredth metre, because the gate allows 12 m a step at walking and a single 399 m jump would
       be refused - which is the gate doing its job, not the threshold under test */
    await walkTo(B, p, at, 399, 0);
    const at399 = await ping(B, p, { x: 399, z: 0 });
    assert.equal(kept(at399), false, '399 m does not keep the day: keptDay=' + at399.keptDay + ' today=' + at399.today);

    await walkTo(B, p, at, 400, 0);
    const at400 = await ping(B, p, { x: 400, z: 0 });
    assert.equal(kept(at400), true, 'the four hundredth metre keeps it: keptDay=' + at400.keptDay + ' today=' + at400.today);
  } finally { cleanup(); }
});
