/* #601 the suite must never be able to write to the live database.

   On 16 Dec a test that inherited DATABASE_URL from the shell booted the real server against production Postgres and joined
   four players into it while the gate was running - the four node-UA rows at 11:31:45-11:32:10 IST. Every test file is
   supposed to strip the variable and seven of them did not, so the refusal lives in the server and the gate stops passing the
   variable down at all.

   Three checks: the server refuses a non-local database when the suite flag is set, the gate runs the suite with the variable
   unset in both passes, and no test file that spawns a server is allowed to keep the variable. That last one is the guard for
   the next file somebody writes, not for the seven that exist today. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/* 1. with the suite flag, a database that is not on this machine stops the boot */
{
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, VAGRO_SUITE: '1', PORT: '8988', DATABASE_URL: 'postgres://u:p@db.example.com:5432/x', PGSSL: 'false' },
  });
  let err = '';
  srv.stderr.on('data', d => { err += String(d); });
  const code = await new Promise((res, rej) => {
    const t = setTimeout(() => { try { srv.kill('SIGKILL'); } catch {} rej(new Error('server neither refused nor started: ' + err.slice(0, 200))); }, 10000);
    srv.on('exit', c => { clearTimeout(t); res(c); });
  });
  assert.equal(code, 2, 'the suite server exits with the refusal code, got ' + code + ': ' + err.slice(0, 200));
  assert.match(err, /REFUSING/, 'and says so on stderr: ' + err.slice(0, 200));
  assert.match(err, /db\.example\.com/, 'naming the host it would have written to');
}

/* 2. the gate stops passing the variable down in both passes, so the refusal is the second line of defence, not the first */
{
  const gate = readFileSync(path.join(ROOT, 'ops/deploy/deploy-pr.sh'), 'utf8');
  const runs = gate.split('\n').filter(l => !l.trim().startsWith('#') && l.includes('node --test'));
  assert.equal(runs.length, 2, 'the gate still runs two passes: ' + runs.length);
  const unguarded = runs.filter(l => !l.includes('env -u DATABASE_URL VAGRO_SUITE=1'));
  assert.deepEqual(unguarded, [], 'both passes run with the variable unset and the suite flag set');
}

/* 3. no test that spawns a server may keep the variable, including one written tomorrow */
{
  const dir = path.join(ROOT, 'tests');
  const offenders = [];
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.test.mjs')) continue;
    const src = readFileSync(path.join(dir, f), 'utf8');
    if (!src.includes('spawn(') || !src.includes('process.env')) continue;
    if (src.includes('delete process.env.DATABASE_URL') || src.includes('delete env.DATABASE_URL') || src.includes("DATABASE_URL: ''")) continue;
    offenders.push(f);
  }
  assert.deepEqual(offenders, [], 'these spawn a server and would inherit the live database: ' + offenders.join(', '));
}

/* 4. the guard is in the boot path, not somewhere a refactor can quietly leave it behind */
{
  const server = readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const mainAt = server.indexOf('async function main() {');
  const callAt = server.indexOf('suiteDbRefusal(process.env.DATABASE_URL)');
  assert.ok(mainAt > 0 && callAt > mainAt, 'the refusal runs inside main(), before the store is opened');
  assert.ok(server.indexOf('initPostgres(process.env.DATABASE_URL)') > callAt, 'and before the database is opened');
}

console.log('the suite cannot reach the live database: ok');
