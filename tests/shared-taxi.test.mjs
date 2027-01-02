// #5 shared taxi: default OFF (404) and SHARED_TAXI=1 request, accept, done flow. JSON store, in memory requests.
// #157: same server under a controllable fake clock (tests/support/fake-clock.mjs): open requests expire at
// TAXI_OPEN_MS (180000), accepted rides at TAXI_LIVE_MS (600000), cancel/done clear both sides.
import { freePort } from './support/port.mjs';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path'; import fs from 'fs';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const mk = (port, on) => {
  const data = '/tmp/lk-st-' + port + '-' + process.pid + '.json';
  const env = Object.assign({}, process.env, { PORT: String(port), DATA_FILE: data, PGSSL: 'false' }); delete env.DATABASE_URL; delete env.SHARED_TAXI; if (on) env.SHARED_TAXI = '1';
  return { p: spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' }), data, B: 'http://localhost:' + port };
};
/* #1664 ports from the kernel, not from a list two files were sharing */
const off = mk(await freePort(), false), on = mk(await freePort(), true);
// Fake-clock server: FAKE_CLOCK_FILE holds the offset (ms) the preloaded hook adds to Date.now()/new Date().
const clockPort = await freePort();
const CLOCK_FILE = '/tmp/lk-st-clock-' + process.pid + '.txt';
fs.writeFileSync(CLOCK_FILE, '0');
const clk = (() => {
  const data = '/tmp/lk-st-clock-' + process.pid + '.json';
  const env = Object.assign({}, process.env, { PORT: String(clockPort), DATA_FILE: data, PGSSL: 'false', SHARED_TAXI: '1', FAKE_CLOCK_FILE: CLOCK_FILE }); delete env.DATABASE_URL;
  return { p: spawn(process.execPath, ['--import', path.join(ROOT, 'tests', 'support', 'fake-clock.mjs'), 'server.js'], { cwd: ROOT, env, stdio: 'ignore' }), data, B: 'http://localhost:' + clockPort };
})();
const cleanup = () => { for (const s of [off, on, clk]) { try { s.p.kill(); } catch {} try { fs.rmSync(s.data, { force: true }); } catch {} } try { fs.rmSync(CLOCK_FILE, { force: true }); } catch {} };
process.on('exit', cleanup);
for (const s of [off, on, clk]) { let up = false; for (let i = 0; i < 100 && !up; i++) { await new Promise(r => setTimeout(r, 100)); up = await fetch(s.B + '/api/health').then(r => r.ok).catch(() => false); } }
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const H = { 'content-type': 'application/json' };
const mkj = B => async (p, o) => { const r = await fetch(B + p, o); return { s: r.status, b: await r.json().catch(() => ({})) }; };
const A = (t, b) => ({ method: 'POST', headers: Object.assign({ authorization: 'Bearer ' + t }, H), body: JSON.stringify(b || {}) });
const G = t => ({ headers: { authorization: 'Bearer ' + t } });
const join = (j, n) => j('/api/join', { method: 'POST', headers: H, body: JSON.stringify({ name: n, district: 'none', adult: true }) }).then(r => r.b);
/* #1507 a ping cannot change the city, so every ping here names the city the account already has */
const ping = (j, p, veh, x) => j('/api/players/' + p.player.id + '/ping', A(p.token, { x, z: 0, dir: 0, moving: false, veh, city: p.player.city }));
{
  const j = mkj(off.B), a = await join(j, 'RiderOff');
  let r = await j('/api/players/' + a.player.id + '/taxi', G(a.token)); ok(r.s === 200 && r.b.on === false && r.b.open.length === 0, 'off: GET answers on:false, no 404 ' + r.s + JSON.stringify(r.b));
  r = await j('/api/players/' + a.player.id + '/taxi', A(a.token, { op: 'request' })); ok(r.s === 404, 'off: POST 404');
}
{
  const j = mkj(on.B), rider = await join(j, 'RiderOn'), drv = await join(j, 'DriverOn'), far = await join(j, 'FarCar');
  const u = p => '/api/players/' + p.player.id + '/taxi';
  await j('/api/players/' + rider.player.id + '/ping', A(rider.token, { x: 10, z: 0, dir: 0, moving: false, veh: null, city: rider.player.city }));
  await ping(j, drv, 'taxi', 30); await ping(j, far, 'car', 20);
  let r = await j(u(rider), A(rider.token, { op: 'request' })); ok(r.s === 200, 'request ok ' + r.s + JSON.stringify(r.b));
  r = await j(u(drv), G(drv.token)); ok(r.s === 200 && r.b.open.length === 1 && r.b.open[0].rider === rider.player.id, 'driver sees request ' + JSON.stringify(r.b));
  r = await j(u(far), G(far.token)); ok(r.b.open.length === 0, 'non-taxi sees none');
  r = await j(u(far), A(far.token, { op: 'accept', rider: rider.player.id })); ok(r.s === 409, 'non-taxi cannot accept');
  r = await j(u(drv), A(drv.token, { op: 'accept', rider: rider.player.id })); ok(r.s === 200, 'accept ok');
  r = await j(u(drv), A(drv.token, { op: 'accept', rider: rider.player.id })); ok(r.s === 409, 'double accept 409');
  r = await j(u(rider), G(rider.token)); ok(r.b.mine && r.b.mine.driver === drv.player.id, 'rider sees driver');
  r = await j(u(drv), G(drv.token)); ok(r.b.assigned && r.b.assigned.rider === rider.player.id, 'driver sees assigned');
  r = await j(u(rider), A(rider.token, { op: 'cancel' })); ok(r.s === 200, 'cancel ok');
  r = await j(u(drv), G(drv.token)); ok(!r.b.assigned, 'assignment cleared');
  await ping(j, rider, 'car', 10); r = await j(u(rider), A(rider.token, { op: 'request' })); ok(r.s === 409, 'rider in a vehicle cannot request');
  r = await j(u(rider), A(rider.token, { op: 'bogus' })); ok(r.s === 400 || r.s === 409, 'unknown op rejected');
  r = await j(u(rider), { headers: {} }); ok(r.s === 401, 'needs token');
}
{
  // #157: fake-clock expiry. The clock only moves when the test rewrites CLOCK_FILE, so a
  // real-time drift of a few ms sits between a request and the next jump; the +/-1s margins
  // around the 180000/600000 boundaries absorb it. After every jump both players re-ping:
  // seen() needs lastSeen within 30s of the (fake) now, and the sweep runs on each taxi call.
  const j = mkj(clk.B), rider = await join(j, 'ClockRider'), drv = await join(j, 'ClockDriver');
  const u = p => '/api/players/' + p.player.id + '/taxi';
  const setClock = ms => fs.writeFileSync(CLOCK_FILE, String(ms));
  const reping = async () => {
    await j('/api/players/' + rider.player.id + '/ping', A(rider.token, { x: 10, z: 0, dir: 0, moving: false, veh: null, city: rider.player.city }));
    await ping(j, drv, 'taxi', 30);
  };
  const openOf = async () => (await j(u(drv), G(drv.token))).b.open;
  const mineOf = async () => (await j(u(rider), G(rider.token))).b.mine;
  const assignedOf = async () => (await j(u(drv), G(drv.token))).b.assigned;
  await reping();
  // (a) open request expires at TAXI_OPEN_MS (180000): alive at 179s, gone at 181s.
  let r = await j(u(rider), A(rider.token, { op: 'request' })); ok(r.s === 200, 'clock: request ok');
  ok((await openOf()).length === 1, 'clock: driver sees open request');
  setClock(179000); await reping();
  ok((await openOf()).length === 1, 'clock: open request still alive at 179000ms');
  setClock(181000); await reping();
  ok((await openOf()).length === 0, 'clock: open request expired after 180000ms');
  ok(!(await mineOf()), 'clock: expired request clears rider side');
  // (b) accepted ride expires at TAXI_LIVE_MS (600000): alive at +599s, gone at +601s.
  // Accept stamps r.t at the current fake now (offset 181000), so the window is measured from there.
  r = await j(u(rider), A(rider.token, { op: 'request' })); ok(r.s === 200, 'clock: re-request ok');
  r = await j(u(drv), A(drv.token, { op: 'accept', rider: rider.player.id })); ok(r.s === 200, 'clock: accept ok');
  setClock(181000 + 599000); await reping();
  ok((await mineOf()) && (await mineOf()).driver === drv.player.id, 'clock: accepted ride still alive at +599000ms');
  ok((await assignedOf()) && (await assignedOf()).rider === rider.player.id, 'clock: driver still assigned at +599000ms');
  setClock(181000 + 601000); await reping();
  ok(!(await mineOf()), 'clock: accepted ride expired after 600000ms (rider side)');
  ok(!(await assignedOf()), 'clock: accepted ride expired after 600000ms (driver side)');
  // (c) cancel clears the driver list: no stale driver chip after a rider cancel.
  r = await j(u(rider), A(rider.token, { op: 'request' })); ok(r.s === 200, 'clock: request for cancel ok');
  r = await j(u(drv), A(drv.token, { op: 'accept', rider: rider.player.id })); ok(r.s === 200, 'clock: accept for cancel ok');
  r = await j(u(rider), A(rider.token, { op: 'cancel' })); ok(r.s === 200, 'clock: cancel ok');
  ok(!(await assignedOf()), 'clock: cancel clears driver assignment');
  ok((await openOf()).length === 0, 'clock: cancel leaves no stale open request');
  ok(!(await mineOf()), 'clock: cancel clears rider side');
  // Driver-side cancel clears the rider side too.
  r = await j(u(rider), A(rider.token, { op: 'request' })); ok(r.s === 200, 'clock: request for driver-cancel ok');
  r = await j(u(drv), A(drv.token, { op: 'accept', rider: rider.player.id })); ok(r.s === 200, 'clock: accept for driver-cancel ok');
  r = await j(u(drv), A(drv.token, { op: 'cancel' })); ok(r.s === 200, 'clock: driver cancel ok');
  ok(!(await mineOf()), 'clock: driver cancel clears rider side');
  ok(!(await assignedOf()), 'clock: driver cancel clears driver side');
  // (d) Done clears the rider side.
  r = await j(u(rider), A(rider.token, { op: 'request' })); ok(r.s === 200, 'clock: request for done ok');
  r = await j(u(drv), A(drv.token, { op: 'accept', rider: rider.player.id })); ok(r.s === 200, 'clock: accept for done ok');
  r = await j(u(rider), A(rider.token, { op: 'done' })); ok(r.s === 200, 'clock: done ok');
  ok(!(await mineOf()), 'clock: done clears rider side');
  ok(!(await assignedOf()), 'clock: done clears driver side');
}
console.log(`shared-taxi: ${pass} passed, ${fail} failed`); cleanup(); process.exit(fail ? 1 : 0);
