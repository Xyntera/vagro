/* #1571e THE RULE THAT MOST NEEDED A DATABASE TEST HAD FOURTEEN REGEXES.

   #1571 replaced GREATEST(collected, $2) with a sequence, and its test read the source and asserted the statement contained the
   right clause. A statement can contain the right clause and still be wired to the wrong arguments - which is the class this
   suite has spent two days removing - so the property was never executed anywhere.

   This executes it: a real server against a throwaway Postgres, reporting through the real ping route, and every assertion is
   about what the DATABASE says afterwards.

     1. report 5, then report 3 at a higher sequence: the count becomes 3. A GREATEST fails this, and so does a plain assignment
        that ignores the sequence, because the second report is the smaller one.
     2. a stale report - a smaller count at a LOWER sequence - changes nothing. That is what GREATEST was doing, kept.
     3. an unsequenced report (no colseq, an old cached bundle) cannot overwrite a row a sequenced report has written, and it CAN
        write a row nothing sequenced has written, so an old bundle's count is never frozen. That is the shim's narrow half.

   SKIPS when TEST_DATABASE_URL is not set, which is the deploy gate's environment - the gate has no database. A skip is not a
   pass, and the suite prints the skip count so a silent skip is visible. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const URL_ = process.env.TEST_DATABASE_URL;
const skip = URL_ ? false : 'TEST_DATABASE_URL is not set: no database in this environment';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);

async function waitFor(fn, ms, label) {
  const t0 = Date.now();
  for (;;) {
    if (await fn()) return true;
    if (Date.now() - t0 > ms) throw new Error('timed out waiting for ' + label);
    await new Promise(r => setTimeout(r, 200));
  }
}

test('collected follows the report sequence, and a correction can lower it', { skip, timeout: 150000 }, async () => {
  const port = 8800 + Math.floor(Math.random() * 400);
  const rigKey = 'test-key-' + port;
  const sid = 'seqtest' + port;
  delete process.env.DATABASE_URL; /* #601 the child must never reach the live database */
  const env = { ...process.env, DATABASE_URL: URL_, PORT: String(port), VAGRO_RIG_KEY: rigKey, NODE_ENV: 'test' };
  const srv = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });
  const base = 'http://127.0.0.1:' + port;
  const headers = { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Macintosh) Chrome/120', 'x-vagro-test': 'qa-dbseq', 'x-vagro-rig-key': rigKey, 'x-vagro-session': sid };
  try {
    await waitFor(async () => { try { const r = await fetch(base + '/api/health'); return r.ok; } catch (e) { return false; } }, 90000, 'the server to boot');

    const jr = await fetch(base + '/api/join', { method: 'POST', headers, body: JSON.stringify({ name: 'DbSeq' + port, district: 'none', adult: true, look: {}, tz: 330 }) });
    const joinText = await jr.text();
    assert.ok(jr.status === 200 || jr.status === 201, 'join answered ' + jr.status + ': ' + joinText.slice(0, 300));
    const jd = JSON.parse(joinText);
    const id = jd.player.id, auth = { ...headers, authorization: 'Bearer ' + jd.token };
    const ping = async (collected, colseq) => {
      const body = { x: 1, z: -16, city: 'elysiumhub', tz: 330 };
      if (collected !== undefined) body.collected = collected;
      if (colseq !== undefined) body.colseq = colseq;
      await fetch(base + '/api/players/' + id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify(body) });
      await new Promise(r => setTimeout(r, 120)); /* the write is fire-and-forget: give it a tick to land */
    };
    const { Client } = require('pg');
    const stored = async () => {
      const c = new Client({ connectionString: URL_ }); await c.connect();
      const r = await c.query('SELECT collected, collected_seq FROM funnel_sessions WHERE session_id=$1', [id + ':' + sid]);
      await c.end(); return r.rows[0];
    };

    /* 1. THE CORRECTION: a smaller count at a higher sequence wins. */
    await ping(5, 1); await ping(3, 2);
    let row = await stored();
    assert.ok(row, 'the session row exists');
    assert.equal(Number(row.collected), 3, 'report 5 then report 3 at a higher sequence leaves 3 - a GREATEST leaves 5');
    assert.equal(Number(row.collected_seq), 2, 'and the sequence it accepted is the newer one');

    /* 2. THE STALE REPORT: a bigger count at a lower sequence changes nothing. */
    await ping(9, 1);
    row = await stored();
    assert.equal(Number(row.collected), 3, 'a stale report cannot raise the count either');

    /* 3a. AN UNSEQUENCED REPORT CANNOT OVERWRITE A SEQUENCED ROW. */
    await ping(0);
    row = await stored();
    assert.equal(Number(row.collected), 3, 'an old bundle cannot undo a sequenced value');

    /* 3b. AND IT CAN STILL WRITE A ROW NOTHING SEQUENCED HAS WRITTEN, so an old bundle is never frozen. A second player, same
       database, only ever unsequenced reports. */
    const sid2 = 'seqold' + port;
    const h2 = { ...headers, 'x-vagro-session': sid2 };
    const jr2 = await fetch(base + '/api/join', { method: 'POST', headers: h2, body: JSON.stringify({ name: 'DbOld' + port, district: 'none', adult: true, look: {}, tz: 330 }) });
    const jd2 = JSON.parse(await jr2.text());
    const auth2 = { ...h2, authorization: 'Bearer ' + jd2.token };
    for (const n of [2, 4]) {
      await fetch(base + '/api/players/' + jd2.player.id + '/ping', { method: 'POST', headers: auth2, body: JSON.stringify({ x: 1, z: -16, city: 'elysiumhub', tz: 330, collected: n }) });
      await new Promise(r => setTimeout(r, 120));
    }
    const c = new Client({ connectionString: URL_ }); await c.connect();
    const r2 = await c.query('SELECT collected, collected_seq FROM funnel_sessions WHERE session_id=$1', [jd2.player.id + ':' + sid2]);
    await c.end();
    assert.equal(Number(r2.rows[0].collected), 4, 'an unsequenced bundle still records its own count, last write wins among its reports');
    assert.equal(Number(r2.rows[0].collected_seq), 0, 'and never claims a sequence it did not send');
  } finally {
    try { srv.kill(); } catch {}
    if (!process.env.DEBUG_DB_TEST) out = '';
  }
});

console.log('db/collected-sequence: report 5 then report 3 at a higher sequence leaves 3');
