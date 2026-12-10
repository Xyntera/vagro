// #248 a browser-test player never takes a Founder number, and a real join right after it takes the next one.
// Founder numbers are frozen on the row, so excluding a test player cannot renumber anyone who already has one.
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8951;
const DATA = '/tmp/lk-founder-' + process.pid + '.json';
const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
delete env.DATABASE_URL; delete env.TRUST_PROXY;
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
process.on('exit', cleanup);
const B = 'http://127.0.0.1:' + PORT;
let up = false;
for (let i = 0; i < 200 && !up; i++) { await new Promise(r => setTimeout(r, 100)); up = await fetch(B + '/api/health').then(r => r.ok).catch(() => false); }
if (!up) { console.log('FAIL server did not start'); cleanup(); process.exit(1); }
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const j = async (p, o) => { const r = await fetch(B + p, o); return { s: r.status, b: await r.json().catch(() => ({})) }; };
const join = async (name, ua) => {
  const headers = Object.assign({ 'content-type': 'application/json' }, ua ? { 'user-agent': ua } : {});
  const r = await j('/api/join', { method: 'POST', headers, body: JSON.stringify({ name, district: 'none', adult: true }) });
  return r.b.player ? { id: r.b.player.id, founder: r.b.player.founder } : null;
};
const founderOf = async id => (await j('/api/founder?id=' + id)).b.founder;
const claimed = async () => { const s = (await j('/api/season')).b; return s.founders ? s.founders.claimed : null; };

const real = await join('RealOne');
ok(!!real, 'first real player joined');
const f1 = await founderOf(real.id);
ok(f1 === 1, 'first real player is Founder 1: ' + f1);
const c1 = await claimed();
ok(c1 === 1, 'counter is 1 after one real join: ' + c1);

const rig = await join('RigOne', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/120 Safari/537.36');
ok(!!rig, 'headless player joined');
ok(rig.founder === null, 'headless join response carries no Founder number: ' + JSON.stringify(rig.founder));
const fr = await founderOf(rig.id);
ok(fr === null, 'headless player has no Founder number at all: ' + JSON.stringify(fr));
const c2 = await claimed();
ok(c2 === c1, 'counter did not move for the test player: ' + c1 + ' -> ' + c2);

const real2 = await join('RealTwo');
const f2 = await founderOf(real2.id);
ok(f2 === 2, 'the next real player takes number 2, not 3: ' + f2);
const c3 = await claimed();
ok(c3 === 2, 'counter is 2 after the second real join: ' + c3);
ok(await founderOf(real.id) === 1, 'the first real number never moved');

const hdr = await j('/api/join', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Macintosh) Chrome/120', 'x-vagro-test': '1' }, body: JSON.stringify({ name: 'HdrOne', district: 'none', adult: true }) });
ok(hdr.b.player && hdr.b.player.founder === null, 'a join that declares itself a test carries no Founder number');
ok(await founderOf(hdr.b.player.id) === null, 'declared test player has no Founder number');

console.log('founder-test-players: pass=' + pass + ' fail=' + fail);
cleanup();
process.exit(fail ? 1 : 0);
