/* #601 the suite must never be able to write to the live database.

   On 16 Dec a test that inherited DATABASE_URL from the shell booted the real server against production Postgres and joined
   four players into it while the gate was running - the four node-UA rows at 11:31:45-11:32:10 IST.

   The first attempt at this guard keyed on a VAGRO_SUITE flag. That was the wrong shape and the second read caught it: the only
   thing that set the flag was the gate, which already strips the variable, so the guard protected the path that never needed it
   while npm run check, a bare `node --test tests/<file>` and any wrapper walked straight past. The refusal now keys on the
   production dyno instead, so a test context is the default rather than something a caller declares.

   Three routes are covered here, all of them the ones the second read named: the server refuses without any flag, the committed
   entry point strips the variable itself, and no test file may strip it after it has already spawned a server. */
import { freePort } from './support/port.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/* boot the server with a given environment and return {code, err} as soon as it exits, or throw if it stays up */
async function boot(env) {
  /* #1664 a port from the kernel: this file only needs the server to REFUSE or exit, so the number never mattered and 8988 was one
     more typed port for two concurrent runs to collide on */
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, PGSSL: 'false', PORT: String(await freePort()), ...env } });
  let err = '';
  srv.stderr.on('data', d => { err += String(d); });
  const code = await new Promise((res, rej) => {
    const t = setTimeout(() => { try { srv.kill('SIGKILL'); } catch {} rej(new Error('the server neither refused nor exited: ' + err.slice(0, 200))); }, 12000);
    srv.on('exit', c => { clearTimeout(t); res(c); });
  });
  return { code, err };
}

/* 1. the route that bit: no flag of any kind, a database that is not this machine. The old guard let this through. */
{
  const { code, err } = await boot({ DATABASE_URL: 'postgres://u:p@db.example.com:5432/x' });
  assert.equal(code, 2, 'a remote database without the dyno exits 2, got ' + code + ': ' + err.slice(0, 200));
  assert.match(err, /REFUSING/, 'and says so on stderr: ' + err.slice(0, 200));
  assert.match(err, /db\.example\.com/, 'naming the host it refused');
  assert.doesNotMatch(err, /getaddrinfo|ENOTFOUND/, 'it refuses before it tries to connect');
}

/* 2. the driver reads ?host= over the authority, so the guard must read the same host the driver would */
{
  const { code, err } = await boot({ DATABASE_URL: 'postgres:///vagro?host=db.example.com' });
  assert.equal(code, 2, 'a host in the query string is refused too, got ' + code + ': ' + err.slice(0, 200));
  assert.match(err, /db\.example\.com/, 'naming that host');
}

/* 2b. the host given twice: pg-connection-string keeps the LAST value, URLSearchParams.get returns the FIRST, so the guard
      read one and the driver used another. Both shapes are refused, naming the remote host. The mirror case, a remote authority
      with ?host=localhost, resolves to this machine in the driver and is correctly allowed - it is the query that wins. */
for (const url of ['postgres://u:p@/x?host=localhost&host=db.example.com', 'postgres://u:p@localhost/x?host=db.example.com']) {
  const { code, err } = await boot({ DATABASE_URL: url });
  assert.equal(code, 2, 'a duplicate host is refused: ' + url + ' -> ' + code + ' ' + err.slice(0, 160));
  assert.match(err, /db\.example\.com/, 'naming the host that would have been used: ' + err.slice(0, 200));
}

/* 2c. hostaddr does not override the authority: pg-connection-string sets both host and hostaddr and pg connects to host, so
      `postgres://u:p@db.example.com/x?hostaddr=localhost` reads as local to a guard that skips the authority whenever any query
      key exists, and connects to the remote host. It is refused here, naming the authority. */
{
  const { code, err } = await boot({ DATABASE_URL: 'postgres://u:p@db.example.com/x?hostaddr=localhost' });
  assert.equal(code, 2, 'a hostaddr that does not override the authority is refused, got ' + code + ': ' + err.slice(0, 160));
  assert.match(err, /db\.example\.com/, 'naming the host pg would actually connect to: ' + err.slice(0, 200));
}

