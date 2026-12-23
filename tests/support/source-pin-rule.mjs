/* The one narrow source-pin rule that works, in a module so the lint and its self-test call the SAME function.

   A source pin may name exactly one thing; anything it includes for context is what will change. Syntax cannot tell a fixed pin from
   a good one - two broader rules were prototyped and neither worked - but one narrow shape does: a pin that asserts a literal HTTP
   status inside a `send(res, ...)` call is pinning a number the test does not own. That is the #1449 failure exactly.

   WHAT IT SEES: the whole file, not line by line, so a multi-line `send(res,\n  200,` is caught. WHAT IT DOES NOT SEE: a pin written
   with `src.includes(...)`, or one that asserts a status somewhere other than a `send(` call. Stated rather than implied. */
'use strict';

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/* THE PATTERN MATCHES WHAT A TEST FILE ACTUALLY CONTAINS. A source pin asserts on a **regex literal**, so the text in the file is
   `send\(res, 200,` - with a backslash - and the first version of this rule looked for `send(res,`, which cannot even be a valid
   regex and therefore never appears. It scanned clean on the exact pins it was written to catch. The optional backslash covers both
   the regex-literal form and a plain string form. */
const LITERAL_STATUS_SEND = /send\\?\(res,\s*\d{3}\s*,/;

export function findStatusPins(source) {
  const hits = [];
  /* whole-file scan, then report the surrounding text so a failure is readable */
  const callRe = /assert\.match\(\s*(?:src|server|SERVER)\b[\s\S]{0,400}?\)\s*[,;]/g;
  let m;
  while ((m = callRe.exec(source))) {
    if (LITERAL_STATUS_SEND.test(m[0])) hits.push(m[0].replace(/\s+/g, ' ').slice(0, 180));
  }
  return hits;
}

export function testFilesUnder(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...testFilesUnder(p));
    else if (name.endsWith('.test.mjs')) out.push(p);
  }
  return out;
}

export function scanForStatusPins(dir) {
  const offenders = [];
  for (const file of testFilesUnder(dir)) {
    const src = readFileSync(file, 'utf8');
    /* EXEMPT BY PATH, not by a word in a line: a real pin must not be excludable by appending a comment. */
    if (file.endsWith('1451zh-a-source-pin-may-name-one-thing.test.mjs')) continue;
    for (const hit of findStatusPins(src)) offenders.push(`${file}: ${hit}`);
  }
  return offenders;
}
