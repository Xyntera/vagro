/* #1424zh A SWEEP THAT TRUSTS ITS OWN COUNT IS A SWEEP NOBODY CHECKED.

   `deleted` is the sum of what the DELETE statements claimed. Three ways that number is not the truth: rows another connection
   removed between the count and the delete, a rule that hit the batch ceiling and stopped with rows still past the window, and a
   WHERE that stopped matching halfway. All three report a healthy-looking delete count.

   WHAT THIS PINS: a live run counts the rule's own predicate again after the deletes and records `remaining` and `complete`; a
   non-zero remaining is logged as STILL PAST THE WINDOW rather than left to be inferred; and a dry run does not pay for a second
   read it cannot use, so it reports neither.

   RED FIRST: before this change the row carried `{matched, deleted}` only, and the stub below answers the second count with rows
   still present - the assertion on `complete` has nothing to read. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { pruneOnce, BATCH } = require('../prune.js');

/* counts are scripted per rule: the first SELECT answers `before`, the second answers `after` */
const stub = ({ before = 0, after = 0, deletes = [] } = {}) => {
  const sql = []; let counts = 0; let d = 0;
  return {
    sql,
    async query(q) {
      sql.push(q);
      if (/^\s*SELECT count/i.test(q)) { counts += 1; return { rows: [{ n: counts === 1 ? before : after }] }; }
      return { rowCount: deletes.length ? deletes[Math.min(d++, deletes.length - 1)] : 0 };
    },
  };
};
const rule = [{ name: 'positions:orphan', table: 'positions', ts: 'ts', keep: '24 hours', where: 'NOT EXISTS (SELECT 1 FROM players p WHERE p.id = positions.player_id)' }];

/* a live run that empties the rule says so, and read it back rather than believed it */
{
  const q = stub({ before: 3, after: 0, deletes: [3] });
  const out = await pruneOnce({ query: (s) => q.query(s), dryRun: false, rules: rule, log: () => {} });
  assert.equal(out[0].deleted, 3, 'the delete count is what the statements claimed');
  assert.equal(out[0].remaining, 0, 'and the rule was counted again afterwards');
  assert.equal(out[0].complete, true, 'so the run can say the window came out empty');
  assert.equal(q.sql.filter(s => /^\s*SELECT count/i.test(s)).length, 2, 'two counts: before and after');
}

/* a capped run is named, not implied */
{
  const q = stub({ before: BATCH * 2, after: 700, deletes: [BATCH, BATCH] });
  const lines = [];
  const out = await pruneOnce({ query: (s) => q.query(s), dryRun: false, rules: rule, log: (m) => lines.push(m) });
  assert.equal(out[0].remaining, 700, 'rows still past the window are reported');
  assert.equal(out[0].complete, false, 'and the rule is not called complete');
  assert.ok(lines.some(l => /STILL PAST THE WINDOW/.test(l)), 'the log says it in words an operator reads: ' + lines.join(' | '));
}

/* a dry run pays for nothing it cannot use */
{
  const q = stub({ before: 5, after: 5 });
  const out = await pruneOnce({ query: (s) => q.query(s), dryRun: true, rules: rule, log: () => {} });
  assert.equal(out[0].deleted, 0, 'a dry run deletes nothing');
  assert.equal(out[0].remaining, undefined, 'and reports no remaining count it did not measure');
  assert.equal(q.sql.filter(s => /^\s*SELECT count/i.test(s)).length, 1, 'one count, not two');
  assert.ok(!q.sql.some(s => /^\s*DELETE/i.test(s)), 'and no DELETE at all');
}

/* a rule with nothing past the window is not counted twice */
{
  const q = stub({ before: 0, after: 0 });
  const out = await pruneOnce({ query: (s) => q.query(s), dryRun: false, rules: rule, log: () => {} });
  assert.equal(out[0].remaining, 0, 'nothing matched, so nothing remains');
  assert.equal(q.sql.filter(s => /^\s*SELECT count/i.test(s)).length, 1, 'and the second read is skipped when the first found nothing');
}

console.log('prune reads its own work: ok');
