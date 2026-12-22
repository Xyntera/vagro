/* The retention rule deletes only what it says it deletes, and a dry run deletes nothing.

   WHY. `positions` held 8,337 rows for 333 players: 7,476 of them (90%) belonged to player ids that no longer exist, 760 were
   rig-marked, and 91 were a person's. The rule that takes them is approved, and the only thing standing between an approved rule
   and a lost row is that somebody checked what it does before it ran. So: a fake query that records every statement, and
   assertions on the statements rather than on a copy of the code.

   WHAT THIS PINS:
     - a dry run issues SELECTs and no DELETEs at all
     - a live run deletes in batches of 5,000 and loops until a short batch
     - no rule names `players` as a delete target, and the unmarked-player windows are the long ones
     - a rule that fails does not stop the others
     - the dry run's numbers are reported per rule, which is what the operator reads before turning it on */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { pruneOnce, RULES, BATCH, whereSql } = require('../prune.js');

const quiet = () => {};

/* a query stub that records the SQL it was given and answers with what the caller asked for: a count for a SELECT, and a rowCount
   for a DELETE, which can be scripted to simulate a full batch followed by a short one */
const stub = ({ count = 0, deletes = [] } = {}) => {
  const sql = [];
  let d = 0;
  return {
    sql,
    async query(q) {
      sql.push(q);
      if (/^\s*SELECT count/i.test(q)) { d = 0; return { rows: [{ n: count }] }; } /* each rule starts with its own count, so the delete script restarts per rule */
      const rc = deletes.length ? deletes[Math.min(d++, deletes.length - 1)] : 0;
      return { rowCount: rc };
    },
  };
};

test('a dry run deletes nothing at all', async () => {
  const q = stub({ count: 42 });
  const out = await pruneOnce({ query: q.query, dryRun: true, log: quiet });
  assert.ok(!q.sql.some(s => /^\s*DELETE/i.test(s)), 'no DELETE statement was issued: ' + JSON.stringify(q.sql.slice(0, 3)));
  assert.ok(out.every(r => r.deleted === 0), 'and every rule reports zero deleted');
  assert.ok(out.every(r => r.matched === 42), 'while reporting what it would have taken: ' + JSON.stringify(out.map(r => [r.name, r.matched])));
  assert.equal(out.length, RULES.length, 'every rule was counted');
});

test('a live run deletes in batches of 5,000 and stops on a short batch', async () => {
  const q = stub({ count: 12000, deletes: [BATCH, BATCH, 2000] });
  const out = await pruneOnce({ query: q.query, dryRun: false, log: quiet });
  const dels = q.sql.filter(s => /^\s*DELETE/i.test(s));
  assert.equal(dels.length, RULES.length * 3, 'three statements per rule: full, full, short');
  assert.ok(dels.every(s => s.includes('LIMIT ' + BATCH)), 'each one bounded by the batch size');
  assert.ok(out.every(r => r.deleted === 12000), 'and the count adds up: ' + JSON.stringify(out.map(r => [r.name, r.deleted])));
});

test('nothing in this rule can delete a player', async () => {
  assert.ok(!RULES.some(r => r.table === 'players'), 'there is no rule for players, by design');
  for (const r of RULES) assert.ok(/^(positions|funnel_sessions|join_views)$/.test(r.table), 'only the instrumentation tables: ' + r.table);
});

test('the windows keep what can be a person for longer than what cannot', async () => {
  const keep = (name) => RULES.find(r => r.name === name).keep;
  assert.equal(keep('positions:rig'), '24 hours');
  assert.equal(keep('positions:orphan'), '24 hours');
  assert.equal(keep('positions:player'), '14 days', 'a person\'s positions survive two weeks');
  assert.equal(keep('funnel_sessions:player'), '90 days', 'and their funnel history three months');
  assert.equal(keep('join_views:unmarked'), '180 days');
  for (const name of ['positions:player', 'funnel_sessions:player', 'join_views:unmarked']) {
    const days = Number(keep(name).split(' ')[0]) * (keep(name).includes('day') ? 1 : 0);
    assert.ok(days >= 14, 'an unmarked player is never inside a short window: ' + name + ' ' + keep(name));
  }
});

test('every rule has a timestamp column, and the where clause names its own table for the orphan case', () => {
  for (const r of RULES) {
    assert.ok(r.ts && r.table, 'a rule without a clock is not a rule: ' + r.name);
    const sql = whereSql(r);
    assert.ok(sql.includes("interval '" + r.keep + "'"), 'the window is in the statement: ' + sql);
    assert.ok(sql.includes(r.where), 'and so is its own condition');
  }
  const orphan = RULES.find(r => r.name === 'positions:orphan');
  assert.ok(whereSql(orphan).includes('positions.player_id'), 'the orphan rule correlates on its own table, not on the subquery alias');
});

test('a rule that fails does not stop the others', async () => {
  const sql = [];
  const query = async (q) => {
    sql.push(q);
    if (q.includes('funnel_sessions')) throw new Error('column started_at does not exist');
    if (/^\s*SELECT count/i.test(q)) return { rows: [{ n: 3 }] };
    return { rowCount: 0 };
  };
  const out = await pruneOnce({ query, dryRun: true, log: quiet });
  const failed = out.filter(r => r.error);
  assert.equal(failed.length, 2, 'both funnel rules report their failure: ' + JSON.stringify(failed.map(r => r.name)));
  assert.ok(out.filter(r => !r.error).length === RULES.length - 2, 'and the rest still ran');
});

console.log('prune: dry run deletes nothing, a live run batches at ' + BATCH + ', and no rule can touch a player');
