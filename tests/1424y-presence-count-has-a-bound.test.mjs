/* presenceCount must answer within its budget even when the store does not.

   WHY. The count is awaited by the ping, the join and the explore route. A store that stops answering - a dead connection, a lock,
   a database restart mid-query - used to take the player's request with it, so a bad minute in Postgres was a minute of unanswered
   pings on every route that touches the store, not just the one that failed. A decoration on the ping must never be able to hold the
   answer.

   WHAT THIS PINS: a fast store is served fresh; a store that never answers yields the last count within the budget rather than
   hanging; and the first timeout serves 0 rather than undefined, because a presence number that renders as "undefined" is worse than
   a stale one. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* the block is sliced out and given a fake store, the way the preload test slices its reader: no server boot, no database */
const start = server.indexOf('const PRESENCE_COUNT_MS = 1500;');
assert.ok(start > 0, 'the bound exists in the server');
const end = server.indexOf('\n}', server.indexOf('async function presenceCount(', start)) + 2;
const src = server.slice(start, end);
assert.match(src, /Promise\.race/, 'the count races its own budget');
assert.match(src, /const PRESENCE_COUNT_MS = 1500;/, 'and the shipped budget is under two seconds, because it rides a ping');

const make = (store, budget) => new Function('store', 'PRESENCE_TTL_MS', src + '\nreturn { presenceCount, get last() { return PRESENCE_LAST; }, get timeouts() { return PRESENCE_TIMEOUTS; } };')(store, 300000);

/* a healthy store: the fresh number, and it becomes the last known one */
{
  const p = make({ activeCityCounts: async () => ({ a: 3, b: 4 }) }, 50);
  assert.equal(await p.presenceCount(), 7, 'a store that answers is served fresh');
  assert.equal(p.last, 7, 'and the answer is remembered');
  assert.equal(p.timeouts, 0, 'with no timeout counted');
}

/* a store that never answers: the budget wins, the last known count is served, and the call returns rather than hanging */
{
  const p = make({ activeCityCounts: () => new Promise(() => {}) }, 40);
  const t0 = Date.now();
  const n = await p.presenceCount(40);   /* the budget is a parameter, so the test does not wait the shipped 1500 ms */
  const took = Date.now() - t0;
  assert.equal(n, 0, 'the first timeout serves 0, not undefined');
  assert.ok(took < 1000, 'and it returns at its budget rather than hanging: ' + took + ' ms');
  assert.equal(p.timeouts, 1, 'the timeout is counted');
}

/* a store that fails is NOT swallowed here: the rejection still propagates, because a broken query is the route's business */
{
  const p = make({ activeCityCounts: async () => { throw new Error('boom'); } }, 50);
  await assert.rejects(() => p.presenceCount(), /boom/, 'an error from the store is not turned into a number');
}

console.log('presenceCount: bounded by its own budget, stale rather than absent, and errors still errors');
