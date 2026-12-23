/* #242 measurement only: how often does a collect name a city the player is not in? The endpoint accepts it, and this
   counter makes the answer visible without changing the answer, the payout, or anything the client sees. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');

test('the counter exists and is reported', () => {
  assert.match(src, /const rejects = \{[^}]*city: 0[^}]*\}/, 'the rejects object must carry a city counter');
  /* #1449 the status is now computed from the database probe rather than hard-coded 200; what this pins is that the payload reports
     the counters, not which number sits in front of it */
  /* #1454 name `rejects` without pinning where it sits in the object: position is the failure tests/README.md warns about. This
     line was reported as changed at 13:44 and was not - the file was byte-identical, which is why it is being checked with
     `git show` now rather than by reading the diff of a command that claimed to make it. */
  assert.match(src, /const shared = \{[^}]*\brejects\b/, 'the status payload must report the counters');
});

test('the counter is incremented on a mismatch, and nothing is rejected because of it', () => {
  const at = src.indexOf("if (req.method === 'POST' && action === 'collect')");
  assert.ok(at > -1, 'the collect action is gone - update this test');
  const block = src.slice(at, at + 1200);
  assert.match(block, /if \(posted && player\.city && posted !== player\.city\) rejects\.city\+\+/, 'the mismatch must be counted');
  /* measurement must not become a rule: the counting line itself never returns, and no branch keyed on the mismatch does */
  const line = src.split('\n').find(l => l.includes('rejects.city++'));
  assert.ok(line, 'the counting line is gone');
  assert.doesNotMatch(line, /return/, 'the counter must not reject anything');
  assert.doesNotMatch(src, /if \(posted[^\n]*\)[^\n]*return send/, 'no branch may reject on the posted city');
});
