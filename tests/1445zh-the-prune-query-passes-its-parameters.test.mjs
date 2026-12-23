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
assert.match(src, /pruneQuery: makeQueryAccessor\(\(q, p\) => pool\.query\(q, p\)\)/,
  'the store builds its accessor from the one shared definition');

/* the dev store answers the same call shape, or development throws where production works */
assert.match(src, /async pruneQuery\(\) \{ return \{ rows: \[\], rowCount: 0 \}; \}/, 'the json-file store answers pruneQuery');

/* and the snapshot is the caller that needs parameters: its insert must still carry them */
const backup = readFileSync(new URL('../backup.js', import.meta.url), 'utf8');
assert.match(backup, /INSERT INTO \$\{SNAPSHOT_TABLE\} \(day, bytes, gz\) VALUES \(\$1, \$2, \$3\)/, 'the snapshot insert is parameterised');
assert.match(backup, /\[day, bytes, gz\],/, 'and passes its values, so a dropped list is caught here rather than in production');

console.log('the prune query passes its parameters: ok');

/* #1446 AND THE TWO THINGS THAT WOULD HAVE MADE THIS FINDABLE IN A MINUTE RATHER THAN AN HOUR.

   First: the accessor is imported, not rebuilt. The earlier version of this file reconstructed `(q, params) => ...` inside itself, so
   it proved the pattern while the shipped expression was guarded only by a text pin - the same shape as every other check today that
   looked at a copy of the thing. There is now one definition, in `query-accessor.js`, and this calls it with the arguments the
   snapshot uses. */

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { dbErrorCode } = require('../db-error-code.js');
const { makeQueryAccessor } = require('../query-accessor.js');

test_the_accessor_forwards_both_arguments();

function test_the_accessor_forwards_both_arguments() {
  const calls = [];
  const fakePool = (...args) => { calls.push(args); return Promise.resolve({ rows: [], rowCount: 1 }); };
  const pruneQuery = makeQueryAccessor(fakePool); /* the shipped function, not a replica */

  pruneQuery('SELECT 1');
  assert.deepEqual(calls[0], ['SELECT 1'], 'a statement with no parameters arrives as one argument');

  pruneQuery('INSERT INTO backup_snapshots (day, bytes, gz) VALUES ($1, $2, $3)', ['2026-12-23', 64, Buffer.from('x')]);
  assert.equal(calls[1].length, 2, 'a parameterised statement arrives with its list');
  assert.deepEqual(calls[1][1], ['2026-12-23', 64, Buffer.from('x')], 'and the values are the ones passed');
}

/* Second: the failure has to be greppable. 42P02 used to be `other` on the wire and the log line printed only the message, so the
   one clue was a word that means "something". A 42 that is not a missing table is now `sql-error`, and every scheduled path's log
   line carries the code. */
assert.equal(dbErrorCode(Object.assign(new Error('there is no parameter $1'), { code: '42P02' })), 'sql-error');
assert.equal(dbErrorCode(Object.assign(new Error('column "x" does not exist'), { code: '42703' })), 'sql-error');
assert.equal(dbErrorCode(Object.assign(new Error('relation "x" does not exist'), { code: '42P01' })), 'no-table', 'the missing-table case keeps its own word');
assert.equal(dbErrorCode(Object.assign(new Error('permission denied'), { code: '42501' })), 'permission', 'and permission beats the class it belongs to');

for (const line of ['funnel sweep rejected', 'funnel sweep failed', 'snapshot failed', 'prune failed']) {
  const found = src.split('\n').find((l) => l.includes(line));
  assert.ok(found && /str\((e|err), 'code'\)/.test(found), `the log line for "${line}" carries the SQLSTATE`);
}

console.log('the prune query passes its parameters: ok');
