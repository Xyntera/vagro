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

test('the count is cached: /api/health is fetched by every browser on startup', () => {
  /* an unanchored ILIKE has no index to use, so a scan on that path would be paid by players to answer a question that
     only changes when someone creates a QA account */
  assert.match(src, /let qaNamedCache = \{ at: 0, n: null \}/, 'the cache declaration is missing');
  assert.match(src, /qaNamedCache\.n !== null && now - qaNamedCache\.at < 10 \* 60 \* 1000/, 'the cached value must be reused inside its window');
});

test('#1424zf the integrity report counts duplicate handles, because #242 assumes an index this repo does not create', () => {
  const at = src.indexOf('async integrityReport');
  assert.ok(at > -1, 'integrityReport is gone - update this test');
  const body = src.slice(at, at + 2400);
  assert.match(body, /duplicate_handles/, 'the report must carry the count');
  assert.match(body, /GROUP BY handle HAVING count\(\*\) > 1/, 'and it must be a group-by count of handles that repeat');
  assert.match(src, /const bad = [^;]*duplicate_handles/, 'a duplicate handle is something to look at, not a number to bury in an ok line');
});
