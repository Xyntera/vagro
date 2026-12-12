/* #240 the collect handler pays points first and writes the city and district totals afterwards. A throw in those writes
   used to answer 500 for a collect that had already happened, with the pickup consumed, so the player lost the points and
   the retry paid nothing. Each write now fails on its own and is logged. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { recordCollectTotals } = require('../collect-totals.js');

const player = { district: 'fort', points: 100 };
const okStore = () => ({ calls: [], bumpDistrict(d) { this.calls.push(['district', d]); }, bumpCity(c, v) { this.calls.push(['city', c, v]); }, bumpCityWeek(w, c, v) { this.calls.push(['week', w, c, v]); } });

test('all three totals are written when nothing fails', async () => {
  const store = okStore(); const logs = [];
  const failed = await recordCollectTotals(store, player, 'paris', 100, '2026-12-07', m => logs.push(m));
  assert.deepEqual(failed, []);
  assert.deepEqual(store.calls, [['district', 'fort'], ['city', 'paris', 100], ['week', '2026-12-07', 'paris', 100]]);
  assert.equal(logs.length, 0, 'nothing to report when everything lands');
});

test('a throwing city total does not fail the collect, and is logged', async () => {
  const store = okStore(); store.bumpCity = () => { throw new Error('db down'); };
  const logs = [];
  const failed = await recordCollectTotals(store, player, 'paris', 100, '2026-12-07', m => logs.push(m));
  assert.deepEqual(failed, ['city']);
  assert.equal(logs.length, 1, 'the failure must be visible in the log, not silent');
  assert.match(logs[0], /city/);
});

test('a throwing district total does not fail the collect either', async () => {
  const store = okStore(); store.bumpDistrict = () => { throw new Error('db down'); };
  const failed = await recordCollectTotals(store, player, 'paris', 100, '2026-12-07', () => {});
  assert.deepEqual(failed, ['district']);
});

test('every write is attempted even when the first one throws', async () => {
  const store = okStore(); store.bumpDistrict = () => { throw new Error('x'); }; store.bumpCity = () => { throw new Error('y'); };
  const failed = await recordCollectTotals(store, player, 'paris', 100, '2026-12-07', () => {});
  assert.deepEqual(failed, ['district', 'city']);
  assert.equal(store.calls.some(c => c[0] === 'week'), true, 'the week total is still attempted');
});

test('a player with no district still writes the city totals', async () => {
  const store = okStore();
  const failed = await recordCollectTotals(store, { ...player, district: 'none' }, 'paris', 25, '2026-12-07', () => {});
  assert.deepEqual(failed, []);
  assert.deepEqual(store.calls.map(c => c[0]), ['city', 'week']);
});
