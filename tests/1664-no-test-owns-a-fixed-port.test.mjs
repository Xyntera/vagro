/* #1664 A TEST THAT OWNS A FIXED PORT IS A TEST THAT CAN TALK TO SOMEONE ELSE'S SERVER.

   node --test runs files concurrently. Five route-test files started their servers on ports typed into the file - 8957, 8958, 8961,
   8962, 8963, 8964, 8965, 8966, 8967, 8968, 8969, 8970, 8971, 8972, 8973 - and TWO of them used 8963: social-api and social-voice.
   Whichever started second either failed to listen or, worse, passed while asserting against the other file's server.

   The pid-port sweep fixed the files that DERIVED a port from the process id. This is the same fault with the derivation removed
   entirely, and the fix is the same one the shared server helper already uses: ask the kernel (tests/support/port.mjs).

   This test is the rule rather than the five fixes: no test file may type a port number into a server start. It is deliberately
   narrow - a four-digit port handed to a spawn/mk/start, or a PORT env of four digits - because a false positive here would be a
   test that is allowed to be wrong. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = fileURLToPath(new URL('.', import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith('.test.mjs'));

/* THE TWO FILES STILL ON A TYPED PORT. They are named here rather than quietly skipped, so the list can only shrink: a NEW file
   that types a port fails this test, and so does either of these the moment it is converted (delete its line). */
const KNOWN = new Set(); /* #1664 empty: every file that started a server on a typed port now asks the kernel */

const offences = [];
for (const f of files) {
  if (KNOWN.has(f)) continue;
  const src = readFileSync(path.join(dir, f), 'utf8');
  src.split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; /* prose may quote the numbers it is about */
    /* two shapes only: a four-digit port handed to a server start, and a four-digit PORT in an env. A URL in a string or a regex is
       not this test's business - `localhost:5432` in a database assertion is not a server this file starts. */
    const typed = /(?:^|[^\w.])(?:mk|start|spawnServer|serve|boot)\s*\(\s*(\d{4})\s*,/.exec(line)
      || /PORT:\s*'(\d{4})'/.exec(line);
    if (typed) offences.push(f + ':' + (i + 1) + ' ' + line.trim().slice(0, 120));
  });
}

test('no test file starts a server on a port typed into the file', () => {
  assert.deepEqual(offences, [], 'use tests/support/port.mjs freePort() instead:\n' + offences.join('\n'));
});

test('the list of files still on a typed port is the list that exists', () => {
  /* the other half of a known-debt list: a name that no longer offends has to come off it, or the list stops meaning anything */
  for (const f of KNOWN) {
    const src = readFileSync(path.join(dir, f), 'utf8');
    const still = src.split('\n').some((line) => !/^\s*(\/\/|\*|\/\*)/.test(line) && (/(?:^|[^\w.])(?:mk|start|spawnServer|serve|boot)\s*\(\s*\d{4}\s*,/.test(line) || /PORT:\s*'\d{4}'/.test(line)));
    assert.ok(still, f + ' no longer types a port: delete it from KNOWN');
  }
});
