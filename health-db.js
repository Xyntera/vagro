/* health-db.js - can the health endpoint tell the truth when the database is gone?

   THE PROBLEM THIS SOLVES. `/api/health` awaited `store.unmarkedQaNamed()` and answered 200 `{ok:true}` unconditionally. With a dead
   pool that await does not fail, it waits: pg-pool queues the request until its connect timeout, and every monitoring check, every
   liveness probe and every person who curls the endpoint gets a socket that hangs. An endpoint whose job is to say whether the app is
   alive was the one endpoint that could not answer when it was not.

   WHAT IT DOES INSTEAD. One bounded `SELECT 1`. Three outcomes, each its own answer:
     ok          the database answered inside the budget;
     down        it answered with an error, and the code says which kind (unreachable, permission, sql-error, ...);
     timeout     it did not answer inside the budget, which is what a dead pool looks like from here.
   The caller turns anything but `ok` into a 503 with `ok:false`, so a monitor sees the failure in the status line rather than in a
   body nobody parses.

   THE BUDGET IS SMALL ON PURPOSE. Health is checked far more often than it is useful, and a probe that waits three seconds is a
   probe that hides the outage behind its own latency. */
'use strict';

const { dbErrorCode } = require('./db-error-code');

const DEFAULT_BUDGET_MS = 1500;

function withTimeout(promise, ms, onTimeout) {
  let timer = null;
  /* NOT unref'd. An unref'd timer lets the process exit while the probe is still waiting, which is the exact hang this module exists
     to bound - it showed up immediately in the first smoke run: the timeout never fired and nothing was printed after the first
     case. A one-and-a-half-second timer is not something to optimise away. */
  const bound = new Promise((resolve) => { timer = setTimeout(() => resolve(onTimeout()), ms); });
  return Promise.race([promise, bound]).finally(() => { if (timer) clearTimeout(timer); });
}

/* `query` is the store's bounded query function. A store that has none answers `skipped` rather than pretending: the JSON-file
   development store has no database to be down. */
async function probeStorage({ query, budgetMs = DEFAULT_BUDGET_MS } = {}) {
  if (typeof query !== 'function') return { ok: true, state: 'skipped', code: null, ms: 0 };
  const started = Date.now();
  try {
    const answer = await withTimeout(
      Promise.resolve().then(() => query('SELECT 1 AS ok')),
      budgetMs,
      () => ({ __timedOut: true }),
    );
    const ms = Date.now() - started;
    if (answer && answer.__timedOut) return { ok: false, state: 'timeout', code: 'timeout', ms };
    return { ok: true, state: 'ok', code: null, ms };
  } catch (e) {
    return { ok: false, state: 'down', code: dbErrorCode(e), ms: Date.now() - started };
  }
}

/* The status a caller should send. 200 only when the probe came back ok; 503 with the code otherwise. Kept here rather than in the
   route so the test drives the decision the server makes, not a copy of it. */
function healthStatus(probe) {
  return probe && probe.ok ? 200 : 503;
}

module.exports = { probeStorage, healthStatus, withTimeout, DEFAULT_BUDGET_MS };
