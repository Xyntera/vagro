/* #1635 THE MIGRATION THAT TOOK PRODUCTION DOWN, AS A TEST.

   On 1 Jan the hint_at_play drop crashed the boot: `real_funnel_sessions` is a view over funnel_sessions, recreated on every boot,
   and Postgres refuses to drop a column a view reads. The server threw before it listened and every request answered 503.

   The fresh-boot test could not catch it, and neither could any test of a fresh database, because a fresh database has no view over
   the column yet. The failure lives only in the UPGRADE path: a database that was built by the previous release and is now being
   migrated by this one.

   So this test builds that database. It boots the server once (the schema as the previous release left it), puts the old column
   back the way the previous release had it, and boots again. The second boot is the upgrade, and it must listen: a migration that
   stops the server from listening is a failed deploy no matter what the SQL returns.

   SKIPS without TEST_DATABASE_URL, like the rest of tests/db, and the workflow fails the job if these skip. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

delete process.env.DATABASE_URL;
const URL_ = process.env.TEST_DATABASE_URL;
const skip = URL_ ? false : 'TEST_DATABASE_URL is not set: no database in this environment';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function bootAndWait(connectionString, port, label) {
  const env = { ...process.env, DATABASE_URL: connectionString, PORT: String(port), VAGRO_RIG_KEY: 'upgrade-' + port, NODE_ENV: 'test' };
  const srv = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });
  let up = false;
  for (let i = 0; i < 750 && !up; i++) {
    try { const r = await fetch('http://127.0.0.1:' + port + '/api/health'); up = r.ok; } catch (e) { /* not yet */ }
    if (!up) await sleep(200);
  }
  assert.ok(up, label + ' must listen. Its output was:\n' + out.slice(-4000));
  return srv;
}

test('the upgrade path boots: a database from the previous release is migrated and the server listens', { skip, timeout: 240000 }, async () => {
  const { Client } = require('pg');
  const name = 'upgradecheck_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1000);
  const admin = new Client({ connectionString: URL_.replace(/\/[^/?]+(\?|$)/, '/postgres$1') });
  await admin.connect();
  await admin.query('DROP DATABASE IF EXISTS ' + name);
  await admin.query('CREATE DATABASE ' + name);
  await admin.end();
  const db = URL_.replace(/\/[^/?]+(\?|$)/, '/' + name + '$1');
  const port1 = 9900 + Math.floor(Math.random() * 40);
  const port2 = port1 + 40;

  let first = null, second = null;
  try {
    /* 1. the previous release's schema, built by the app itself */
    first = await bootAndWait(db, port1, 'the first boot (the schema the previous release left)');
    first.kill('SIGKILL'); first = null; await sleep(600);

    /* 2. put the old column back, exactly as the previous release had it, so the migration has something to drop */
    const c = new Client({ connectionString: db }); await c.connect();
    await c.query('ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS hint_at_play boolean');
    const view = await c.query("SELECT 1 FROM pg_views WHERE viewname='real_funnel_sessions'");
    assert.equal(view.rowCount, 1, 'the view over the table exists, which is the thing that made the drop fail');
    await c.end();

    /* 3. the upgrade: this release migrates a database that already has the column AND the view over it */
    second = await bootAndWait(db, port2, 'the upgrade boot');
    const play = await fetch('http://127.0.0.1:' + port2 + '/play', { signal: AbortSignal.timeout(15000) });
    assert.equal(play.status, 200, 'and /play answers 200 after the upgrade, not 503');

    const after = new Client({ connectionString: db }); await after.connect();
    const cols = await after.query("SELECT column_name FROM information_schema.columns WHERE table_name='funnel_sessions' AND column_name IN ('hint_at_play','hint_at_3s') ORDER BY 1");
    const stillView = await after.query("SELECT 1 FROM pg_views WHERE viewname='real_funnel_sessions'");
    await after.end();
    assert.deepEqual(cols.rows.map(r => r.column_name), ['hint_at_3s'], 'the dead column is gone and its replacement is there');
    assert.equal(stillView.rowCount, 1, 'and the view the migration had to drop is back, because the same boot rebuilds it');
  } finally {
    if (first) first.kill('SIGKILL');
    if (second) second.kill('SIGKILL');
    await sleep(500);
    const drop = new Client({ connectionString: URL_.replace(/\/[^/?]+(\?|$)/, '/postgres$1') });
    try { await drop.connect(); await drop.query('DROP DATABASE IF EXISTS ' + name); await drop.end(); } catch (e) { /* a leftover database is not a failed test */ }
  }
});
