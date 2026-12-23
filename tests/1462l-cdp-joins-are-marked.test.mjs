/* #1462L A CDP-driven session must join marked.

   On 23 Dec seven HeadlessChrome players joined production from this sandbox between 12:44 and 13:01 UTC - a voice test, two
   in-world render runs and a probe - every one with test_marker IS NULL, so `test_marker IS NULL` counted them as people. The
   documented human CTE drops them by user agent; the cohort query does not. The driver is the missing link: a page driven over
   the devtools protocol sends no headers unless it is told to.

   WHAT THIS CANNOT SEE: whether a given driver actually calls markTarget - it pins that the helper exists, that it refuses without
   a rig key, and that it sets the same headers the other rigs send. The row is the proof; the check after a run is "does this
   account have test_marker set". */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const cdp = readFileSync(new URL('../ops/rig/lib/cdp.mjs', import.meta.url), 'utf8');
const mark = readFileSync(new URL('../ops/rig/lib/mark.mjs', import.meta.url), 'utf8');
const funnel = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');

test('the CDP helper sends the same marking headers every other rig sends', () => {
  assert.match(cdp, /import \{ markHeaders \} from '\.\/mark\.mjs'/, 'it reuses the one marking implementation');
  assert.match(cdp, /Network\.setExtraHTTPHeaders/, 'and applies them to the page before it navigates');
  assert.match(cdp, /markHeaders\(tag\)/, 'through the function that throws rather than joining unmarked');
});

test('a driver that does not name itself cannot use it', () => {
  assert.equal(/markHeaders\(tag\)/.test(cdp), true);
  assert.match(mark, /throw new Error\('markHeaders: a rig must name itself/, 'the tag is required at the source');
  assert.match(mark, /no rig key at /, 'and a missing key is a refusal, not an unmarked join');
});

test('the funnel file records why the marker was not enough on its own', () => {
  assert.match(funnel, /seven players joined production from this\s+sandbox/, 'the incident is written where the numbers are read');
  assert.match(funnel, /the cohort filter is only as good as the marker/, 'and so is the lesson');
});

test('the rig usage notes point a CDP driver at the helper', () => {
  assert.match(mark, /A CDP DRIVER IS A RIG/, 'mark.mjs says so where the rigs read it');
});

test('the helper says it has no callers, and names the check that catches a driver that forgets', () => {
  /* #1462p "there is no path that joins unmarked" was the claim that had to go: the helper is imported by nobody in this
     repository, and the drivers that joined unmarked live outside it. */
  assert.match(cdp, /NO call sites in this repository/, 'the file says what it cannot do');
  assert.match(cdp, /must be 0 after a run/, 'and names the after-the-fact check');
  assert.match(funnel, /still depends on each driver remembering/, 'and the funnel file says the same');
});
