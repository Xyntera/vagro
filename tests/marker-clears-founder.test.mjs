/* #450 a test account can never hold a Founder number it took by accident. The number and the marker move in one
   statement, so there is no moment where a row is marked and still numbered; nothing is ever renumbered, so the cost is a
   gap in the sequence, which is honest where a rig holding "among the first thousand people" is not. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');

function body(name) {
  const i = src.indexOf('async ' + name + '(');
  assert.ok(i > -1, name + ' is gone - update this test');
  const j = src.indexOf('\n    async ', i + 10);
  return src.slice(i, j === -1 ? i + 700 : j);
}

test('the marker write clears founder_no in the same statement', () => {
  const b = body('setTestMarker');
  assert.match(b, /UPDATE players SET test_marker=\$2, founder_no = CASE WHEN \$2::text IS NULL THEN founder_no ELSE NULL END WHERE id=\$1/,
    'marker and number must move together, in one statement, or a window exists where the row is marked and still numbered');
  assert.equal((b.match(/UPDATE /g) || []).length, 1, 'one statement: a second write would open the window again');
});

test('unmarking never renumbers anyone', () => {
  const b = body('setTestMarker');
  assert.match(b, /CASE WHEN \$2::text IS NULL THEN founder_no ELSE NULL END/,
    'a null marker must leave the existing number alone: no reissue, no renumber, only a gap');
});

test('the json-file store moves them together too', () => {
  const dev = src.slice(src.indexOf('function initJson'), src.indexOf('async function main'));
  assert.match(dev, /p\.testMarker = marker; p\.founderNo = null;/, 'the development store must behave the same way');
});
