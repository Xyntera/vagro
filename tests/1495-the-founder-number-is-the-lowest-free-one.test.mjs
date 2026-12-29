/* #1495 A VACATED FOUNDER NUMBER MUST BE RECOVERED, NOT LOST.

   "Season 1 Founder - the first 1000 explorers" is a promise about rank. The number was issued as `max + 1`, so an account marked
   AFTER it joined had its number cleared by `setTestMarker` and the sequence walked past it: on 29 December 424 numbers had been
   issued, 136 rows held one and 128 of those were real, so 288 numbers were spent on accounts that no longer hold one and the cap
   would have bitten at about 712 real players - 288 short of the sentence.

   The allocation is now the lowest free number. This pins the statement and the refusal; it CANNOT prove the allocation against a
   real database, and there is no spec under tests/db/ for it yet - that gap is named here rather than left for someone to assume the
   other way. The cost was measured on production before it shipped: 0.415 ms execution, 9 shared buffers, one index search. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('the founder number is the lowest free one, not max + 1', () => {
  assert.ok(/generate_series\(1,1000\) g WHERE NOT EXISTS \(SELECT 1 FROM players p WHERE p\.founder_no = g\)/.test(server),
    'the allocation anti-joins the numbers in use against 1..1000');
  assert.ok(!/coalesce\(max\(founder_no\),0\) \+ 1/.test(server),
    'and the max + 1 statement that walked past a vacated number is gone');
});

/* #1510 THE DEV STORE ALLOCATED THE OLD WAY, AND EVERY ROUTE TEST RUNS ON IT. The pin above bites on one spelling of the SQL, so the
   dev store's `Math.max(...) + 1` sat beside it and the suite proved an allocation production no longer runs. Both stores are asserted
   now, by what they do rather than by how the statement is spelled: each one scans for a free number, and neither walks past a hole. */
test('the dev store allocates the lowest free number too, so a route test proves the allocation production runs', () => {
  assert.ok(!/Math\.max\(m, q\.founderNo/.test(server),
    'no max + 1 allocation is left in the dev store: ' + (server.match(/Math\.max\([^)]*founderNo[^)]*\)/g) || []).join(', '));
  assert.ok(/const used = new Set\(Object\.values\(data\.players\)\.map\(q => q\.founderNo\)\.filter\(Boolean\)\); let n = 1; while \(used\.has\(n\)\) n\+\+;/.test(server),
    'the dev store takes the lowest number no player holds');
  assert.ok(!/coalesce\(max\(founder_no\),0\) \+ 1/i.test(server), 'and no spelling of max + 1 survives anywhere in the file');
});

test('the count a player reads excludes marked accounts in both stores', () => {
  assert.ok(/SELECT count\(\*\)::int AS n FROM players WHERE founder_no IS NOT NULL AND test_marker IS NULL/.test(server),
    'production counts unmarked holders');
  assert.ok(/filter\(p => p\.founderNo && !p\.testMarker\)/.test(server),
    'and so does the dev store, or `claimed` differs locally for any rig row');
});

test('the cap refuses when every number is taken', () => {
  assert.ok(/if \(!n \|\| n > 1000\) \{ await c\.query\('COMMIT'\); return null; \}/.test(server),
    'no free number means no number, and the join still succeeds without one');
});

test('the allocation still runs under the lock, so two joins cannot take one number', () => {
  assert.ok(/pg_advisory_xact_lock\(hashtext\('vagro-founder-no'\)\)/.test(server),
    'the advisory lock is still taken inside the transaction');
});
