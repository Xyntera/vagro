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

test('the cap refuses when every number is taken', () => {
  assert.ok(/if \(!n \|\| n > 1000\) \{ await c\.query\('COMMIT'\); return null; \}/.test(server),
    'no free number means no number, and the join still succeeds without one');
});

test('the allocation still runs under the lock, so two joins cannot take one number', () => {
  assert.ok(/pg_advisory_xact_lock\(hashtext\('vagro-founder-no'\)\)/.test(server),
    'the advisory lock is still taken inside the transaction');
});
