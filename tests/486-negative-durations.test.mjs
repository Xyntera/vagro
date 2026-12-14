/* One rule about a negative duration, at every door it can arrive through.

   Main, 3:14am: "funnelMark guards with !Number.isFinite(n) || n < 0 ... But the ping calls funnelMark and then
   markProgressClock with the same number, and markProgressClock is Math.round(Number(ms) || 0) with no sign check -
   Number(-5) || 0 is -5, so a negative lands in players.progress.firstMoveMs while the column beside it refused it.
   Same check in both, or the guard is a rule about one door."

   And the check that would have caught it had never been exercised: both writers refuse a negative, so the query always
   returns 0 rows, and 0 rows from a query that has never returned anything is indistinguishable from a broken query. The
   doc now carries the same predicates over literal rows, one negative and one clean. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');
const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const code = strip(server);

/* 1. both stores refuse a negative duration in the profile field, not only in the funnel column */
const pg = code.slice(code.indexOf('async markProgressClock(id, key, ms) {'));
const pgBody = pg.slice(0, pg.indexOf('\n    },'));
assert.match(pgBody, /const n = Math\.round\(Number\(ms\)\);/, 'the Postgres writer reads the value once');
assert.match(pgBody, /if \(!Number\.isFinite\(n\) \|\| n < 0\) return;/, 'and refuses it before the write');
assert.ok(!/Math\.round\(Number\(ms\) \|\| 0\)/.test(code), 'the `|| 0` that let -5 through is gone from both stores');
const devAt = code.indexOf('async markProgressClock(id, key, ms) { const n = Math.round(Number(ms));');
assert.ok(devAt > 0, 'the development store takes the same value');
assert.match(code.slice(devAt, devAt + 200), /if \(!Number\.isFinite\(n\) \|\| n < 0\) return;/, 'and refuses it the same way');

/* 2. the ping does not hand either store a negative in the first place */
for (const k of ['firstMoveMs', 'firstCollectMs', 'firstStampMs']) {
  assert.match(code, new RegExp('if \\(Number\\.isFinite\\(body\\.first\\.' + k + '\\) && body\\.first\\.' + k + ' >= 0\\)'),
    k + ' is only written when it is a duration that could have happened');
}

/* 2b. a refused value is acked as refused (#487): a silent drop would make the client re-send it on every ping for the
   life of the page. Unreachable today, because the client's clocks are monotonic, which is why it is a note rather than work */
for (const k of ['firstMoveMs', 'firstCollectMs', 'firstStampMs']) {
  assert.match(code, new RegExp('if \\(Number\\.isFinite\\(body\\.first\\.' + k + '\\) && body\\.first\\.' + k + ' < 0\\) firstGot\\.push\\(' + "'" + k + "'" + '\\)'),
    k + ' is acked as refused rather than dropped in silence');
}

/* 3. the funnel writer keeps its own guard: the rule is about the value, not about one caller */
assert.match(code, /const n = Math\.round\(Number\(val\)\);\n      if \(!Number\.isFinite\(n\) \|\| n < 0\) return;/, 'funnelMark still refuses a negative');

/* 4. the doc stops calling the copied keys wall-clock, and the query is exercised rather than assumed */
assert.match(doc, /`players\.progress\.firstMoveMs`,\s*\n`firstCollectMs` and `firstStampMs` hold the \*\*same monotonic durations\*\*/, 'the three copied keys are classified as durations');
assert.match(doc, /`progress\.moved` is a date; `progress\.firstMoveMs` is a duration\./, 'and the difference is said in one line');
assert.match(doc, /WITH sample\(tbl, session_id, first_move_ms/, 'the check runs over literal rows');
assert.match(doc, /'jumped', -5::int/, 'including a negative one');
assert.match(doc, /'clean',  1200::int/, 'and a clean one');
assert.match(doc, /expected: exactly one row, session_id = 'jumped'/, 'with the answer it must give');
console.log('negative durations: ok');
