/* #449 the marker rule, tested where it lives. Two audits have now been spent on QA rows that counted as people, so the
   rule that decides "is this a test account, and under what name" is a pure function with its own tests rather than a
   regex buried in the join handler. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { markerFor } = require('../test-marker.js');

const KEY = 'k3y-for-tests';

test('the bare header keeps its old meaning, once the key is there', () => {
  assert.deepEqual(markerFor('1', 'Mozilla/5.0', KEY, KEY), { isTest: true, marker: 'rig', keyed: true });
});

test('a named header is stored as its own label', () => {
  assert.equal(markerFor('qa-vesper', 'Mozilla/5.0', KEY, KEY).marker, 'qa-vesper');
  assert.equal(markerFor('qa-helixer', '', KEY, KEY).marker, 'qa-helixer');
  assert.equal(markerFor('rig-cluster', '', KEY, KEY).marker, 'rig-cluster');
  assert.equal(markerFor('qa-probe-e2e', '', KEY, KEY).marker, 'qa-probe-e2e', 'a multi-segment name is still a name');
});

test('anything that does not match is still a test, but is not echoed into the column', () => {
  for (const junk of ['QA_VESPER', 'qa-', 'qa-thisnameiswaytoolongforacolumn', "qa-'; DROP TABLE players; --", 'yes', 'true', '2', 'qa-a-b-c', 'qa-a-b-c-d-e', 'qa-' + 'b'.repeat(40)]) {
    const r = markerFor(junk, 'Mozilla/5.0', KEY, KEY);
    assert.equal(r.isTest, true, junk + ' must still count as a test');
    assert.equal(r.marker, 'rig', junk + ' must be stored as plain rig');
  }
});

/* #396 the whole point: a client can set the header itself, so the header alone must not exempt anyone. */
test('the header alone exempts nobody - that is the hole this closed', () => {
  for (const header of ['1', 'qa-vesper', 'rig-cluster']) {
    const r = markerFor(header, 'Mozilla/5.0', undefined, KEY);
    assert.equal(r.isTest, false, header + ' with no key is an ordinary player');
    assert.equal(r.keyed, false);
  }
});

test('a wrong key is no key', () => {
  assert.equal(markerFor('1', 'Mozilla/5.0', 'not-the-key', KEY).isTest, false);
  assert.equal(markerFor('1', 'Mozilla/5.0', KEY + 'x', KEY).isTest, false);
  assert.equal(markerFor('1', 'Mozilla/5.0', '', KEY).isTest, false);
});

test('a server with no key set exempts nobody, so a forgotten key fails closed', () => {
  assert.equal(markerFor('1', 'Mozilla/5.0', 'anything', undefined).isTest, false);
  assert.equal(markerFor('1', 'Mozilla/5.0', 'anything', '').isTest, false);
});

test('the rig key alone marks a request, whatever the user agent or the header', () => {
  assert.equal(markerFor('', 'Mozilla/5.0 HeadlessChrome/120', KEY, KEY).isTest, true);
  assert.equal(markerFor('', 'puppeteer', KEY, KEY).isTest, true);
  assert.equal(markerFor('', 'puppeteer', undefined, KEY).isTest, false, 'the abuser default tooling must not exempt itself');
  /* #1504 AND A KEYED REQUEST IS A TEST EVEN WITH AN ORDINARY USER AGENT AND NO TEST HEADER. Requiring a second header made the
     marking a caller's memory rather than an enforcement point, and on 29 Dec a curl join that sent only the key took founder
     number 64 and counted as a claimed founder. The key is server-side and never in the browser, so possessing it is the proof. */
  assert.equal(markerFor('', 'Mozilla/5.0 (Macintosh) Safari/605', KEY, KEY).isTest, true, 'the key is the proof, not the header');
  assert.deepEqual(markerFor('', 'curl/8.5.0', KEY, KEY), { isTest: true, marker: 'rig', keyed: true }, 'and a keyed curl is labelled rig');
});

test('a real browser with no header is not a test account', () => {
  assert.deepEqual(markerFor(undefined, 'Mozilla/5.0 (iPhone) Safari/604', undefined, KEY), { isTest: false, marker: 'rig', keyed: false });
});

test('the founder number is only ever issued in the join handler, and never to a test join', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  const calls = src.match(/store\.issueFounderNo\(/g) || [];
  assert.equal(calls.length, 1, 'there must be exactly one call site: the join handler');
  assert.match(src, /if \(!isTestJoin\) \{ try \{ const no = await store\.issueFounderNo/, 'the number must stay behind the non-test branch');
});
