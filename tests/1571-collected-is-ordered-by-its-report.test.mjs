/* #1571 the collected count follows the report's sequence, not its value.

   #1047 left GREATEST(collected, $2) in place at both writers. With one writer that means the count can never go down - and it
   has to: refuseCollectCredit rolls back the client's optimistic collect, so the next report is legitimately smaller. But a
   plain assignment is not the fix either: pings are separate HTTP requests and can commit out of order (a retry, the second tab
   the game already handles), so a stale report would then undo a real one. A stale report and a correction are the same input -
   a smaller number - and only the report's own sequence tells them apart.

   The properties: highest sequence wins; the value is whatever that report said, even when it is smaller; an old bundle that
   sends no sequence keeps working rather than freezing its count. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* 1. NEITHER WRITER COMPARES VALUES ANY MORE. */
const arrivals = server.match(/UPDATE arrivals SET collected=[^;]*?;/);
assert.ok(arrivals, 'the arrivals writer exists');
assert.ok(!/GREATEST/.test(arrivals[0]), 'the arrivals count is not a max of values');
assert.match(arrivals[0], /collected_seq<\$3|collected_seq < \$3/, 'it is ordered by the report sequence');
const funnel = server.match(/UPDATE funnel_sessions SET collected=[^']*'/);
assert.ok(funnel, 'the funnel writer exists');
assert.ok(!/GREATEST/.test(funnel[0]), 'the funnel count is not a max of values');
assert.match(funnel[0], /collected_seq < \$3/, 'it is ordered by the report sequence too');

/* 2. A REPORT WITH NO SEQUENCE STILL LANDS, but only where no sequenced report has ever written the row. The first version of
   this assertion pinned `OR $3 = 0` alone - which is a pin on the shim, not on the rule, and it meant the shim could not be
   narrowed without turning the test red. The rule is: an unsequenced report may write a row nothing sequenced has written, and
   may never overwrite one that has. */
assert.match(funnel[0], /OR \(\$3 = 0 AND collected_seq = 0\)/, 'an unsequenced report writes only an unsequenced row');
assert.match(arrivals[0], /OR \(\$3 = 0 AND collected_seq = 0\)/, 'on both writers');

/* 3. THE CLIENT SENDS ONE, and it goes up by one on every ping. */
assert.match(app, /const colseq = \(state\._colSeq = \(state\._colSeq \|\| 0\) \+ 1\)/, 'the ping numbers itself');
assert.match(app, /collected: state\._collected \|\| 0, colseq, (fcm: [^,]+, )?vis: \{/, 'and the count travels with that number (the visibility facts ride between them, so the assertion follows the sequence rather than the whole tail)');
assert.match(server, /mark\('collected', Number\(body\.collected\) \|\| 0, Number\(body\.colseq\) \|\| 0\)/, 'the route hands the sequence to both writers');
assert.match(server, /const mark = \(k, v, sq\) =>/, 'and the helper threads it');

/* 4. THE COLUMN EXISTS ON BOTH TABLES, or the guard compares against nothing on a fresh database. */
assert.match(server, /ALTER TABLE arrivals ADD COLUMN IF NOT EXISTS collected_seq int not null default 0/, 'arrivals');
/* the table has to be named in the assertion, not just the column: the first version matched the arrivals statement and stayed
   green while funnel_sessions had no such column in production, which is how a silent twelve-minute write failure got through. */
assert.match(server, /ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS collected_seq int not null default 0/, 'funnel_sessions has the column, named in its own statement');
const seqAlters = server.match(/ALTER TABLE \w+ ADD COLUMN IF NOT EXISTS collected_seq/g) || [];
assert.equal(seqAlters.length, 2, 'and exactly once per table, so a duplicate on one table cannot hide a missing other: ' + seqAlters.join(' | '));

console.log('1571 collected: ordered by the report, not by the value');
