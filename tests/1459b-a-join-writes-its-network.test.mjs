/* #1459 THE JOIN WRITES THE NETWORK, AND THE HEALTH BODY SAYS WHETHER IT DID.

   `recordJoinRefusal(...).catch(() => {})` made "nothing was refused" and "the write failed" the same observation, and the same
   shape sat on the ip_hash write. Two independent records of one event - a counter in memory and a row on disk - is the only way
   to tell a quiet table from a broken write.

   THIS TEST DRIVES A REAL SERVER rather than reading the source: it boots `server.js` on the development store, joins once over
   HTTP, and then asks two questions that must agree - the health counter went up, and the player carries the hash. A source pin
   would pass on a handler that increments a counter and writes nothing; this cannot.

   A RED HERE MEANS: the join stopped recording its network, or the counter stopped reporting it. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { localServerDetailed } from './support/local-server.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
/* #1616 the server picks its own port and the helper reads it back from the boot line, so two runs of this file cannot collide.
   The helper also owns the child's lifetime, so the cleanup this file used to do by hand is registered with it instead. */
const DATA = join(mkdtempSync(join(tmpdir(), 'joinip-')), 'data.json');
const after = [];
const t = { after: (fn) => after.push(fn) };
/* #1462 the hash refuses without a salt, so the test server carries one of the shape the real one has. Without it the join still
   succeeds and the column stays empty - which is the behaviour the salt rule wants, and not the behaviour this test is proving. */
const server = await localServerDetailed(t, { env: { DATA_FILE: DATA, PGSSL: 'false', IP_HASH_SALT: 'f'.repeat(64) } });
const port = new URL(server.base).port;
const log = () => server.stderr();

const waitFor = async (fn, ms) => {
  const until = Date.now() + ms;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch { /* not up yet */ }
    if (Date.now() > until) return null;
    await new Promise((r) => setTimeout(r, 120));
  }
};

try {
  const up = await waitFor(async () => (await fetch(server.base + '/api/health')).ok, 12000);
  assert.ok(up, 'the server came up: ' + log().slice(-400));

  const before = await (await fetch(server.base + '/api/health')).json();
  assert.ok(before.ipHashWrites && typeof before.ipHashWrites.ok === 'number', 'health carries the ip_hash write counter: ' + JSON.stringify(before.ipHashWrites));

  const joinRes = await fetch(server.base + '/api/join', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'HashProbe' + Math.random().toString(36).slice(2, 8), district: 'none', adult: true }),
  });
  assert.equal(joinRes.status, 201, 'the join was accepted: ' + join.status + ' ' + log().slice(-200));
  const joined = await joinRes.json();
  assert.ok(joined && typeof joined === 'object', 'and answered with a body');

  const after = await (await fetch(server.base + '/api/health')).json();
  assert.equal(after.ipHashWrites.ok, before.ipHashWrites.ok + 1, 'the counter records the write');
  assert.equal(after.ipHashWrites.failed, before.ipHashWrites.failed, 'and nothing failed');

  /* the row on disk agrees with the counter: the same two records, compared */
  const data = JSON.parse(readFileSync(DATA, 'utf8'));
  const players = Object.values(data.players || {});
  assert.equal(players.length, 1, 'one player was created');
  const p = players[0];
  assert.match(String(p.ipHash || ''), /^[0-9a-f]{16}$/, 'and carries a 16-hex hash, not an address: ' + p.ipHash);
} finally {
  for (const fn of after) await fn();
}

console.log('a join writes its network: ok');
