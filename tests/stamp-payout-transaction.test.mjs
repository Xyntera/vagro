/* #241 the stamp row used to be inserted before the points were paid. A failed payout left the city stamped with nothing
   paid, and because there is no DELETE for a stamp row anywhere, the retry paid nothing: the loss was permanent. The row
   and the payout are now one transaction, and the handler has a single call instead of a claim followed by a payout. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bodyOf } from './support/read-source.mjs';

const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');

function method(name) {
  const i = src.indexOf('async ' + name + '(');
  assert.ok(i > -1, name + ' is gone - update this test');
  const j = src.indexOf('\n    async ', i + 10);
  return src.slice(i, j === -1 ? i + 2200 : j);
}

test('the stamp row and the payout are one transaction', () => {
  const b = method('claimStampPaid');
  for (const step of ['BEGIN', 'INSERT INTO stamps', 'UPDATE players SET points', 'COMMIT', 'ROLLBACK']) {
    assert.ok(b.includes(step), 'claimStampPaid must contain ' + step);
  }
  assert.ok(b.indexOf('INSERT INTO stamps') < b.indexOf('UPDATE players SET points'), 'the row is inserted first inside the transaction');
  assert.ok(b.indexOf('ROLLBACK') > b.indexOf('UPDATE players SET points'), 'a failed payout must roll the row back');
});

test('the stamp handler asks for the transaction, not a claim followed by a payout', () => {
  /* #1413 this read the block by a guessed 1400 characters and broke when an honest guard was added above the payout - the
     third time a fixed window has done that. The function is read now. */
  const block = bodyOf(src, "if (action === 'stamp')");
  assert.match(block, /store\.claimStampPaid\(player\.id, city, STAMP_POINTS, dayOf\(/, 'one call does both writes - the payout and, since #1489, the day row');
  assert.doesNotMatch(block, /store\.claimStamp\(/, 'the old claim must not be called on its own any more');
  assert.doesNotMatch(block, /store\.addPoints\(/, 'the payout must not be a second, separate write');
});

test('nothing deletes a stamp row: a rolled back insert is the only way one disappears', () => {
  assert.equal((src.match(/DELETE FROM stamps/gi) || []).length, 0, 'a stamp row must never be deleted; the transaction is what makes that safe');
});
