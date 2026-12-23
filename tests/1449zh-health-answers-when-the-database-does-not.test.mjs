/* #1449 THE HEALTH ENDPOINT MUST NOT BE THE THING THAT HANGS.

   `/api/health` awaited `store.unmarkedQaNamed()` and answered 200 `{ok:true}` unconditionally. With a dead pool that await does not
   fail, it waits - pg-pool queues until its connect timeout - so every monitor, liveness probe and person who curls the endpoint got a
   socket that never answered. An endpoint whose job is to say whether the app is alive was the one endpoint that could not answer
   when it was not.

   WHAT THIS PINS: the probe answers in bounded time in all three states, the status the server sends is 200 only when the probe came
   back ok, and the route uses both. It drives the shipped functions rather than a copy - the mistake `tests/1445zh` had to be fixed
   for, two hours before this file was written.

   A RED HERE MEANS: a dead or silent database produces a 200, or a probe that never returns. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { probeStorage, healthStatus } = require('../health-db.js');

/* a database that answers */
{
  const p = await probeStorage({ query: async () => ({ rows: [{ ok: 1 }] }), budgetMs: 50 });
  assert.equal(p.ok, true);
  assert.equal(p.state, 'ok');
  assert.equal(healthStatus(p), 200, 'a database that answers is a 200');
}

/* a database that is there and refusing: the code says which kind */
{
  const p = await probeStorage({ query: async () => { throw Object.assign(new Error('connect ECONNREFUSED'), { code: '08006' }); }, budgetMs: 50 });
  assert.equal(p.ok, false);
  assert.equal(p.state, 'down');
  assert.equal(p.code, 'unreachable', 'a connection failure is named, not collapsed into a generic word');
  assert.equal(healthStatus(p), 503, 'a database that refuses is a 503');
}

/* a database that never answers - the shape a dead pool actually has */
{
  const started = Date.now();
  const p = await probeStorage({ query: () => new Promise(() => {}), budgetMs: 60 });
  const took = Date.now() - started;
  assert.equal(p.ok, false);
  assert.equal(p.state, 'timeout');
  assert.equal(p.code, 'timeout');
  assert.ok(took >= 55 && took < 600, 'the probe returns at the budget, not whenever the pool gives up: ' + took + 'ms');
  assert.equal(healthStatus(p), 503, 'a silent database is a 503');
}

/* a store with no database is not a failure: the JSON-file development store has nothing to be down */
{
  const p = await probeStorage({});
  assert.equal(p.ok, true);
  assert.equal(p.state, 'skipped');
  assert.equal(healthStatus(p), 200);
}

/* the route uses the probe, and answers its status rather than a fixed 200 */
{
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /const db = await probeStorage\(\{ query: store\.pruneQuery \}\);/, 'health probes the database with a bounded query');
  /* #1451 both statuses share one body, so the probe is on both by construction rather than by two lines that could drift apart */
  /* #1458 the pin used to name the exact first four fields of the literal, so adding `build:` in front of them turned it red for a
     reason that is not the thing it protects. It now names the thing: the shared body carries the probe, and both branches spread it. */
  assert.match(src, /const shared = \{[^}]*\bdb,/, 'the shared body carries the probe');
  assert.match(src, /if \(!db\.ok\) \{\s*\n\s*return send\(res, healthStatus\(db\), \{ ok: false, \.\.\.shared,/, 'a failed probe is answered with a failing status and the same body');
  assert.match(src, /return send\(res, healthStatus\(db\), \{ ok: true, \.\.\.shared,/, 'the healthy path takes its status from the same decision and its body from the same object');
}

console.log('health answers when the database does not: ok');
