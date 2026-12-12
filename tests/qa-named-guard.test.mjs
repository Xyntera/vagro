/* #448 a QA account that was never marked counts as a person in every surface that filters test_marker, and that is how
   two "people" joined on 2026-12-12 and turned out to be Jason's QA runs. The fix is not a filter - filtering on a name
   would be inventing data. It is a count on the nightly integrity line and on the status payload, so the gap is visible
   the day it happens instead of at the next audit. This test pins all three places. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');

test('the integrity report counts unmarked QA-named players, and only unmarked ones', () => {
  const at = src.indexOf('async integrityReport');
  assert.ok(at > -1, 'integrityReport is gone - update this test');
  const body = src.slice(at, at + 1600);
  assert.match(body, /unmarked_qa_named/, 'the report must carry the count');
  assert.match(body, /test_marker IS NULL AND name ILIKE '%qa%'/, 'the count must be unmarked players whose name says QA');
});

test('an unmarked QA row makes the nightly line say ATTENTION', () => {
  assert.match(src, /const bad = [^;]*unmarked_qa_named/, 'the integrity line must treat an unmarked QA row as something to look at');
});

test('the status payload exposes the same number', () => {
  assert.match(src, /async unmarkedQaNamed\(\)/, 'the cheap count method is missing');
  assert.match(src, /unmarkedQaNamed: store\.unmarkedQaNamed \? await store\.unmarkedQaNamed\(\) : null/, 'the status payload must carry it');
});

test('nothing filters on the name: this is a count, not a person surface', () => {
  const surfaces = src.match(/test_marker IS NULL AND name ILIKE/g) || [];
  assert.equal(surfaces.length, 2, 'the QA name must appear only in the two counts, never in a person query');
});
