/* #251 the bundle entry names its chunks by content hash and every deploy deletes the previous build's chunks, so a
   cached entry must never outlive its chunks. The dist files have to revalidate on every load; the rest of the static
   files keep their cache. This spawns the real server, because a header that ships and is never run is the #311 hole. */
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import net from 'net';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const freePort = () => new Promise(res => { const s = net.createServer(); s.once('error', () => res(0)); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const PORT = await freePort();
const DATA = '/tmp/lk-distcache-' + process.pid + '.json';
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: 'ignore', env: Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' }) });
const cleanup = () => { try { srv.kill('SIGKILL'); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
/* #601 this file spawns a server and inherited DATABASE_URL from whatever shell started the suite: on 16 Dec that put four players in production. Strip it here as well as in the gate. */
delete process.env.DATABASE_URL;

process.on('exit', cleanup);

const base = 'http://127.0.0.1:' + PORT;
let up = false;
for (let i = 0; i < 100 && !up; i++) { await new Promise(r => setTimeout(r, 100)); up = await fetch(base + '/api/health').then(r => r.ok).catch(() => false); }
if (!up) { console.log('FAIL server did not start'); cleanup(); process.exit(1); }

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const cc = async p => (await fetch(base + p)).headers.get('cache-control') || '';

const distDir = path.join(ROOT, 'public', 'dist');
const chunk = fs.readdirSync(distDir).find(f => f.startsWith('chunk-') && f.endsWith('.js'));

ok((await cc('/dist/app.js')) === 'no-cache', 'the bundle entry revalidates: ' + await cc('/dist/app.js'));
if (chunk) ok((await cc('/dist/' + chunk)) === 'no-cache', 'a hashed chunk revalidates too: ' + await cc('/dist/' + chunk));
/* #253 the stylesheet revalidates like the bundle: a 5-minute CSS cache could pair with a fresh bundle after a deploy */
ok((await cc('/style.min.css')) === 'no-cache', 'the stylesheet revalidates: ' + await cc('/style.min.css'));
/* Codex on #272: this asserted a file that does not exist, so the fallback made it pass without checking anything.
   /favicon.png is real (public/favicon.png) and is served with the hour-long cache. */
const fav = await fetch(base + '/favicon.png');
ok(fav.status === 200, 'the asset used for this check really exists: ' + fav.status);
ok(/max-age=3600/.test(fav.headers.get('cache-control') || ''), 'static media keeps its cache: ' + fav.headers.get('cache-control'));
ok((await cc('/play')) === 'no-cache', 'the page itself is never cached');

/* the revalidation has to be cheap, or no-cache means a full re-download on every load */
const first = await fetch(base + '/dist/app.js');
const etag = first.headers.get('etag');
ok(!!etag, 'the entry carries an ETag');
const again = await fetch(base + '/dist/app.js', { headers: { 'if-none-match': etag } });
ok(again.status === 304, 'an unchanged entry answers 304, not the whole file: ' + again.status);

console.log('dist cache: ' + pass + ' passed, ' + fail + ' failed');
cleanup();
process.exit(fail ? 1 : 0);
