/* presenceCount must answer within its budget, must not throw at the request that decorates, must stop claiming to know after a
   run of failures, and must count EPISODES rather than answers.

   WHY, in the order each one was found:
     - no bound: the count is awaited by the ping, the join and the explore route, so a store that stopped answering took the
       player's request with it.
     - no floor: it threw on a store error, every caller awaits it inside the response object, and the request wrapper answered 400
       with Postgres's own message - the player got a database error instead of a ping. A decoration must never fail the thing it
       decorates.
     - no age: a count that never ages showed the last number it read for the length of an outage. After a few consecutive bad
       episodes it serves 0, because a zero says "we do not know" and a stale number says something false.
     - and the age counted answers, not episodes: three pings arriving during one stall each ran their own query and each
       incremented the run, so the third caller served 0 and the next success served the real number again - 42, 0, 42 inside a
       second, and three queries at a store that was already struggling.

   HOW THIS READS IT: the module the server requires, driven through the same export the server uses. The first version of this
   file sliced the function out of server.js by string index and ran it through new Function, and that copy passed while the real
   call site was broken - it took a `store` the call site could not supply, so the shipped handler threw a ReferenceError on every
   request that reached it. A copy can never see its call site, so the last test here boots a real server and asks the route a
   player actually hits. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { createPresence, DEFAULT_BUDGET_MS, DEFAULT_STALE_AFTER } = require('../presence.js');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const quiet = () => {};

test('the shipped budget is well under a request, and the run is short', () => {
  assert.ok(DEFAULT_BUDGET_MS <= 2000, 'the budget rides a ping: ' + DEFAULT_BUDGET_MS + ' ms');
  assert.equal(DEFAULT_STALE_AFTER, 3, 'three unanswered scans before it stops claiming to know');
  assert.throws(() => createPresence({}), /scan/, 'the module needs something to scan');
});

test('a store that answers is served fresh, and nothing is counted', async () => {
  const p = createPresence({ scan: async () => 7, budgetMs: 50, log: quiet }); /* the server's scan already sums the city counts; this module bounds it */
  assert.equal(await p.count(), 7);
  assert.deepEqual(p.health(), { last: 7, timeouts: 0, errors: 0, consecutive: 0, capped: 0 });
});

test('a store that never answers returns at its budget instead of hanging', async () => {
  const p = createPresence({ scan: () => new Promise(() => {}), budgetMs: 40, log: quiet });
  const t0 = Date.now();
  const n = await p.count();
  const took = Date.now() - t0;
  assert.equal(n, 0, 'nothing known yet, so 0 rather than undefined');
  assert.ok(took < 1000, 'it returns at its budget rather than hanging: ' + took + ' ms');
  assert.equal(p.health().timeouts, 1, 'the stall is counted as a timeout');
});

test('a store that throws degrades instead of throwing at the caller', async () => {
  const p = createPresence({ scan: async () => { throw new Error('boom'); }, budgetMs: 50, log: quiet });
  assert.equal(await p.count(), 0, 'the request keeps its answer');
  assert.equal(p.health().errors, 1, 'counted as an error');
  assert.equal(p.health().timeouts, 0, 'and not conflated with a timeout');
});

test('a scan that throws before it returns a promise still degrades', async () => {
  const p = createPresence({ scan: () => { throw new Error('sync boom'); }, budgetMs: 50, log: quiet });
  assert.equal(await p.count(), 0, 'the ping keeps its answer');
  assert.equal(p.health().errors, 1, 'and the throw is one error episode');
});

test('three callers during one stall are one episode and one query, and the number does not flap', async () => {
  let mode = 'ok', calls = 0;
  const p = createPresence({
    scan: () => { calls++; return mode === 'ok' ? Promise.resolve(42) : new Promise(() => {}); },
    budgetMs: 40, log: quiet,
  });
  assert.equal(await p.count(), 42, 'a good read first');
  calls = 0; mode = 'stall';
  const together = await Promise.all([p.count(), p.count(), p.count()]);
  assert.deepEqual(together, [42, 42, 42], 'all three serve the same number: no 42, 0, 42 inside a second');
  assert.equal(calls, 1, 'three callers, one query at the store');
  assert.equal(p.health().consecutive, 1, 'one stall is one episode, not three');
  assert.equal(p.health().timeouts, 1, 'and one timeout');
});

