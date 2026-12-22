/* Boot must not inherit the request time bound.

   WHY. The pool's statement_timeout protects REQUEST queries. The schema runs at boot, and the realistic failure there is a LOCK
   WAIT - an ACCESS EXCLUSIVE lock on `players` held by a query from the outgoing dyno during a rolling restart, which is exactly when
   boot runs. With the bound applied, a slow boot becomes a failed release: the process exits and the deploy dies. A request-level
   protection that can kill a deploy is not a protection.

   HOW THIS READS IT: it finds the two option objects initPostgres actually constructs - the boot client and the request pool - and
   evaluates those literals with a fake `process`, so the assertion is on the values the server would use rather than on the presence
   of a string. Evaluating the whole function was the first attempt and it needs half the module's constants; this checks the two
   things that matter without pretending to boot a database. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const start = server.indexOf('async function initPostgres(');
const body = server.slice(start, server.indexOf("kind: 'postgres',", start));

/* the two option literals, read with a non-greedy match rather than a hand-rolled brace scan: tests/1400 forbids new brace
   matchers in tests/, and it is right to - the shared helper exists so nobody writes a fourth one. Neither literal contains a
   `});` inside it, so the first one closes the object. */
const literalAfter = (re) => {
  const m = re.exec(body);
  assert.ok(m, 'the server constructs ' + re);
  return new Function('process', 'databaseUrl', 'ssl', 'return ({' + m[1] + '});')({ env: { PGSSL: 'false' } }, 'postgres://stub', false);
};

const boot = literalAfter(/new Client\(\{([\s\S]*?)\}\);/);
const pool = literalAfter(/pool = new Pool\(\{([\s\S]*?)\}\);/);

assert.ok(!('statement_timeout' in boot), 'the boot client has NO statement_timeout: a lock wait must be allowed to finish');
assert.ok(!('query_timeout' in boot), 'and no client-side query timeout either, for the same reason');
/* the other half of the same idea: no STATEMENT bound, but a CONNECT bound. pg's default is no connect timeout, so an unreachable
   host leaves boot.connect() pending for as long as the socket lives - the dyno neither starts nor exits and Heroku reports
   nothing. The first version of this change claimed this option in its PR body and did not have it, which is why the assertion is
   on the option itself and not on a sentence about it. */
assert.equal(boot.connectionTimeoutMillis, 5000, 'the boot client DOES bound the connect: a dead host must fail loudly, not hang');
assert.equal(pool.statement_timeout, 5000, 'the request pool has the server-side bound');
assert.equal(pool.query_timeout, 5000, 'and the client-side one, for a connection that never answers');
assert.equal(pool.max, 5, 'and the pool size is unchanged');
/* the pool carries the connect bound too: the boot client is not the only place a connection is opened, and the hot path is where
   an unbounded connect turns into a request that never answers - and into a presence scan that never settles */
assert.equal(pool.connectionTimeoutMillis, 5000, 'the request pool bounds the connect as well');

console.log(`boot: client without a statement bound but with a ${boot.connectionTimeoutMillis} ms connect bound, pool with ${pool.statement_timeout}/${pool.query_timeout} ms`);
