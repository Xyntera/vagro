/* #1477g A DRIVER THAT JOINS WITHOUT A MARKER IS A FAILURE, NOT A DEFAULT.

   `ops/rig/lib/mark.mjs` says it in its own header: a page driven over the devtools protocol sends no headers unless it is told to,
   and on 23 Dec seven such sessions joined production unmarked. On 29 Dec I wrote an eighth: `ops/rig/pill-states.mjs` navigated to
   /play and joined with no marking headers, and its eight accounts landed in the real population with `load_tap_source='synthetic'`,
   where `returning-watch` counts unmarked players - the same population the retention baseline is read from.

   TWO THINGS THIS TEST GOT WRONG AND NOW DOES NOT:

   1. SCOPE. It swept `ops/rig/*.mjs`, so it was true for the rigs that exist and silent for a driver written anywhere else under
      `ops/`. It now walks all of `ops/`.
   2. SPELLING. It looked for the literal `new WebSocket(`, which is one way to spell a devtools connection. A driver written as
      `new globalThis['WebSocket'](url)` reached the join route and stayed green - the check was reading a spelling, not the thing.
      It now matches any use of the connection primitive or of a driver library (puppeteer, playwright, the `ws` package,
      chrome-remote-interface), and it requires the marking call to be WIRED IN, not merely imported: a file that imports
      `markHeaders` and never passes it to a headers setter is exactly the defect this test exists for.

   WHAT A STATIC CHECK CANNOT SEE, said here so nobody reads a green run as a guarantee: a driver can call the marking library and
   drop the result, and a shell script can drive Chrome through a path none of these patterns name. That is why the join route itself
   refuses an unmarked automation join (#1479): the file check is the early warning, the wire is the door. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../ops/', import.meta.url);
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const u = new URL(e.name + (e.isDirectory() ? '/' : ''), d);
  if (e.isDirectory()) return walk(u);
  return /\.(mjs|js|sh)$/.test(e.name) ? [{ name: new URL(e.name, d).pathname.split('/ops/').pop(), src: readFileSync(u, 'utf8') }] : [];
});
const files = walk(root);

/* any way to open a devtools connection, or a library that opens one for you */
/* the library forms are matched as imports, not as words: the first version of this line matched the word "puppeteer" in a comment
   inside ops/deploy/deploy-pr.sh and reported a shell script as an unmarked driver. A guard that fires on prose gets switched off. */
const PRIMITIVE = /\bWebSocket\b|require\(\s*['"](?:ws|puppeteer|puppeteer-core|playwright|chrome-remote-interface)['"]\s*\)|from\s+['"](?:ws|puppeteer|puppeteer-core|playwright|chrome-remote-interface)['"]/;
/* the marking call, with the import line removed so importing it does not count as calling it */
const imported = (src) => src.split('\n').filter((l) => !/^\s*import\s/.test(l) && !/require\(.*lib\/mark\.mjs/.test(l)).join('\n');
const CALLS_MARK = /\bmarkHeaders\s*\(|\bmarkTarget\s*\(/;
/* and it has to be wired into something that sends it: the CDP header setter, the page header setter, or the cdp wrapper */
const WIRED = /setExtraHTTPHeaders|markTarget\s*\(/;

test('every driver under ops/ that opens a connection marks its account and wires the mark in', () => {
  const drivers = [];
  for (const { name, src } of files) {
    if (!PRIMITIVE.test(src)) continue;
    const body = imported(src);
    drivers.push({ f: name, calls: CALLS_MARK.test(body), wired: WIRED.test(body) });
  }
  assert.ok(drivers.length >= 3, 'the sweep found the drivers it is meant to check, found ' + drivers.length);
  const unmarked = drivers.filter((d) => !d.calls || !d.wired).map((d) => d.f + (d.calls ? ' (marks but never sends it)' : ' (no marking call)'));
  assert.deepEqual(unmarked, [], 'a driver that joins without a marker puts its accounts in the real population: ' + unmarked.join(', '));
});
