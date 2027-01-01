/* WHAT A SESSION ROW IS EVIDENCE OF.
   On 1 Jan the count quoted to the owner said two real players had arrived. One of them, superwince, reads like a person in
   every column. The other, Huu, started play through the boot replay, never moved off spawn (six position rows, all 1.6 /
   -16.8, to two decimals), collected nothing, stamped nothing and said nothing in 45 seconds. A count that cannot tell those
   two apart is not a measurement.

   WHAT THIS PINS: the three states are exclusive, each one is reachable only by its own rule, and none of them can be produced
   by dropping a condition - a booted session that moved is played, a trusted tap that never played is unknown, and a missing
   answer is null rather than zero. The endpoint carries the field on both branches, because the healthy body and the failing
   body disagreeing is the bug this file's neighbours have had three times. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { arrivalState, arrivalStateView, ARRIVAL_STATES } = require('../arrival-state.js');

const huu = { moved: false, collected: 0, stamped: false, chat: false, load_tap_source: 'boot-replay' };
const superwince = { moved: true, collected: 7, stamped: true, chat: true, load_tap_source: 'input' };

test('the three states are the three the funnel map names', () => {
  assert.deepEqual(ARRIVAL_STATES, ['played', 'booted-and-still', 'unknown']);
});

test('a boot that stood still is not a person who played', () => {
  assert.equal(arrivalState(huu), 'booted-and-still', 'the row the count got wrong');
  assert.equal(arrivalState({ ...huu, load_tap_source: 'synthetic' }), 'booted-and-still', 'a plain synthetic click is the same path');
});

test('the same replay start that did anything at all is played', () => {
  assert.equal(arrivalState({ ...huu, moved: true }), 'played', 'movement is enough');
  assert.equal(arrivalState({ ...huu, collected: 1 }), 'played', 'so is one collect');
  assert.equal(arrivalState({ ...huu, stamped: true }), 'played');
  assert.equal(arrivalState({ ...huu, chat: true }), 'played');
  assert.equal(arrivalState(superwince), 'played', 'the one session that reads as a person');
});

test('a trusted tap that never played is unknown, not a bounce and not a person', () => {
  assert.equal(arrivalState({ moved: false, collected: 0, stamped: false, chat: false, load_tap_source: 'input' }), 'unknown');
  assert.equal(arrivalState({ moved: false, collected: 0 }), 'unknown', 'no tap recorded at all is unknown too');
  assert.equal(arrivalState(null), 'unknown');
});

test('not measured is null, never zero', () => {
  assert.equal(arrivalStateView(null), null);
  assert.equal(arrivalStateView([]), null);
  assert.equal(arrivalStateView([{}]), null, 'a row without the counts is not a measured zero');
  const v = arrivalStateView([{ played: 3, booted_still: 1, unknown: 2 }]);
  assert.deepEqual({ played: v.played, bootedAndStill: v.bootedAndStill, unknown: v.unknown }, { played: 3, bootedAndStill: 1, unknown: 2 });
  assert.ok(/booted-and-still = none of those and the start came through the replay path/.test(v.rule), 'the answer carries its own rule');
});

test('the endpoint carries the field on both branches, and the store runs the SQL that lives with the rule', async () => {
  const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  const healthy = src.indexOf("sessionsByArrival: await store.arrivalStates(PEOPLE_SINCE)");
  assert.ok(healthy > -1, 'the healthy body carries sessionsByArrival');
  const failing = src.indexOf('sessionsByArrival: null');
  assert.ok(failing > healthy, 'and the failing body carries it as null');
  assert.ok(src.includes('pool.query(ARRIVAL_STATE_SQL'), 'the store runs the SQL from the module, so the two cannot drift');
  /* #1646 the SQL lives beside the rule; NULL is named explicitly, because IN (...) over a NULL column is NULL and those rows
     used to land in no bucket at all */
  const { ARRIVAL_STATE_SQL } = require('../arrival-state.js');
  assert.ok(/COALESCE\(s\.moved,false\) OR COALESCE\(s\.collected,0\) > 0 OR COALESCE\(s\.stamped,false\) OR COALESCE\(s\.chat,false\)/.test(ARRIVAL_STATE_SQL), 'played is the same four facts in SQL');
  assert.ok(/COALESCE\(s\.load_tap_source IN \('boot-replay','synthetic'\), false\)/.test(ARRIVAL_STATE_SQL), 'and a NULL tap is explicitly not the replay path, so it is unknown rather than nowhere');
  assert.ok(/p\.test_marker IS NULL/.test(ARRIVAL_STATE_SQL), 'unmarked sessions only');
});

test('the funnel map says what each state means', async () => {
  const doc = await readFile(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');
  for (const s of ARRIVAL_STATES) assert.ok(doc.includes(s), 'ops/FUNNEL.md names ' + s);
});
