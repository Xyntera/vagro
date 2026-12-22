/* presence.js - the "N exploring together" number: bounded, shared between callers, and honest about not knowing.

   Three defects, in the order they were found:
     1. NO BOUND. The count is awaited by the ping, the join and the explore route, so a store that stopped answering took the
        player's request with it.
     2. NO FLOOR. It threw on a store error, every caller awaits it inside the response object, and the request wrapper answered
        400 with Postgres's own message - the player got a database error instead of a ping. A decoration must never fail the
        thing it decorates.
     3. NO AGE. A count that never ages showed the last number it read for the length of an outage: a stale number claiming to
        be a fact. After a few consecutive bad episodes it serves 0, because a zero says "we do not know".

   And a fourth, found by the second read: the age counted ANSWERS, not EPISODES. Three pings arriving during one stall each ran
   their own query and each incremented the run, so "three in a row" collapsed into "three at once": the third caller served 0 and
   the next success served the real number again, so the world saw 42, 0, 42 inside a second. Now one scan is in flight at a time
   and every caller waits on that same scan, which also stops N pings from firing N queries at a store that is already struggling.
   An episode is one scan that did not answer, and it is counted once however many callers were waiting on it.

   It lives in its own file because the behaviour above is the whole point of it, and a test that slices the function out of
   server.js and runs a copy can pass while the shipped call site is broken - which is exactly what happened: the copy took a
   `store` the real call site could not supply. Here the module is the code the server runs, and the test drives it through the
   same export the server uses.

   The counters are readable through health() so /api/health can carry them: a log line dies with the dyno, and an outage should
   leave a mark that outlives it. */
'use strict';

const { describe } = require('./safe-read'); /* the failure is logged through one guarded reader, because a log line is not a reason to throw */

const DEFAULT_BUDGET_MS = 1500; /* it rides a ping, so it is well under a request */
const DEFAULT_STALE_AFTER = 3;  /* consecutive unanswered scans before it stops claiming to know */
const MAX_PENDING_SCANS = 2;    /* scans allowed to be in flight at once, because the pool is shared with every other route */

function createPresence({ scan, budgetMs = DEFAULT_BUDGET_MS, staleAfter = DEFAULT_STALE_AFTER, log = (...a) => console.error(...a) } = {}) {
  if (typeof scan !== 'function') throw new TypeError('createPresence needs a scan function');
  let last = 0, timeouts = 0, errors = 0, episodes = 0, inflight = null, pending = 0, capped = 0, cappedAt = 0;

  const health = () => ({ last, timeouts, errors, consecutive: episodes, capped });
  const serving = () => (episodes >= staleAfter ? 0 : last);

  /* one bad scan, one increment - not one per caller */
  function episode(kind, err) {
    if (kind === 'timeout') timeouts++; else errors++;
    episodes++;
    const seen = kind === 'timeout' ? timeouts : errors;
    if (seen === 1 || seen % 100 === 0) {
      const why = kind === 'timeout' ? `did not answer in ${budgetMs} ms` : `failed (${describe(err)})`;
      log(`presence ${why}; serving ${serving()} (${seen} ${kind}(s), ${episodes} episode(s) in a row)`);
    }
  }

  /* THE ONE SCAN. A caller never starts a second query while one is in flight; it waits on the same promise. The episode clock
     belongs to the scan, so a stall is counted once even when ten callers are watching it. */
  function scanOnce() {
    if (inflight) return inflight;
    /* THE CAP. Clearing the pointer at the budget does not stop the query, so a store that answers in four seconds would have a
       scan still running when the next caller starts another: roughly latency divided by the budget, capped only by the pool's
       statement timeout. Three or four presence queries would then hold three or four of the pool's five clients, which is worse
       than the stall they recover from - the stall costs one route its decoration, this costs every route its database. So a new
       scan starts only while fewer than two are in flight, and a caller past the cap is served from what the counter knows. */
    if (pending >= MAX_PENDING_SCANS) return null;
    let counted = false;
    pending++;
    const p = Promise.resolve().then(scan);
    const timer = setTimeout(() => {
      if (counted) return;
      counted = true;
      episode('timeout', null);
      /* AND THE DEAD SCAN LETS GO. Without this, a promise that never settles keeps `inflight` set, every later caller is handed
         the same dead promise, the episode fired once and can never fire again, and the count is pinned at its last value with
         /api/health reporting a single blip. Clearing it costs a second query during a stall, which the pool's connect and query
         bounds already cap; keeping it costs the number, silently, forever. */
      if (inflight === p) inflight = null;
    }, budgetMs);
    if (timer.unref) timer.unref();
    const done = () => { clearTimeout(timer); pending--; if (inflight === p) inflight = null; };
    /* A scan the module has already judged dead does not get to reset the run when it finally answers: gating the fulfilment on
       `counted` means a slow store cannot restart the staleness clock from a scan that was counted as a stall. */
    p.then(n => { if (!counted) { last = n; episodes = 0; capped = 0; cappedAt = 0; } done(); },
           err => { if (!counted) { counted = true; episode('error', err); } done(); });
    inflight = p;
    return p;
  }

  /* A caller's own budget still bounds its wait: it serves what the counter knows and returns, whatever the scan goes on to do.
     It does not count anything - the scan already did, once. */
  async function count(budget) {
    let timer = null;
    try {
      /* every step is inside the try, including starting the scan: a decoration that throws fails the request it decorates, which
         is the defect this file was written for, and the narrowest place to leave that door open is the first line */
      const p = scanOnce();
      if (!p) {
        /* THE CAP IS FULL. Serve what we know rather than queue another query - but count the window, because a store that never
           settles holds its slot forever and the cap would otherwise freeze the number at its last value with health reporting a
           stall that never grows. Three capped windows in a row mean the counter has been unable to look for long enough to stop
           claiming to know, which is the same rule the episodes follow, reached from the other side. This is what makes the cap
           self-correcting instead of dependent on all three pool bounds staying present. */
        /* ONCE PER WINDOW, NOT ONCE PER CALLER. Without the clock this ran for every arriving player, so once both slots were held
           three players arriving in the same millisecond took the count to 0 - honest, but a visible flicker to zero on a brief
           store hiccup, and the same "counts answers, not episodes" shape this module already had twice. A window is one budget. */
        const now = Date.now();
        if (now - cappedAt >= budgetMs) { capped++; cappedAt = now; }
        return capped >= staleAfter ? 0 : serving();
      }
      const wait = Number.isFinite(budget) && budget > 0 ? budget : budgetMs;
      const slow = Symbol('slow');
      const out = new Promise(resolve => { timer = setTimeout(() => resolve(slow), wait); });
      const v = await Promise.race([p, out]);
      return v === slow ? serving() : v;
    } catch {
      return serving();
    } finally { if (timer) clearTimeout(timer); }
  }

  return { count, health, get inFlight() { return !!inflight; }, get pending() { return pending; } };
}

module.exports = { createPresence, DEFAULT_BUDGET_MS, DEFAULT_STALE_AFTER };
