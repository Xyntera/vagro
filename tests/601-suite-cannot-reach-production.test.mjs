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

/* 3. the dyno is the one place a remote database is expected: no refusal there */
{
  const server = readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.ok(server.includes("if (process.env.DYNO || process.env.NODE_ENV === 'production') return null;"), 'production is the dyno, not a flag');
  assert.ok(!/suiteDbRefusal\(url\) \{\s*if \(process\.env\.VAGRO_SUITE/.test(server), 'the refusal no longer depends on VAGRO_SUITE');
  assert.ok(server.includes("replace(/^\\[|\\]$/g, '')"), 'a bracketed IPv6 host is read as the address it is, not as a mismatch');
}

/* 4. the committed entry point is safe by construction, not by the caller remembering */
{
  const check = readFileSync(path.join(ROOT, 'dev/check.mjs'), 'utf8');
  assert.ok(check.includes('delete suiteEnv.DATABASE_URL;'), 'npm run check strips the variable for its child');
  assert.ok(/const suiteEnv = \{ \.\.\.process\.env, VAGRO_SUITE: '1' \}/.test(check), 'and marks the child as a suite run');
  assert.ok(check.includes("spawnSync(process.execPath, ['--test'], { cwd: root, stdio: 'inherit', env: suiteEnv })"), 'the child gets that environment, not the shell');
}

/* 5. the gate stops passing the variable down in both passes */
{
  const gate = readFileSync(path.join(ROOT, 'ops/deploy/deploy-pr.sh'), 'utf8');
  const runs = gate.split('\n').filter(l => !l.trim().startsWith('#') && l.includes('node --test'));
  assert.equal(runs.length, 2, 'the gate still runs two passes: ' + runs.length);
  assert.deepEqual(runs.filter(l => !l.includes('env -u DATABASE_URL VAGRO_SUITE=1')), [], 'both passes run with the variable unset');
}

/* 6. no test file may spawn a server before it strips the variable - the ordering hole the second read found in ping-rate,
      where boot() ran at line 14 and the strip at line 17 */
{
  const dir = path.join(ROOT, 'tests');
  const offenders = [];
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.test.mjs') || f === path.basename(fileURLToPath(import.meta.url))) continue;
    const src = readFileSync(path.join(dir, f), 'utf8');
    if (!src.includes('spawn(') || !src.includes('process.env')) continue;
    const strip = src.indexOf('delete process.env.DATABASE_URL');
    const stripSafe = strip >= 0 || src.includes('delete env.DATABASE_URL') || src.includes("DATABASE_URL: ''");
    if (!stripSafe) { offenders.push(f + ' (never strips it)'); continue; }
    const firstSpawn = src.indexOf('spawn(');
    if (strip >= 0 && firstSpawn >= 0 && strip > firstSpawn) offenders.push(f + ' (strips after it spawns)');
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
