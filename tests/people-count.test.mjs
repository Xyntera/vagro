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
  const body = src.slice(i, i + 2200);
  assert.match(body, /test_marker IS NULL AND joined_at >= \$1/, 'people_since must require unmarked AND created after the cutoff');
  assert.match(body, /test_marker IS NULL AND joined_at <\s*\$1 AND evidence/, 'people_before must require evidence, not just age');
  assert.match(body, /test_marker IS NULL AND joined_at <\s*\$1 AND NOT evidence/, 'unknown_older must be the older unmarked rows WITHOUT evidence');
  assert.match(body, /test_marker IS NOT NULL/, 'marked rigs must be counted separately');
});

test('the evidence behind peopleBeforeCutoff is defined in the query, not asserted later', () => {
  const i = src.indexOf('async peopleCounts(');
  const body = src.slice(i, i + 2200);
  assert.ok(body.includes("COALESCE(ua,'')") && body.includes('btrim(COALESCE(ua'), 'a user agent must be trimmed and defaulted, not tested for NULL alone');
  assert.ok(body.includes("btrim(district) <> 'none'"), 'a chosen district must exclude the literal none');
  assert.ok(body.includes("NULLIF(btrim(COALESCE(district"), 'a chosen district must exclude empty strings');
  assert.match(body, /gap > interval '1 hour'/, 'isolation in time is one of the signals');
  assert.match(body, /AS evidence/, 'the three signals must combine into one named predicate');
});

test('the endpoint publishes the two buckets separately and says what they mean', () => {
  const i = src.indexOf("url.pathname === '/api/people'");
  assert.ok(i > -1, 'the /api/people endpoint is gone');
  const body = src.slice(i, i + 2400); /* #1452 the route grew an operator gate; the window follows the payload, not a line count - widened again when sessionsByArrival joined the body */
  assert.match(body, /peopleSince:/);
  assert.match(body, /peopleBeforeCutoff:/);
  assert.match(body, /peopleBeforeCutoffIsAFloor: true/);
  assert.match(body, /unknownOlder:/);
  assert.match(body, /note:/);
  assert.ok(!/Number\(c\.unknown_older\)\s*\+/.test(body), 'the unknown bucket must never be added to anything');
  assert.ok(!/peopleBeforeCutoff:\s*Number\(c\.unknown_older\)/.test(body), 'the unknown bucket must never be relabelled as people');
});
