/* #1459 THE JOIN WRITES THE NETWORK, AND THE HEALTH BODY SAYS WHETHER IT DID.

   `recordJoinRefusal(...).catch(() => {})` made "nothing was refused" and "the write failed" the same observation, and the same
   shape sat on the ip_hash write. Two independent records of one event - a counter in memory and a row on disk - is the only way
   to tell a quiet table from a broken write.

   THIS TEST DRIVES A REAL SERVER rather than reading the source: it boots `server.js` on the development store, joins once over
   HTTP, and then asks two questions that must agree - the health counter went up, and the player carries the hash. A source pin
   would pass on a handler that increments a counter and writes nothing; this cannot.

   A RED HERE MEANS: the join stopped recording its network, or the counter stopped reporting it. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const dir = mkdtempSync(join(tmpdir(), 'joinip-'));
const port = 8971 + (process.pid % 100);
/* #1462 the hash refuses without a salt, so the test server carries one of the shape the real one has. Without it the join still
   succeeds and the column stays empty - which is the behaviour the salt rule wants, and not the behaviour this test is proving. */
const env = { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), DATA_FILE: join(dir, 'data.json'), PGSSL: 'false', IP_HASH_SALT: 'f'.repeat(64) };
const srv = spawn(process.execPath, ['server.js'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env });
let log = '';
srv.stdout.on('data', (d) => { log += String(d); });
srv.stderr.on('data', (d) => { log += String(d); });

const waitFor = async (fn, ms) => {
  const until = Date.now() + ms;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch { /* not up yet */ }
    if (Date.now() > until) return null;
    await new Promise((r) => setTimeout(r, 120));
  }
};

try {
  const up = await waitFor(async () => (await fetch(`http://127.0.0.1:${port}/api/health`)).ok, 12000);
  assert.ok(up, 'the server came up: ' + log.slice(-400));

  const before = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
  assert.ok(before.ipHashWrites && typeof before.ipHashWrites.ok === 'number', 'health carries the ip_hash write counter: ' + JSON.stringify(before.ipHashWrites));

  const joinRes = await fetch(`http://127.0.0.1:${port}/api/join`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'HashProbe' + (process.pid % 1000), district: 'none', adult: true }),
  });
  assert.equal(joinRes.status, 201, 'the join was accepted: ' + join.status + ' ' + log.slice(-200));
  const joined = await joinRes.json();
  assert.ok(joined && typeof joined === 'object', 'and answered with a body');

  const after = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
  assert.equal(after.ipHashWrites.ok, before.ipHashWrites.ok + 1, 'the counter records the write');
  assert.equal(after.ipHashWrites.failed, before.ipHashWrites.failed, 'and nothing failed');

  /* the row on disk agrees with the counter: the same two records, compared */
  const data = JSON.parse(readFileSync(join(dir, 'data.json'), 'utf8'));
  const players = Object.values(data.players || {});
  assert.equal(players.length, 1, 'one player was created');
  const p = players[0];
  assert.match(String(p.ipHash || ''), /^[0-9a-f]{16}$/, 'and carries a 16-hex hash, not an address: ' + p.ipHash);
} finally {
  try { srv.kill('SIGKILL'); } catch { /* already gone */ }
  rmSync(dir, { recursive: true, force: true });
}

console.log('a join writes its network: ok');