test('consecutive stalls still age the number to 0, and a success brings it back', async () => {
  let slow = false;
  const p = createPresence({
    /* a scan that outlives its budget and then fails, which is what a stalled connection does: the stall is counted when the
       budget runs out, the failure when the socket finally gives up, and never both for the same scan */
    scan: () => slow ? new Promise((_, reject) => setTimeout(() => reject(new Error('connection terminated')), 80)) : Promise.resolve(9),
    budgetMs: 20, log: quiet,
  });
  assert.equal(await p.count(), 9, 'a good read, so there is a stale value to be tempted by');
  slow = true;
  const served = [];
  for (let i = 0; i < 3; i++) { served.push(await p.count()); await sleep(120); } /* each scan settles before the next starts */
  assert.deepEqual(served, [9, 9, 0], 'the last known number twice, then 0: we do not know');
  assert.equal(p.health().consecutive, 3, 'three episodes');
  assert.equal(p.health().timeouts, 3, 'each counted once as a timeout, not again when the socket failed');
  assert.equal(p.health().errors, 0, 'the late failure is the same episode, not a second one');
  assert.equal(p.health().last, 9, 'the last good value is still recorded for the health payload');
  slow = false;
  assert.equal(await p.count(), 9, 'and a success serves the real number again');
  assert.equal(p.health().consecutive, 0, 'which resets the run');
});

test('a dead scan does not pin the count forever', async () => {
  let dead = true, calls = 0;
  const p = createPresence({ scan: () => { calls++; return dead ? new Promise(() => {}) : Promise.resolve(11); }, budgetMs: 30, log: quiet });
  assert.equal(await p.count(), 0, 'nothing known yet');
  assert.equal(p.health().consecutive, 1, 'one stall, one episode');
  dead = false;
  assert.equal(await p.count(), 11, 'the next caller gets a real scan, not the dead promise');
  assert.equal(calls, 2, 'and it really ran a second scan');
  assert.equal(p.health().consecutive, 0, 'which clears the run');
});

test('three stalled scans age the number to 0 instead of freezing at one blip', async () => {
  let slow = false;
  const p = createPresence({
    /* a store that answers after its budget and then fails: what a stalled connection does, and what the pool's bounds guarantee
       a scan eventually does. A store that NEVER settles is the documented residual below, not this test. */
    scan: () => slow ? new Promise((_, reject) => setTimeout(() => reject(new Error('connection terminated')), 120)) : Promise.resolve(42),
    budgetMs: 20, log: quiet,
  });
  assert.equal(await p.count(), 42, 'a good read first');
  slow = true;
  const served = [];
  for (let i = 0; i < 3; i++) { served.push(await p.count()); await sleep(160); } /* each scan settles before the next starts */
  assert.deepEqual(served, [42, 42, 0], 'each budget expiry is its own episode, so it reaches stale instead of freezing at 42');
  assert.equal(p.health().consecutive, 3, 'and health says three, not one');
  assert.equal(p.health().timeouts, 3, 'each counted once, not again when the socket failed');
});

test('a slow store never has more than two scans in flight', async () => {
  let live = 0, peak = 0, calls = 0;
  const p = createPresence({
    /* four seconds of latency against a 20 ms budget: the case where clearing the pointer alone would start a scan per caller */
    scan: () => { calls++; live++; peak = Math.max(peak, live); return new Promise(r => setTimeout(() => { live--; r(5); }, 200)); },
    budgetMs: 20, log: quiet,
  });
  const served = [];
  for (let i = 0; i < 6; i++) { served.push(await p.count()); await sleep(30); }
  assert.ok(peak <= 2, 'no more than two queries were ever in flight: peak ' + peak);
  assert.ok(calls <= 2, 'so later callers were served from what the counter knows rather than queuing another query: calls ' + calls);
  assert.ok(p.pending <= 2, 'and the pending count agrees: ' + p.pending);
  assert.ok(served.every(n => Number.isFinite(n)), 'every caller still got a number: ' + JSON.stringify(served));
  await sleep(220); /* the store answers, and the slot comes back */
  assert.equal(p.pending, 0, 'a settled scan releases its slot');
  const before = calls;
  assert.equal(await p.count(), 0, 'still slower than its budget, so it serves what it knows rather than a number it does not have');
  assert.ok(calls > before, 'but the next caller really started a new scan instead of being handed a dead promise: ' + calls);
});