/* 2d. the resolve family on every form it comes in, and a custom lookup that turns an allowed name into a remote address */
{
  const preload = path.join(ROOT, 'tests/support/no-remote-db.mjs');
  const probe = path.join(ROOT, 'tests/support/.probe-' + process.pid + '.mjs');
  writeFileSync(probe, `import dns from 'node:dns'; import net from 'node:net';
const out = [];
try { dns.resolve4('db.example.com', () => {}); out.push('resolve4 allowed'); } catch (e) { out.push('resolve4 ' + (/REFUSING/.test(e.message) ? 'refused' : 'other')); }
try { new dns.Resolver().resolve4('db.example.com', () => {}); out.push('Resolver allowed'); } catch (e) { out.push('Resolver ' + (/REFUSING/.test(e.message) ? 'refused' : 'other')); }
try { net.connect({ port: 5432, host: 'localhost', lookup: (h, o, cb) => cb(null, '1.2.3.4', 4) }).on('error', e => console.log(out.concat('custom lookup ' + (/REFUSING/.test(e.message) ? 'refused' : 'other')).join(' | '))); } catch (e) { console.log(out.concat('custom lookup ' + (/REFUSING/.test(e.message) ? 'refused' : 'other')).join(' | ')); }
setTimeout(() => console.log(out.join(' | ')), 300);`);
  const out = await new Promise((res) => {
    const p = spawn(process.execPath, ['--import', preload, probe], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH } });
    let s2 = ''; p.stdout.on('data', d => { s2 += String(d); }); p.stderr.on('data', d => { s2 += String(d); });
    p.on('exit', () => res(s2));
  });
  rmSync(probe, { force: true });
  assert.match(out, /resolve4 refused/, 'the callback resolve4 is refused: ' + out.slice(0, 200));
  assert.match(out, /Resolver refused/, 'a Resolver instance is refused: ' + out.slice(0, 200));
  assert.match(out, /custom lookup refused/, 'a custom lookup returning a remote address is refused: ' + out.slice(0, 200));
}

/* 2e. a name that merely starts with 127. is not this machine: the old /^127\./ test allowed 127.0.0.1.evil.com, which is an
      ordinary hostname. The property is "the host is the loopback address", not "the text starts with 127." */
{
  const { code, err } = await boot({ DATABASE_URL: 'postgres://u:p@127.0.0.1.evil.com/x' });
  assert.equal(code, 2, 'a prefix-shaped host is refused, got ' + code + ': ' + err.slice(0, 160));
  assert.match(err, /127\.0\.0\.1\.evil\.com/, 'naming it');
  const shared = readFileSync(path.join(ROOT, 'db-host.js'), 'utf8');
  assert.ok(shared.includes("require('node:net').isIP(host) === 4 && host.split('.')[0] === '127'"), 'the rule tests the address, not the text');
  assert.ok(!shared.includes('/^127\\./'), 'and the prefix test is gone');
}

/* 2f. dns.promises.Resolver is its own class, and the dgram patch must stay transparent to the shapes it does not police */
{
  const preload = path.join(ROOT, 'tests/support/no-remote-db.mjs');
  const probe = path.join(ROOT, 'tests/support/.probe2-' + process.pid + '.mjs');
  writeFileSync(probe, `import dp from 'node:dns/promises'; import dgram from 'node:dgram';
const out = [];
try { await new dp.Resolver().resolve4('db.example.com'); out.push('promises.Resolver allowed'); } catch (e) { out.push('promises.Resolver ' + (/REFUSING/.test(e.message) ? 'refused' : 'other')); }
const s = dgram.createSocket('udp4');
await new Promise(res => s.bind(0, '127.0.0.1', res));
await new Promise(res => s.connect(9, '127.0.0.1', res));
s.send('x', (err) => { out.push('connected send(msg, cb) ' + (err ? 'error ' + err.code : 'passed')); res2(); });
const res2 = () => { console.log(out.join(' | ')); process.exit(0); };
setTimeout(res2, 500);`);
  const out = await new Promise((res) => {
    const p = spawn(process.execPath, ['--import', preload, probe], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH } });
    let s2 = ''; p.stdout.on('data', d => { s2 += String(d); }); p.stderr.on('data', d => { s2 += String(d); });
    p.on('exit', () => res(s2));
  });
  rmSync(probe, { force: true });
  assert.match(out, /promises\.Resolver refused/, 'the promise Resolver class is refused too: ' + out.slice(0, 200));
  assert.match(out, /connected send\(msg, cb\) passed/, 'and a connected socket send still works: ' + out.slice(0, 200));
}

