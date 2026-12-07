// #5 shared taxi: default OFF (404) and SHARED_TAXI=1 request, accept, done flow. JSON store, in memory requests.
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path'; import fs from 'fs';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const mk = (port, on) => {
  const data = '/tmp/lk-st-' + port + '-' + process.pid + '.json';
  const env = Object.assign({}, process.env, { PORT: String(port), DATA_FILE: data, PGSSL: 'false' }); delete env.DATABASE_URL; delete env.SHARED_TAXI; if (on) env.SHARED_TAXI = '1';
  return { p: spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' }), data, B: 'http://localhost:' + port };
};
const off = mk(8971, false), on = mk(8972, true);
const cleanup = () => { for (const s of [off, on]) { try { s.p.kill(); } catch {} try { fs.rmSync(s.data, { force: true }); } catch {} } };
process.on('exit', cleanup);
for (const s of [off, on]) { let up = false; for (let i = 0; i < 100 && !up; i++) { await new Promise(r => setTimeout(r, 100)); up = await fetch(s.B + '/api/health').then(r => r.ok).catch(() => false); } }
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const H = { 'content-type': 'application/json' };
const mkj = B => async (p, o) => { const r = await fetch(B + p, o); return { s: r.status, b: await r.json().catch(() => ({})) }; };
const A = (t, b) => ({ method: 'POST', headers: Object.assign({ authorization: 'Bearer ' + t }, H), body: JSON.stringify(b || {}) });
const G = t => ({ headers: { authorization: 'Bearer ' + t } });
const join = (j, n) => j('/api/join', { method: 'POST', headers: H, body: JSON.stringify({ name: n, district: 'none', adult: true }) }).then(r => r.b);
const ping = (j, p, veh, x) => j('/api/players/' + p.player.id + '/ping', A(p.token, { x, z: 0, dir: 0, moving: false, veh, city: 'paris' }));
{
  const j = mkj(off.B), a = await join(j, 'RiderOff');
  let r = await j('/api/players/' + a.player.id + '/taxi', G(a.token)); ok(r.s === 404, 'off: GET 404');
  r = await j('/api/players/' + a.player.id + '/taxi', A(a.token, { op: 'request' })); ok(r.s === 404, 'off: POST 404');
}
{
  const j = mkj(on.B), rider = await join(j, 'RiderOn'), drv = await join(j, 'DriverOn'), far = await join(j, 'FarCar');
  const u = p => '/api/players/' + p.player.id + '/taxi';
  await j('/api/players/' + rider.player.id + '/ping', A(rider.token, { x: 10, z: 0, dir: 0, moving: false, veh: null, city: 'paris' }));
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
console.log(`shared-taxi: ${pass} passed, ${fail} failed`); cleanup(); process.exit(fail ? 1 : 0);
