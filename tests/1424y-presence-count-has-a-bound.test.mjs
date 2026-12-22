/* presenceCount must answer within its budget, must not throw at the request that decorates, and must stop claiming to know after a
   run of failures.

   WHY, in order of how each one was found:
     - no bound: the count is awaited by the ping, the join and the explore route, so a store that stopped answering took the
       player's request with it.
     - no floor: it threw on a store error, every caller awaits it inside the response object, and the request wrapper answered 400
       with Postgres's own message - the player got a database error instead of a ping. A decoration must never fail the thing it
       decorates; eventPresence, one function above, already caught and carried on.
     - no age: a count that never ages showed the last number it read for the length of an outage. After a few consecutive bad
       answers it serves 0, because a zero says "we do not know" and a stale number says something false.

   WHAT THIS PINS: fresh when healthy; the last known count on a timeout; the same on an error, counted separately; 0 after
   PRESENCE_STALE_AFTER consecutive failures; and every counter readable from presenceHealth() so /api/health can carry them. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

const start = server.indexOf('const PRESENCE_COUNT_MS = 1500;');
assert.ok(start > 0, 'the bound exists in the server');
const end = server.indexOf('\n}', server.indexOf('async function presenceCount(', start)) + 2;
const src = server.slice(start, end);
assert.match(src, /Promise\.race/, 'the count races its own budget');
assert.match(src, /const PRESENCE_COUNT_MS = 1500;/, 'and the shipped budget is under two seconds, because it rides a ping');
assert.match(src, /catch \(err\)/, 'a store error is caught rather than thrown at the caller');

const make = (store) => new Function('store', 'PRESENCE_TTL_MS', src +
  '\nreturn { presenceCount, presenceHealth };')(store, 300000);

/* a healthy store: the fresh number, remembered, no failures counted */
{
  const p = make({ activeCityCounts: async () => ({ a: 3, b: 4 }) }, 50);
  assert.equal(await p.presenceCount(50), 7, 'a store that answers is served fresh');
  assert.deepEqual(p.presenceHealth(), { last: 7, timeouts: 0, errors: 0, consecutive: 0 }, 'and nothing is counted as a failure');
}

/* a store that never answers: the budget wins, the last known count is served, the call returns rather than hanging */
{
  const p = make({ activeCityCounts: () => new Promise(() => {}) });
  const t0 = Date.now();
  const n = await p.presenceCount(40);
  const took = Date.now() - t0;
  assert.equal(n, 0, 'the first timeout serves 0, not undefined');
  assert.ok(took < 1000, 'and it returns at its budget rather than hanging: ' + took + ' ms');
  assert.equal(p.presenceHealth().timeouts, 1, 'the timeout is counted');
}

/* a store that throws: the request keeps its answer, the error is counted separately from a timeout */
{
  const p = make({ activeCityCounts: async () => { throw new Error('boom'); } });
  const n = await p.presenceCount(50);
  assert.equal(n, 0, 'a store error does not throw at the caller - it degrades');
  assert.equal(p.presenceHealth().errors, 1, 'and it is counted as an error, not a timeout');
  assert.equal(p.presenceHealth().timeouts, 0, 'the two are not conflated');
}

/* a run of failures stops the count claiming to know: after PRESENCE_STALE_AFTER, it serves 0 even though it has a last value */
{
  let fail = false;
  const p = make({ activeCityCounts: async () => { if (fail) throw new Error('down'); return { a: 9 }; } });
  assert.equal(await p.presenceCount(50), 9, 'a good read first, so there is a stale value to be tempted by');
  fail = true;
  assert.equal(await p.presenceCount(50), 9, 'the first failure serves the last known count');
  assert.equal(await p.presenceCount(50), 9, 'the second too');
  assert.equal(await p.presenceCount(50), 0, 'and the third serves 0: we do not know, which is honest');
  assert.equal(p.presenceHealth().last, 9, 'while the last good value is still recorded for the health payload');
  assert.equal(p.presenceHealth().consecutive, 3, 'with the run of failures visible');
}

console.log('presenceCount: bounded, never throws at the ping, and goes to 0 rather than sticking');