/* 2g. the gaps are pinned AS GAPS, so the day one of them closes or widens, a test fails and somebody reads the header
      instead of the header going stale. These assert the current, known-open behaviour on purpose. */
{
  const preload = path.join(ROOT, 'tests/support/no-remote-db.mjs');
  const child = await new Promise((res) => {
    /* a child started without NODE_OPTIONS carrying the preload: the gap the header names */
    const p = spawn(process.execPath, ['-e', "require('net').connect(5432,'db.example.com').on('error', e => console.log('child ' + e.code)); setTimeout(()=>{},200);"], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH } });
    let out = ''; p.stdout.on('data', d => { out += String(d); }); p.stderr.on('data', d => { out += String(d); });
    p.on('exit', () => res(out));
  });
  assert.match(child, /child ENOTFOUND/, 'a child without the preload still reaches the resolver - that gap is documented, not closed: ' + child.slice(0, 160));
  const worker = await new Promise((res) => {
    const p = spawn(process.execPath, ['--import', preload, '-e',
      "const { Worker } = require('node:worker_threads'); const w = new Worker(\"require('net').connect(5432,'db.example.com').on('error', e => require('node:worker_threads').parentPort.postMessage(e.code))\", { eval: true }); w.on('message', m => console.log('worker ' + m)); setTimeout(()=>process.exit(0), 800);"],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH } });
    let out = ''; p.stdout.on('data', d => { out += String(d); }); p.stderr.on('data', d => { out += String(d); });
    p.on('exit', () => res(out));
  });
  assert.match(worker, /worker ENOTFOUND/, 'a Worker thread has its own realm and reaches the resolver - also documented: ' + worker.slice(0, 160));
}

/* 3. the escape is DYNO alone. NODE_ENV=production is a variable a person sets by hand when they want to exercise a
      production branch, so it must not open the door - the reviewer's route 1 */
{
  const { code, err } = await boot({ DATABASE_URL: 'postgres://u:p@db.example.com:5432/x', NODE_ENV: 'production' });
  assert.equal(code, 2, 'NODE_ENV=production alone does not let a remote database through, got ' + code + ': ' + err.slice(0, 160));
  assert.match(err, /REFUSING/, 'and still refuses by name');
  const server = readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.ok(server.includes('if (process.env.DYNO) return null;'), 'the dyno is the only escape');
  assert.ok(!server.includes("process.env.NODE_ENV === 'production') return null"), 'NODE_ENV no longer opens it');
  /* one definition of "this machine", shared rather than kept in step by hand */
  const shared = readFileSync(path.join(ROOT, 'db-host.js'), 'utf8');
  assert.ok(shared.includes("replace(/^\\[|\\]$/g, '')"), 'a bracketed IPv6 host is read as the address it is, not as a mismatch');
  assert.ok(server.includes("require('./db-host.js')"), 'the boot guard uses the shared definition');
  const preloadSrc = readFileSync(path.join(ROOT, 'tests/support/no-remote-db.mjs'), 'utf8');
  assert.ok(preloadSrc.includes("import dbHost from '../../db-host.js'"), 'and so does the socket guard');
  assert.ok(preloadSrc.includes('const local = isLocalHost;'), 'with no second list of its own');
}

/* 4. a test that builds its own database client never meets the boot guard, so the suite process itself refuses any socket
      that is not on this machine - the reviewer's route 2 */
{
  const preload = path.join(ROOT, 'tests/support/no-remote-db.mjs');
  const run = (code) => new Promise((res) => {
    const p = spawn(process.execPath, ['--import', preload, '-e', code], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH } });
    let out = '';
    p.stdout.on('data', d => { out += String(d); }); p.stderr.on('data', d => { out += String(d); });
    p.on('exit', c => res({ code: c, out }));
  });
  const remote = await run("require('net').connect(5432, 'db.example.com').on('error', e => { console.log('CONNECTED-ATTEMPT ' + e.code); }); setTimeout(() => {}, 50);");
  assert.match(remote.out, /REFUSING: a suite process tried to reach db\.example\.com/, 'a raw pg-style socket to another machine is refused: ' + remote.out.slice(0, 200));
  const local = await run("require('net').connect(1, '127.0.0.1').on('error', e => { console.log('LOCAL-REFUSED ' + e.code); }); setTimeout(() => {}, 50);");
  assert.match(local.out, /LOCAL-REFUSED ECONNREFUSED/, 'and this machine is still allowed, so the guard is not simply blocking all sockets: ' + local.out.slice(0, 200));
}

/* 4. the committed entry point is safe by construction, not by the caller remembering */
{
  const check = readFileSync(path.join(ROOT, 'dev/check.mjs'), 'utf8');
  assert.ok(check.includes('delete suiteEnv.DATABASE_URL;'), 'npm run check strips the variable for its child');
  assert.ok(check.includes("suiteEnv.NODE_OPTIONS = ((suiteEnv.NODE_OPTIONS || '') + ' --import ./tests/support/no-remote-db.mjs').trim();"), 'and carries the socket guard in NODE_OPTIONS, so a child spawned with {...process.env} inherits it');
  assert.ok(check.includes('env: suiteEnv'), 'the child gets that environment, not the shell');
  assert.ok(!check.includes("['--import', './tests/support/no-remote-db.mjs', '--test']"), 'and the guard is not also passed twice on the command line');
}

