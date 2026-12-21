/* #1424zg A FRESH DATABASE BOOT TEST - not a migration test, because the failure mode is "cannot start".

   The schema had never been created from empty: production already had every table, so a statement that ran before the table it
   altered was invisible there and fatal here. It happened on 21 Dec - #773 put its four ALTER TABLE ... visit_id statements above
   the CREATE TABLE funnel_sessions - and the server refused to start with "relation funnel_sessions does not exist".

   This creates a database from nothing, boots the server against it, and asserts it comes up. That is the assertion that covers the
   whole class: any future statement added in the wrong order fails here, on a machine with no history.

   SKIPS without TEST_DATABASE_URL, like the rest of tests/db, and the workflow fails the job if these skip. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

delete process.env.DATABASE_URL; /* #601: stripped at module load, before any spawn */
const URL_ = process.env.TEST_DATABASE_URL;
const skip = URL_ ? false : 'TEST_DATABASE_URL is not set: no database in this environment';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('a fresh database boots: the schema is created from empty and the server comes up', { skip, timeout: 240000 }, async () => {
  const { Client } = require('pg');
  const name = 'bootcheck_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1000);
  /* the maintenance database, which every Postgres has */
  const admin = new Client({ connectionString: URL_.replace(/\/[^/?]+(\?|$)/, '/postgres$1') });
  await admin.connect();
  await admin.query('DROP DATABASE IF EXISTS ' + name);
  await admin.query('CREATE DATABASE ' + name);
  await admin.end();
  const fresh = URL_.replace(/\/[^/?]+(\?|$)/, '/' + name + '$1');

  const port = 9700 + Math.floor(Math.random() * 200);
  const env = { ...process.env, DATABASE_URL: fresh, PORT: String(port), VAGRO_RIG_KEY: 'fresh-' + port, NODE_ENV: 'test' };
  const srv = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });
  try {
    let up = false;
    for (let i = 0; i < 750 && !up; i++) {
      try { const r = await fetch('http://127.0.0.1:' + port + '/api/health'); up = r.ok; } catch (e) { /* not yet */ }
      if (!up) await sleep(200);
    }
    assert.ok(up, 'the server booted against an empty database. Its output was:\n' + out.slice(-4000));
    /* and it wrote the schema: the tables this morning's bug was about are there */
    const check = new Client({ connectionString: fresh }); await check.connect();
    const t = await check.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('players','funnel_sessions','join_views','positions','arrivals') ORDER BY 1");
    await check.end();
    assert.deepEqual(t.rows.map(r => r.table_name), ['arrivals', 'funnel_sessions', 'join_views', 'players', 'positions'], 'the schema was created from empty');
  } finally {
    srv.kill('SIGKILL');
    await sleep(500);
    const drop = new Client({ connectionString: URL_.replace(/\/[^/?]+(\?|$)/, '/postgres$1') });
    try { await drop.connect(); await drop.query('DROP DATABASE IF EXISTS ' + name); await drop.end(); } catch (e) { /* a leftover database is not a failed test */ }
  }
});
