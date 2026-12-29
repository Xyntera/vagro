/* #1441 THE SWEEP FAILED FOR TEN DAYS AND SAID NOTHING.

   `funnelSweep`'s own catch was empty and the hourly timer's `.catch(() => {})` was emptier, so a ReferenceError thrown every hour
   produced no line anywhere. The cause is fixed in #852; this pins the part that let it hide.

   WHY A HEALTH FIELD AND NOT ONLY A LOG LINE: this Heroku app has no log drain - `log-session` answers null - so a `console.error`
   in production goes nowhere anyone can read it. `console.error` stays for anyone tailing dyno logs, and the outcome also goes on
   /api/health beside `db_tls`, in the same shape the DM purge already uses: runs, failures, last ok, last error code (a code from
   the fixed vocabulary, never a driver message).

   A RED HERE MEANS: a failing sweep went quiet again. Look at the timer's catch and funnelSweep's catch - both must record the
   failure and log it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* the exact silent shape that ran for ten days */
assert.doesNotMatch(src, /funnelSweep\(\)\.catch\(\(\)\s*=>\s*\{\s*\}\)/, 'the hourly timer must not swallow the sweep\'s rejection');

/* the timer records a rejection as a failure, and logs it */
assert.match(src, /funnelSweep\(\)\.catch\(\(err\)\s*=>\s*\{[^}]*sweepState\.failures\+\+[^}]*sweepState\.lastError\s*=\s*dbErrorCode\(err\)[^}]*console\.error\('funnel sweep rejected:'/,
  'the timer catch records the failure and logs it');

/* the sweep's own catch does the same - a rollback is not a report */
assert.match(src, /catch \(err\) \{ sweepState\.failures\+\+; sweepState\.lastError = dbErrorCode\(err\); console\.error\('funnel sweep failed[^']*', str\(err, 'code'\)[^,]*, describe\(err\)\);/,
  'funnelSweep records the failure and logs it, with the SQLSTATE (#1446)');

/* a run that succeeds says so, so "no failures" and "never ran" are different states */
assert.match(src, /sweepState\.runs\+\+; sweepState\.lastOkAt = new Date\(\)\.toISOString\(\);/, 'a completed sweep stamps itself');

/* the state starts with every field present, so health never has to omit one */
assert.match(src, /const sweepState = \{ runs: 0, failures: 0, lastOkAt: null, lastError: null \};/, 'sweepState carries all four fields from boot');

/* and it is on /api/health, which is the only readable surface this app has */
/* #1519 the surface reads the sweep through durablePath now: the process counter is still the attempt side, and the store row is the
   last success that survives a restart. The property is unchanged - /api/health carries the sweep outcome - so the assertion follows
   the writer rather than the name. */
assert.match(src, /db_tls: tlsMode\(process\.env\),[^}]*dbSweep: await durablePath\('sweep', sweepState\),/, '/api/health carries the sweep outcome'); /* #1441 not the exact text: another field between them is not a regression, and a pin on ordering breaks on a legitimate change */

console.log('a failing sweep is visible: ok');
