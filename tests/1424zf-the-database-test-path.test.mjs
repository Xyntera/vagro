/* #1424zf the shape of the database test path, pinned so it cannot quietly disappear.

   The database tests themselves skip without a database, which is right for the deploy gate and wrong as the only evidence: a suite
   where they skipped must not read as a suite where they passed. This pins the three things that make them real - the service in the
   workflow, the env that reaches them, and the refusal when they skip - plus the dev store announcing that it does not enforce. */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const wf = readFileSync(new URL('../.github/workflows/suite.yml', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

assert.ok(existsSync(new URL('./db/accept-position.test.mjs', import.meta.url)), 'the database test exists');
assert.match(wf, /services:\s*\n\s+postgres:/, 'the workflow starts a Postgres service');
assert.match(wf, /TEST_DATABASE_URL: postgres:\/\/postgres:suite@localhost:5432\/suite/, 'and points the tests at it');
assert.match(wf, /node --test tests\/db/, 'the workflow runs the database tests as their own step');
assert.match(wf, /if \[ "\$\{skip:-0\}" != "0" \]; then echo "REFUSING/, 'and fails the job when they skip instead of passing quietly');
assert.match(wf, /timeout-minutes: 15/, 'with room to boot a server, not the ten minutes that were sized for file reads');

/* the dev store still accepts (development has to work) but says so at boot */
assert.match(server, /reason: 'no-database'/, 'the stub names why it accepts everything');
assert.match(server, /movement gate: NOT ENFORCED on this server/, 'and the server says it out loud at boot when there is no database');
assert.match(server, /'!'\.repeat\(78\)/, 'loudly enough that it is not a log line nobody reads');
assert.match(wf, /if \[ "\$rc" != "0" \] \|\| \[ "\$\{pass:-0\}" = "0" \]/, 'and a database step that ran zero tests fails the job rather than passing');

console.log('database test path: a service, an env, a refusal on skip, and a dev store that admits it');