test('a scan judged dead does not reset the run when it finally answers', async () => {
  const p = createPresence({ scan: () => new Promise(r => setTimeout(() => r(7), 60)), budgetMs: 20, log: quiet });
  assert.equal(await p.count(), 0, 'the first caller waits out its budget');
  await sleep(90); /* the scan answers late */
  assert.equal(p.health().last, 0, 'a late answer from a scan counted as a stall does not become the number');
  assert.equal(p.health().consecutive, 1, 'and does not restart the staleness clock');
});

test('three capped windows serve 0 rather than the last number forever', async () => {
  let mode = 'ok';
  const p = createPresence({ scan: () => mode === 'ok' ? Promise.resolve(42) : new Promise(() => {}), budgetMs: 20, log: quiet });
  assert.equal(await p.count(), 42, 'a good read first, so there is a number to be pinned at');
  mode = 'hang';
  await p.count(); await p.count(); /* fill both slots; each is one timeout episode */
  assert.equal(p.health().consecutive, 2, 'two scans are in flight and neither has answered');
  const served = [];
  for (let i = 0; i < 3; i++) { served.push(await p.count()); await sleep(30); } /* one caller per budget window */
  assert.deepEqual(served, [42, 42, 0], 'the capped windows still age the number, so it cannot freeze at 42');
  assert.equal(p.health().capped, 3, 'and the capped windows are visible on health');
});

test('capped counts windows, not callers', async () => {
  let mode = 'ok';
  const p = createPresence({ scan: () => mode === 'ok' ? Promise.resolve(42) : new Promise(() => {}), budgetMs: 40, log: quiet });
  assert.equal(await p.count(), 42, 'a good read first');
  mode = 'hang';
  await p.count(); await p.count(); /* fill both slots */
  const burst = await Promise.all([p.count(), p.count(), p.count(), p.count()]);
  assert.deepEqual(burst, [42, 42, 42, 42], 'four players arriving together are served the number we know');
  assert.equal(p.health().capped, 1, 'and they are one capped window, not four');
  await sleep(60);
  await p.count();
  assert.equal(p.health().capped, 2, 'a caller in the next window counts again');
});

test('a real answer clears the capped run', async () => {
  let mode = 'slow';
  const p = createPresence({
    /* slow and then failing, so the slots come back the way a bounded connection does - a scan that never settles would hold them
       forever and that is the case the capped counter exists for, not this one */
    scan: () => mode === 'ok' ? Promise.resolve(9) : new Promise((_, reject) => setTimeout(() => reject(new Error('connection terminated')), 120)),
    budgetMs: 20, log: quiet,
  });
  await p.count(); await p.count(); /* both slots taken */
  await p.count();                   /* and this one is served from what we know */
  assert.equal(p.health().capped, 1, 'one capped window so far');
  await sleep(160);                  /* both slow scans settle, the slots come back */
  assert.equal(p.pending, 0, 'and the slots really came back');
  mode = 'ok';
  assert.equal(await p.count(), 9, 'the store answers');
  assert.equal(p.health().capped, 0, 'and the capped run is cleared');
});

/* THE CALL SITE. Everything above would still pass if server.js stopped using the module, or used it wrongly - which is the
   failure this whole file exists for. So: a real server, the route a player hits, and the health payload an operator reads. */
test('the route a player hits reaches the counter, and health carries its state', async (t) => {
  const { localServer } = await import('./support/local-server.mjs');
  const base = await localServer(t);
  const r = await fetch(base + '/api/presence', { signal: AbortSignal.timeout(5000) });
  assert.equal(r.status, 200, 'the presence route answers');
  const body = await r.json();
  assert.ok(Number.isFinite(body.exploringTogether), 'and carries a number: ' + JSON.stringify(body));
  const h = await (await fetch(base + '/api/health', { signal: AbortSignal.timeout(5000) })).json();
  assert.deepEqual(Object.keys(h.presence).sort(), ['capped', 'consecutive', 'errors', 'last', 'timeouts'], 'the counters are on /api/health: ' + JSON.stringify(h.presence));
  assert.equal(h.presence.consecutive, 0, 'and a healthy server has served fresh numbers');
});

console.log('presenceCount: bounded, never throws at the ping, one query per stall, and goes to 0 rather than sticking');
