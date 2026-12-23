/* #1445 A WRAPPER THAT DROPS THE SECOND ARGUMENT IS A SILENT FAILURE.

   `store.pruneQuery` was `(q) => pool.query(q)`. The funnel sweep and the prune only ever sent a statement, so nothing noticed - until
   the daily snapshot sent `INSERT INTO backup_snapshots (day, bytes, gz) VALUES ($1, $2, $3)` and Postgres answered 42P02, "there is
   no parameter $1". `/api/health` reported `dbBackup.failures: 1, lastError: "other"`, which is the correct amount for an
   unauthenticated endpoint to say and no help at all in finding this.

   WHAT THIS PINS: the accessor forwards its parameters, and the dev store answers a parameterised call without throwing. The first is
   the whole defect; the second is what keeps the JSON store usable in development, where a throw would be the same failure again.

   A RED HERE MEANS: the accessor stopped forwarding parameters, or a caller started sending them to something that ignores them. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* the exact shape that broke */
assert.doesNotMatch(src, /pruneQuery: \(q\) => pool\.query\(q\)/, 'the accessor must not drop the parameter list');

/* it forwards them, in both forms */
assert.match(src, /pruneQuery: \(q, params\) => \(params === undefined \? pool\.query\(q\) : pool\.query\(q, params\)\)/,
  'pruneQuery forwards a parameter list when it is given one');

/* the dev store answers the same call shape, or development throws where production works */
assert.match(src, /async pruneQuery\(\) \{ return \{ rows: \[\], rowCount: 0 \}; \}/, 'the json-file store answers pruneQuery');

/* and the snapshot is the caller that needs parameters: its insert must still carry them */
const backup = readFileSync(new URL('../backup.js', import.meta.url), 'utf8');
assert.match(backup, /INSERT INTO \$\{SNAPSHOT_TABLE\} \(day, bytes, gz\) VALUES \(\$1, \$2, \$3\)/, 'the snapshot insert is parameterised');
assert.match(backup, /\[day, bytes, gz\],/, 'and passes its values, so a dropped list is caught here rather than in production');

console.log('the prune query passes its parameters: ok');
