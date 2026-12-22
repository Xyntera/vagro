/* No direct property read on a caught error, anywhere in the error path.

   WHY THIS IS A LINT TEST AND NOT ANOTHER UNIT TEST. Three times today a guard covered one property and left the next one bare:
   `typeof` on `code` while `String()` read `message`; `typeof` on `message` while `name` was read bare; a reporter that guarded
   `message` while three call sites still read it directly. Each fix was correct and each left the same shape one line over, so a
   test that exercises the places already fixed cannot catch the next one. This one reads the source and fails on the pattern.

   The pattern: an identifier that looks like a caught error, followed by `.` / `?.` / `&&` and then `message`, `name` or `code`.
   The way through is safe-read: `str(err, 'message')` for a value, `describe(err)` for a log line.

   `safe-read.js` is exempt because it is the reader. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const FILES = ['../server.js', '../presence.js', '../request-error.js', '../db-error-code.js'];
const EXEMPT = new Set(['safe-read.js']);

/* caught-error-ish identifiers. `p`, `row`, `body` and friends are deliberately absent: those are parsed shapes, not thrown
   values, and widening this list would make the test fire on ordinary code. */
const IDENTS = 'err|e|error|ex|cause';
const BAD = new RegExp(`\\b(?:${IDENTS})\\s*(?:&&|\\|\\||\\?\\.|\\.)\\s*(?:message|name|code)\\b`);

test('no direct read of message, name or code on a caught error', () => {
  const offenders = [];
  let guarded = 0;
  for (const rel of FILES) {
    const name = rel.replace('../', '');
    if (EXEMPT.has(name)) continue;
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    const lines = src.split('\n');
    let inBlock = false;
    lines.forEach((line, i) => {
      /* comments talk ABOUT the pattern - a header explaining "this used to send err.message" is not a read. Strip block comments
         by tracking their state, then any trailing line comment. */
      let code = line;
      if (inBlock) { const end = code.indexOf('*/'); if (end === -1) return; code = code.slice(end + 2); inBlock = false; }
      const open = code.lastIndexOf('/*');
      if (open !== -1 && code.indexOf('*/', open) === -1) { inBlock = true; code = code.slice(0, open); }
      code = code.replace(/\/\/.*$/, '');
      if (BAD.test(code)) offenders.push(`${name}:${i + 1}: ${line.trim().slice(0, 120)}`);
      if (/\b(?:str|describe)\(\s*(?:err|e|error|ex)\b/.test(code)) guarded++;
    });
  }
  assert.deepEqual(offenders, [], 'every read of an error property goes through safe-read:\n' + offenders.join('\n'));
  assert.ok(guarded >= 10, 'and the guarded reader is actually used, so this test cannot pass by finding nothing: ' + guarded + ' guarded reads');
});

test('the reader itself survives an object that throws on every property', () => {
  const hostile = new Proxy({}, { get() { throw new Error('every property throws'); } });
  const { str, describe } = createRequire(import.meta.url)('../safe-read.js');
  assert.equal(str(hostile, 'message'), '', 'a hostile message reads as empty');
  assert.equal(str(hostile, 'code'), '', 'and so does a hostile code');
  assert.equal(str(null, 'message'), '', 'and nothing reads as nothing');
  assert.equal(describe(hostile), 'an error with nothing readable on it', 'a log line still has something to say');
  assert.equal(describe(new Error('plain')), 'plain', 'and a normal error reads normally');
});

console.log('error path: no direct property read on a caught error, and the reader cannot be made to throw');
