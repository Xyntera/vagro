/* #601 the suite must never be able to write to the live database.

   On 16 Dec a test that inherited DATABASE_URL from the shell booted the real server against production Postgres and joined
   four players into it while the gate was running - the four node-UA rows at 11:31:45-11:32:10 IST.

   The first attempt at this guard keyed on a VAGRO_SUITE flag. That was the wrong shape and the second read caught it: the only
   thing that set the flag was the gate, which already strips the variable, so the guard protected the path that never needed it
   while npm run check, a bare `node --test tests/<file>` and any wrapper walked straight past. The refusal now keys on the
   production dyno instead, so a test context is the default rather than something a caller declares.

   Three routes are covered here, all of them the ones the second read named: the server refuses without any flag, the committed
   entry point strips the variable itself, and no test file may strip it after it has already spawned a server. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/* boot the server with a given environment and return {code, err} as soon as it exits, or throw if it stays up */
async function boot(env) {
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, PGSSL: 'false', PORT: '8988', ...env } });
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

/* 3. the escape is DYNO alone. NODE_ENV=production is a variable a person sets by hand when they want to exercise a
      production branch, so it must not open the door - the reviewer's route 1 */
{
  const { code, err } = await boot({ DATABASE_URL: 'postgres://u:p@db.example.com:5432/x', NODE_ENV: 'production' });
  assert.equal(code, 2, 'NODE_ENV=production alone does not let a remote database through, got ' + code + ': ' + err.slice(0, 160));
  assert.match(err, /REFUSING/, 'and still refuses by name');
  const server = readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.ok(server.includes('if (process.env.DYNO) return null;'), 'the dyno is the only escape');
  assert.ok(!server.includes("process.env.NODE_ENV === 'production') return null"), 'NODE_ENV no longer opens it');
  assert.ok(server.includes("replace(/^\\[|\\]$/g, '')"), 'a bracketed IPv6 host is read as the address it is, not as a mismatch');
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
  assert.ok(check.includes("'--import', './tests/support/no-remote-db.mjs'"), 'and the socket guard is loaded into it');
}

/* 5. the gate stops passing the variable down in both passes */
{
  const gate = readFileSync(path.join(ROOT, 'ops/deploy/deploy-pr.sh'), 'utf8');
  const runs = gate.split('\n').filter(l => !l.trim().startsWith('#') && /node\s+(?:[^\s|]+\s+)*--test/.test(l));
  assert.equal(runs.length, 2, 'the gate still runs two passes: ' + runs.length);
  assert.deepEqual(runs.filter(l => !l.includes('env -u DATABASE_URL')), [], 'both passes run with the variable unset');
  assert.deepEqual(runs.filter(l => !l.includes('--import ./tests/support/no-remote-db.mjs')), [], 'and both load the socket guard');
  assert.deepEqual(runs.filter(l => !l.includes("NODE_OPTIONS='--import ./tests/support/no-remote-db.mjs'")), [], 'and hand it to their children too');
  assert.deepEqual(runs.filter(l => l.includes('VAGRO_SUITE')), [], 'no pass sets a flag that does nothing');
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
