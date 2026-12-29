/* #1477g A RIG THAT JOINS WITHOUT A MARKER IS A FAILURE, NOT A DEFAULT.

   `ops/rig/lib/mark.mjs` says it in its own header: a page driven over the devtools protocol sends no headers unless it is told to, and
   on 23 Dec seven such sessions joined production unmarked. Last night I wrote an eighth: `ops/rig/pill-states.mjs` navigated to
   /play and joined with no marking headers, and its eight accounts landed in the real population with `load_tap_source='synthetic'`,
   where `returning-watch` counts unmarked players — the same population the retention baseline is read from. The watch caught it as
   `UNEXPECTED: 8 rows with a load_tap_source outside the three buckets`, which is the instrument doing its job on the instrument.

   The convention lives in one library and every rig calls it; this test is what makes that true for the next rig rather than for the
   rigs that existed when the library was written. A CDP driver is identified by opening a WebSocket to a devtools endpoint, which is
   the only way any of these can drive a page. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

/* THE SWEEP IS ALL OF `ops/`, NOT THE FOLDER THE RIGS HAPPEN TO LIVE IN TODAY. Scoping it to `ops/rig/` would have made the guard
   true for the eight rigs someone named and silent for the ninth written somewhere else, which is the same shape of fix as the bug:
   it stops at the edge of the evidence. A driver is a file that opens a devtools WebSocket, wherever it sits. */
const root = new URL('../ops/', import.meta.url);
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const u = new URL(e.name + (e.isDirectory() ? '/' : ''), d);
  if (e.isDirectory()) return walk(u);
  return /\.(mjs|js|sh)$/.test(e.name) ? [{ name: new URL(e.name, d).pathname.split('/ops/').pop(), src: readFileSync(u, 'utf8') }] : [];
});
const files = walk(root);

test('every rig that drives a page sends the marking headers', () => {
  const drivers = [];
  for (const { name, src } of files) {
    if (!/new WebSocket\(/.test(src)) continue;          // not a CDP driver: it cannot open a page
    drivers.push({ f: name, marks: /markHeaders\(/.test(src) || /markTarget\(/.test(src) });
  }
  assert.ok(drivers.length >= 3, 'the sweep found the drivers it is meant to check, found ' + drivers.length);
  const unmarked = drivers.filter((d) => !d.marks).map((d) => d.f);
  assert.deepEqual(unmarked, [], 'a rig that joins without a marker puts its accounts in the real population: ' + unmarked.join(', '));
});
