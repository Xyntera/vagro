/* #437 the population number must never mix the two kinds of account. People are accounts created after the test marker
   became trustworthy (PEOPLE_SINCE); everything unmarked before it is unknown and stays in its own bucket for ever.
   A number that silently adds the two is exactly what made tonight's numbers wrong. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');

test('there is a cutoff, and it is a real timestamp', () => {
  const m = src.match(/const PEOPLE_SINCE = '([^']+)'/);
  assert.ok(m, 'PEOPLE_SINCE is missing');
  assert.ok(!Number.isNaN(Date.parse(m[1])), 'PEOPLE_SINCE is not a parseable timestamp: ' + m[1]);
});

test('the people count filters on the cutoff and on the marker', () => {
  const i = src.indexOf('async peopleCounts(');
  assert.ok(i > -1, 'peopleCounts is gone');
  const body = src.slice(i, i + 900);
  assert.match(body, /test_marker IS NULL AND joined_at >= \$1/, 'people_since must require unmarked AND created after the cutoff');
  assert.match(body, /test_marker IS NULL AND joined_at <\s*\$1/, 'unknown_older must be the older unmarked rows');
  assert.match(body, /test_marker IS NOT NULL/, 'marked rigs must be counted separately');
});

test('the endpoint publishes the two buckets separately and says what they mean', () => {
  const i = src.indexOf("url.pathname === '/api/people'");
  assert.ok(i > -1, 'the /api/people endpoint is gone');
  const body = src.slice(i, i + 900);
  assert.match(body, /peopleSince:/);
  assert.match(body, /unknownOlder:/);
  assert.match(body, /note:/);
  assert.ok(!/peopleSince:\s*Number\(c\.people_since\)\s*\+\s*Number\(c\.unknown_older\)/.test(body), 'the endpoint must never add the unknown bucket to people');
});
