/* #1451 A SOURCE PIN MAY NAME EXACTLY ONE THING; ANYTHING IT INCLUDES FOR CONTEXT IS WHAT WILL CHANGE.

   Three pins went red today for the same reason, and none of them was wrong about the thing it cared about:
     - a health-field pin included the field's position in the object, so inserting another field broke it;
     - a prune-timer pin included the `dryRun` expression, which belonged to a different test;
     - a status-counter pin included the literal `200`, which became computed when health learned to answer 503.

   The reviewer prototyped two lint rules and reported honestly that neither works: syntax cannot tell a fixed pin from a good one,
   because the difference is **ownership** — all three pinned something the test did not own. That is a sentence in the tests README,
   not a check.

   ONE NARROW RULE DOES WORK, and this is it: a source pin that asserts on a `send(res, <3-digit literal>, …)` is pinning a status
   code it does not own. It catches the third case exactly, passes the relaxed form, and passes every good pin in the suite.

   A RED HERE MEANS: a new pin asserts a literal HTTP status in a `send(` call. Pin the payload, or the decision that produces the
   status, not the number. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('./', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.test.mjs'));

const offenders = [];
for (const f of files) {
  const src = readFileSync(new URL(f, dir), 'utf8');
  for (const line of src.split('\n')) {
    /* only lines that are themselves a source pin, so prose and real assertions on a live response are untouched */
    if (!/assert\.match\(\s*(src|server|SERVER)\b/.test(line)) continue;
    if (line.includes('lint-fixture')) continue; /* the self-test's own fixtures must contain the shape they detect */
    if (/send\(res,\s*\d{3},/.test(line)) offenders.push(`${f}: ${line.trim().slice(0, 140)}`);
  }
}

assert.deepEqual(offenders, [], 'no source pin may assert a literal status in a send() call:\n' + offenders.join('\n'));

/* the rule is not vacuous: it flags the shape it exists for, and passes the relaxed form that replaced it */
const wouldFlag = (line) => /assert\.match\(\s*(src|server|SERVER)\b/.test(line) && /send\(res,\s*\d{3},/.test(line);
assert.equal(wouldFlag("assert.match(src, /return send(res, 200, { ok: true, rejects,/, 'the status payload must report the counters');"), true, /* lint-fixture */
  'the shape that went red today is caught');
assert.equal(wouldFlag("assert.match(src, /const shared = \\{ rejects,/, 'the status payload must report the counters');"), false,
  'and the relaxed form is not');
assert.equal(wouldFlag("assert.match(src, /return send\\(res, healthStatus\\(db\\), \\{ ok: true,/, 'the healthy path');"), false,
  'nor is a pin on the decision that produces the status');

console.log('a source pin names one thing: ok (' + files.length + ' files scanned)');
