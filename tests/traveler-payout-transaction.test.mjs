/* #241b the traveler paid with the same claim-then-pay shape the stamp used: the meet row was inserted first, the points
   came after, so a failed payout recorded a met traveler who was paid nothing, and the retry paid nothing either because
   the meet row was already there. One transaction now, same as the stamp. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');

function method(name) {
  const i = src.indexOf('async ' + name + '(');
  assert.ok(i > -1, name + ' is gone - update this test');
  const j = src.indexOf('\n    async ', i + 10);
  return src.slice(i, j === -1 ? i + 2200 : j);
}

test('the traveler meet row and the payout are one transaction', () => {
  const b = method('claimTravelerPaid');
  for (const step of ['BEGIN', 'INSERT INTO traveler_meets', 'UPDATE players SET points', 'COMMIT', 'ROLLBACK']) {
    assert.ok(b.includes(step), 'claimTravelerPaid must contain ' + step);
  }
  assert.ok(b.indexOf('INSERT INTO traveler_meets') < b.indexOf('UPDATE players SET points'), 'the meet row is inserted inside the transaction, before the payout');
});

test('the traveler handler asks for the transaction, not a claim followed by a payout', () => {
  const at = src.indexOf('const last = await store.recentArrival(city, player.id)');
  assert.ok(at > -1, 'the traveler action is gone - update this test');
  const block = src.slice(at, at + 2000);
  assert.match(block, /store\.claimTravelerPaid\(/, 'one call does both writes');
  assert.doesNotMatch(block, /store\.claimTraveler\(/, 'the old claim must not be called on its own any more');
  assert.doesNotMatch(block, /store\.addPoints\(/, 'the payout must not be a second, separate write');
});
