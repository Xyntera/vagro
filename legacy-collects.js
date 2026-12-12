'use strict';
/* #243 the legacy collect path (a request with no slot) still pays full item value in the default mode and is documented
   in the code as a known open exploit. The global counter showed that old clients exist; it never showed which account was
   using it, at what rate. This keeps a bounded per-player count so that question has an answer, and reports it without
   identifiers on the public status endpoint.

   Measurement only: nothing here rate-limits, rejects, or changes a payout. */
const WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_PLAYERS = 5000;

function createLegacyCounter({ windowMs = WINDOW_MS, maxPlayers = MAX_PLAYERS } = {}) {
  const players = new Map(); // id -> { t, n }, insertion order = first seen, so eviction is oldest-first
  let total = 0;

  function sweep(now = Date.now()) {
    for (const [id, row] of players) if (now - row.t > windowMs) players.delete(id);
  }

  function record(id, now = Date.now()) {
    total++;
    const row = players.get(id);
    if (row) { row.t = now; row.n++; } else players.set(id, { t: now, n: 1 });
    while (players.size > maxPlayers) { const oldest = players.keys().next().value; players.delete(oldest); }
    return players.get(id).n;
  }

  /* counts only, largest first, no identifiers: the status endpoint is public and a player id is not a number to publish */
  function top(limit = 5) {
    return [...players.values()].map(r => r.n).sort((a, b) => b - a).slice(0, Math.max(0, limit));
  }

  function report(now = Date.now()) { sweep(now); const t = top(5); return { legacyCollects: total, legacyPlayers24h: players.size, legacyTop: t, legacyMaxPerPlayer: t.length ? t[0] : 0 }; }

  return { record, sweep, top, report, get size() { return players.size; }, get total() { return total; } };
}

module.exports = { createLegacyCounter, WINDOW_MS, MAX_PLAYERS };