/* 5. the gate stops passing the variable down in both passes */
{
  const gate = readFileSync(path.join(ROOT, 'ops/deploy/deploy-pr.sh'), 'utf8');
  /* #1424zg the main pass now goes through ops/deploy/suite.sh, so the gate has one direct `node --test` (the slow pass) and one
     call to the script. What this test protects is unchanged: both passes must run with the variable unset, the socket guard in
     NODE_OPTIONS, and no double --import. */
  const runs = gate.split('\n').filter(l => !l.trim().startsWith('#') && /node\s+(?:[^\s|]+\s+)*--test/.test(l));
  const viaScript = gate.split('\n').filter(l => !l.trim().startsWith('#') && /ops\/deploy\/suite\.sh/.test(l));
  assert.equal(runs.length, 1, 'the gate has one direct node --test left, the slow pass: ' + runs.length);
  assert.equal(viaScript.length, 1, 'and one call to the one script that runs the suite: ' + viaScript.length);
  const passes = runs.concat(viaScript);
  assert.deepEqual(passes.filter(l => !l.includes('env -u DATABASE_URL')), [], 'both passes run with the variable unset');
  assert.deepEqual(passes.filter(l => l.includes('node --import')), [], 'and neither loads the guard twice on the command line');
  assert.deepEqual(passes.filter(l => !l.includes("NODE_OPTIONS='--import ./tests/support/no-remote-db.mjs'")), [], 'and hand it to their children too');
  assert.ok(viaScript[0].includes('--allow-skips'), 'the gate is the caller allowed to have skips, and it says so explicitly');
  const suite = readFileSync(path.join(ROOT, 'ops/deploy/suite.sh'), 'utf8');
  assert.ok(suite.includes('skipped='), 'the one verdict line carries the skip count');
  assert.ok(/VERDICT=INCOMPLETE/.test(suite), 'and a run with skips is never called green');
}

/* 6. no test file may spawn a server before it strips the variable - the ordering hole the second read found in ping-rate,
      where boot() ran at line 14 and the strip at line 17. The scan reads ALL of tests/ including support/, and it matches
      the whole family of spawn calls, because the next shared spawner will live in support/ and may not use spawn() */
{
  const dir = path.join(ROOT, 'tests');
  const offenders = [];
  const SPAWN = /\b(spawn|spawnSync|execFile|execFileSync|exec|execSync|fork)\s*\(/;
  for (const f of readdirSync(dir, { recursive: true })) {
    if (!String(f).endsWith('.mjs')) continue;
    const full = path.join(dir, String(f));
    if (full === fileURLToPath(import.meta.url) || full.endsWith('no-remote-db.mjs')) continue;
    const src = readFileSync(full, 'utf8');
    const firstSpawn = src.search(SPAWN);
    if (firstSpawn < 0) continue;
    /* an env literal that inherits nothing cannot carry the variable - but a literal that copies it by name can */
    const inherits = src.includes('...process.env') || /DATABASE_URL:\s*process\.env\.DATABASE_URL/.test(src);
    if (!inherits) continue;
    const strip = src.indexOf('delete process.env.DATABASE_URL');
    const stripSafe = strip >= 0 || src.includes('delete env.DATABASE_URL') || src.includes("DATABASE_URL: ''");
    if (!stripSafe) { offenders.push(String(f) + ' (inherits the environment and never strips it)'); continue; }
    if (strip >= 0 && strip > firstSpawn) offenders.push(String(f) + ' (strips after it spawns)');
  }
  assert.deepEqual(offenders, [], 'these spawn a server and would inherit the live database: ' + offenders.join(', '));
}

/* 7. the guard sits inside main(), before the store is opened, so a refactor cannot quietly leave it behind */
{
  const server = readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const mainAt = server.indexOf('async function main() {');
  const callAt = server.indexOf('suiteDbRefusal(process.env.DATABASE_URL)');
  assert.ok(mainAt > 0 && callAt > mainAt, 'the refusal runs inside main()');
  assert.ok(server.indexOf('initPostgres(process.env.DATABASE_URL)') > callAt, 'and before the database is opened');
}

console.log('the suite cannot reach the live database: ok');
