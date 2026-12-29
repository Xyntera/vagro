// #248 a browser-test player never takes a Founder number, and a real join right after it takes the next one.
// Founder numbers are frozen on the row, so excluding a test player cannot renumber anyone who already has one.
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8951;
const DATA = '/tmp/lk-founder-' + process.pid + '.json';
/* #396 the exemption needs the server's own key, so the test server is started with one and the declared test joins send it */
const RIGKEY = 'founder-test-key';
const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false', VAGRO_RIG_KEY: RIGKEY });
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
/* #1505 A JOIN THAT MEANS TO BE A PERSON HAS TO LOOK LIKE ONE. Node's fetch sends `undici`, which is a strong automation signal, so a
   join with no user agent is now a test account and takes no Founder number - the same rule that stops a probe taking one in
   production. The helper therefore sends a browser agent by default; the headless case below passes its own on purpose. */
const BROWSER_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
const join = async (name, ua) => {
  const headers = Object.assign({ 'content-type': 'application/json', 'accept-language': 'en-IN' }, { 'user-agent': ua || BROWSER_UA });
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

/* #1505 A HEADLESS USER AGENT TAKES NO FOUNDER NUMBER, AND STILL GETS NO RATE EXEMPTION.
   #396 settled the second half: the tooling an abuser reaches for first must not exempt itself, so the exemption needs the server's
   key. The first half changed when the suspect signal was made to mark (29 Dec): a strong automation signal now makes the join a test
   account, which is what stops it taking a number. It is still not exempt - the rate limit reads the key alone - so the two bars sit
   where their own cost is: a wrong mark costs a script a number, a wrong exemption costs throughput to an abuser. */
const headless = await join('HeadlessOne', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/120 Safari/537.36');
ok(!!headless, 'headless player joined');
const fh = await founderOf(headless.id);
ok(fh === null, 'a headless user agent with no key takes no Founder number: ' + JSON.stringify(fh));
const c2 = await claimed();
ok(c2 === 1, 'and the counter did not move for it: ' + c2);

const real2 = await join('RealTwo');
const f2 = await founderOf(real2.id);
ok(f2 === 2, 'the next ordinary player takes number 2: ' + f2);
const c3 = await claimed();
ok(c3 === 2, 'counter is 2 after the second ordinary join: ' + c3);
ok(await founderOf(real.id) === 1, 'the first real number never moved');

/* the header alone is not proof: a client can set it, so with no key this is an ordinary player */
const hdr = await j('/api/join', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Macintosh) Chrome/120', 'x-vagro-test': '1' }, body: JSON.stringify({ name: 'HdrOne', district: 'none', adult: true }) });
ok(!!hdr.b.player, 'the join went through');
const fh2 = await founderOf(hdr.b.player.id);
ok(fh2 === 3, 'a join that only claims to be a test still takes Founder 3: ' + JSON.stringify(fh2));
const c4 = await claimed();
ok(c4 === 3, 'and the counter moved for it: ' + c4);

/* with the server's key, the exemption holds */
const keyed = await j('/api/join', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Macintosh) Chrome/120', 'x-vagro-test': 'qa-founder', 'x-vagro-rig-key': RIGKEY }, body: JSON.stringify({ name: 'KeyedOne', district: 'none', adult: true }) });
ok(keyed.b.player && keyed.b.player.founder === null, 'a keyed test join carries no Founder number: ' + JSON.stringify(keyed.b.player && keyed.b.player.founder));
ok(await founderOf(keyed.b.player.id) === null, 'keyed test player has no Founder number');
const c5 = await claimed();
ok(c5 === 3, 'counter did not move for the keyed test player: ' + c5);

console.log('founder-test-players: pass=' + pass + ' fail=' + fail);
cleanup();
process.exit(fail ? 1 : 0);
