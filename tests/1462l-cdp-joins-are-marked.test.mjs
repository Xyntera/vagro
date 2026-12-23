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
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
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

test('the marker has a runnable check, not a sentence', () => {
  /* #1462r a test that pins prose keeps a sentence true after it has stopped being true. This pins a program instead: the query is
     printed by the script itself, so the check exists whether or not anyone remembers it. */
  const out = execFileSync(process.execPath, [new URL('../ops/rig/unmarked-check.mjs', import.meta.url).pathname, '--print-sql'], { encoding: 'utf8' });
  assert.match(out, /test_marker IS NULL/, 'the check asks for unmarked accounts');
  assert.match(out, /HeadlessChrome/, 'and for the user agent that is not a person');
});

test('no driver in the tree calls the helper yet, and that is a number, not a claim', () => {
  /* #1462r the call-site count is falsifiable: when a driver starts calling markTarget, this fails and someone writes down which
     driver it is. The old version of this file pinned the words "NO call sites in this repository", which would have forced the
     comment to keep saying that after it stopped being true. */
  const dir = new URL('../ops/rig/', import.meta.url).pathname;
  const files = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = d + e.name;
      if (e.isDirectory()) walk(p + '/');
      else if (e.name.endsWith('.mjs') && !p.endsWith('lib/cdp.mjs')) files.push(p);
    }
  };
  walk(dir);
  const callers = files.filter((f) => /markTarget\(/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(callers.map((f) => f.slice(dir.length)), [], 'a driver now calls markTarget: name it here and in ops/FUNNEL.md');
});
