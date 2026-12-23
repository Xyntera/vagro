/* #1451 A SOURCE PIN MAY NAME EXACTLY ONE THING; ANYTHING IT INCLUDES FOR CONTEXT IS WHAT WILL CHANGE.

   Three pins went red on 23 Dec 2026 for the same reason and none was wrong about the thing it cared about: one included a field's
   position in an object, one included another test's expression, one included the literal `200` that became computed. The difference
   between a fixed pin and a good one is **ownership**, and syntax cannot see ownership - two broader rules were prototyped and
   neither worked. `tests/README.md` states the rule as a sentence for that reason.

   THIS FILE IS THE ONE NARROW RULE THAT DOES WORK: no source pin may assert a literal HTTP status inside a `send(res, ...)` call.

   THE RULE LIVES IN tests/support/source-pin-rule.mjs AND THIS TEST CALLS IT, so the lint and its own proof cannot drift apart. The
   scan is whole-file rather than line-by-line and walks every directory under tests/, so a multi-line `send(res,\n  200,` and a pin
   under tests/support/ are both seen. Exemption is by path, not by a word in a line.

   WHAT IT DOES NOT SEE, stated so nobody trusts it for more: a pin written with `src.includes(...)`, or a status asserted anywhere
   other than a `send(` call. */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { findStatusPins, scanForStatusPins, testFilesUnder } from './support/source-pin-rule.mjs';

const here = dirname(fileURLToPath(import.meta.url));

/* PROVEN ON THE REAL PIN, not on a fixture written to satisfy the rule. This is the exact line that was in
   tests/collect-city-mismatch.test.mjs before #865 - a regex literal, so it carries the backslash - and the rule must see it. The
   first version of the rule looked for the unescaped form, which cannot appear in a test file, and scanned clean on this. */
const PRE_865_PIN = "assert.match(src, /return send\\(res, 200, \\{ ok: true, rejects,/, 'the status payload must report the counters');";
assert.equal(findStatusPins(PRE_865_PIN).length, 1, 'the exact pre-#865 pin is caught');
{
  /* and in a scratch tree, written to disk and scanned the way the suite is scanned */
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'pin-'));
  writeFileSync(join(dir, 'a.test.mjs'), PRE_865_PIN + '\n');
  assert.equal(scanForStatusPins(dir).length, 1, 'a scratch tree holding the real pin is not clean');
}

/* the rule catches the shape that went red today, and passes the shapes that replaced it */
assert.equal(findStatusPins("assert.match(src, /return send(res, 200, { ok: true, rejects,/, 'the counters');").length, 1,
  'a pin on a literal status is caught, in the string form too');
assert.equal(findStatusPins("assert.match(src, /return send(res,\n      200, { ok: true,/, 'multi-line');").length, 1,
  'and so is one split across lines');
assert.equal(findStatusPins("assert.match(src, /const shared = \\{ rejects,/, 'the payload');").length, 0,
  'a pin on the payload is not');
assert.equal(findStatusPins("assert.match(src, /return send\\(res, healthStatus\\(db\\), \\{ ok: true,/, 'the decision');").length, 0,
  'nor is a pin on the decision that produces the status');
assert.equal(findStatusPins("assert.ok(/send(res, 200, { ok: true,/.test(src), 'a plain ok');").length, 0,
  'and it does not see a pin written with assert.ok - which is the limit this file states rather than hides');

/* the scan reaches every test file, including subdirectories */
const files = testFilesUnder(here);
assert.ok(files.length > 300, 'the scan walks the whole directory tree: ' + files.length + ' files');
/* the exemption is by PATH: this file's own fixtures would be caught by the rule, and the scan skips the file rather than the lines */
import { readFileSync } from 'node:fs';
assert.ok(findStatusPins(readFileSync(fileURLToPath(import.meta.url), 'utf8')).length >= 1, 'this file contains the shape it detects');
assert.ok(files.some((f) => f.endsWith('1451zh-a-source-pin-may-name-one-thing.test.mjs')), 'and the scan sees this file, then exempts it by path');

/* and nothing in the suite breaks the rule */
const offenders = scanForStatusPins(here);
assert.deepEqual(offenders, [], 'no source pin may assert a literal status in a send() call:\n' + offenders.join('\n'));

console.log('a source pin names one thing: ok (' + files.length + ' files scanned)');
