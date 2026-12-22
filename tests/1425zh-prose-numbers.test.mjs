/* A number in a sentence has to be a number an output block produced.

   ops/INCIDENTS.md was corrected seven times, and every round was the same defect: a sentence about what the mechanism does,
   disagreeing with the mechanism. The file is now written as query, output, one sentence, and ops/check-prose-numbers.mjs is
   what keeps it that way without a person re-reading it.

   THE RULE IS TESTED THE WAY THE OTHER LINT RULES WERE: against documents whose answer is known, including the two shapes that
   would make it pass without evidence - a number that only appears in a query's SQL text, and a number in a sentence above every
   block. A checker that has never failed is decoration. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { check } from '../ops/check-prose-numbers.mjs';

test('the shipped record has no unsourced number', () => {
  const problems = check(readFileSync(new URL('../ops/INCIDENTS.md', import.meta.url), 'utf8'));
  assert.deepEqual(problems, [], 'unsourced numbers:\n' + problems.map(p => `${p.line}: ${p.number} - ${p.text}`).join('\n'));
});

test('a number in a sentence with no block above it is caught', () => {
  const doc = 'We deleted 9,412 rows that day.\n';
  const problems = check(doc);
  assert.equal(problems.length, 1, 'one unsourced number');
  assert.equal(problems[0].number, '9,412', 'and it is named');
  assert.equal(problems[0].line, 1, 'with its line');
});

test('an output block above the sentence sources it, and only above', () => {
  const ok = '```\n count\n-------\n  9412\n```\n\nWe deleted 9,412 rows that day.\n';
  assert.deepEqual(check(ok), [], 'sourced by the block above it');
  const late = 'We deleted 9,412 rows that day.\n\n```\n count\n-------\n  9412\n```\n';
  assert.equal(check(late).length, 1, 'a block below the sentence does not source it');
});

test('a number in a query does not source anything: only output does', () => {
  /* the hole a reviewer found in the hand-run version: a hardcoded literal in a query satisfied a prose number */
  const doc = '```sql\nSELECT 9412 AS n;\n```\n\nWe deleted 9,412 rows that day.\n';
  assert.equal(check(doc).length, 1, 'the query is not evidence; its output is');
});

test('issue numbers, file:line refs, headings and timestamps are not claims', () => {
  const doc = '# 14 December 2026\n\nSee #808 and server.js:3139, measured at 2026-12-22T19:06:18.046209+00:00.\n';
  assert.deepEqual(check(doc), [], 'none of those is a figure about the world');
});

test('the checker says nothing when a document has no numbers at all', () => {
  assert.deepEqual(check('No figures here.\n\n```\n(no rows)\n```\n'), []);
});
