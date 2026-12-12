/* #449 the marker rule, tested where it lives. Two audits have now been spent on QA rows that counted as people, so the
   rule that decides "is this a test account, and under what name" is a pure function with its own tests rather than a
   regex buried in the join handler. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { markerFor } = require('../test-marker.js');

test('the bare header keeps its old meaning', () => {
  assert.deepEqual(markerFor('1', 'Mozilla/5.0'), { isTest: true, marker: 'rig' });
});

test('a named header is stored as its own label', () => {
  assert.deepEqual(markerFor('qa-vesper', 'Mozilla/5.0'), { isTest: true, marker: 'qa-vesper' });
  assert.deepEqual(markerFor('qa-helixer', ''), { isTest: true, marker: 'qa-helixer' });
  assert.deepEqual(markerFor('rig-cluster', ''), { isTest: true, marker: 'rig-cluster' });
  assert.deepEqual(markerFor('qa-probe-e2e', ''), { isTest: true, marker: 'qa-probe-e2e' }, 'a multi-segment name is still a name');
});

test('anything that does not match is still a test, but is not echoed into the column', () => {
  for (const junk of ['QA_VESPER', 'qa-', 'qa-thisnameiswaytoolongforacolumn', "qa-'; DROP TABLE players; --", 'yes', 'true', '2', 'qa-a-b-c', 'qa-a-b-c-d-e', 'qa-' + 'b'.repeat(40)]) {
    const r = markerFor(junk, 'Mozilla/5.0');
    assert.equal(r.isTest, true, junk + ' must still count as a test');
    assert.equal(r.marker, 'rig', junk + ' must be stored as plain rig');
  }
});

test('an automation user agent is marked with no header at all', () => {
  assert.equal(markerFor('', 'Mozilla/5.0 (X11) HeadlessChrome/120').marker, 'rig');
  assert.equal(markerFor('', 'Mozilla/5.0 HeadlessChrome/120').isTest, true);
  assert.equal(markerFor('', 'puppeteer').isTest, true);
  assert.equal(markerFor('', 'Mozilla/5.0 (Macintosh) Safari/605').isTest, false);
});

test('a real browser with no header is not a test account', () => {
  assert.deepEqual(markerFor(undefined, 'Mozilla/5.0 (iPhone) Safari/604'), { isTest: false, marker: 'rig' });
});

test('the founder number is only ever issued in the join handler, and never to a test join', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  const calls = src.match(/store\.issueFounderNo\(/g) || [];
  assert.equal(calls.length, 1, 'there must be exactly one call site: the join handler');
  assert.match(src, /if \(!isTestJoin\) \{ try \{ const no = await store\.issueFounderNo/, 'the number must stay behind the non-test branch');
});
