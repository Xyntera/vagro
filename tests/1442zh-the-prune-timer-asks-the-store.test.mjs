/* #1442 THE PRUNE TIMER CANNOT SEE `pool` EITHER.

   #1424zh put the retention sweep on a 24-hour timer inside `main()`, and handed `pruneOnce` a query function written as
   `(q) => pool.query(q)`. `pool` is declared inside `initPostgres()`, so `main()` cannot see it: every run of the prune would throw
   a ReferenceError, land in its own catch, and delete nothing. This is the same defect #852 fixed for the funnel sweep, in the
   other scheduled path - found because the scope walk in tests/1440zh looks at every top-level function and named `main uses pool`.

   WHAT THIS PINS, in order of how much it would hurt to lose:
     - the prune timer asks the store for its query function, never a module-scope name;
     - a failed run is counted and coded, and a completed run stamps itself, so "never ran" and "ran clean" are different states;
     - /api/health carries that state, because this app has no log drain to read the console line from.

   A RED HERE MEANS: the prune timer went back to a name it cannot see, or went quiet. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* the exact expression that threw */
assert.doesNotMatch(src, /pruneOnce\(\{ query: \(q\) => pool\.query\(q\)/, 'the prune timer must not read a module-scope `pool`');

/* it asks the store instead */
assert.match(src, /await pruneOnce\(\{ query: store\.pruneQuery, dryRun: /, 'the prune timer hands pruneOnce the store\'s query function'); /* #1443 the dryRun expression is the snapshot's business; what this pins is where the query comes from */

/* a run that succeeds and a run that fails are both recorded */
assert.match(src, /pruneState\.runs\+\+; pruneState\.lastOkAt = new Date\(\)\.toISOString\(\);/, 'a completed prune stamps itself');
assert.match(src, /pruneState\.failures\+\+; pruneState\.lastError = dbErrorCode\(e\);/, 'a failed prune is counted and coded');

/* every field present from boot, so health never omits one */
assert.match(src, /const pruneState = \{ runs: 0, failures: 0, lastOkAt: null, lastError: null[,}]/, 'pruneState carries the four fields from boot, and may carry more (#1443 added degraded)');

/* and it is readable, which a console line on this app is not */
/* #1519 the surface reads the prune through durablePath: the process counter is the attempt side, the store row is the last success
   that survives a restart. The property is unchanged, so the assertion follows the writer. */
assert.match(src, /db_tls: tlsMode\(process\.env\),[^}]*dbPrune: await durablePath\('prune', pruneState\),/, '/api/health carries the prune outcome'); /* #1441 the field is what matters, not where it sits in the object */

/* the dev store answers the same call, or the dry run throws on the JSON store instead of reporting zero */
assert.match(src, /async pruneQuery\(\) \{ return \{ rows: \[\], rowCount: 0 \}; \}/, 'the json-file store answers pruneQuery');

console.log('the prune timer asks the store: ok');
