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
assert.match(wf, /if \[ "\$skipped" != "0" \]; then echo "REFUSING/, 'and fails the job when they skip instead of passing quietly');
assert.match(wf, /timeout-minutes: 15/, 'with room to boot a server, not the ten minutes that were sized for file reads');

/* #1510 THE DEV STORE RUNS THE MOVEMENT GATE, so the old pins here - "the stub names why it accepts everything" and the boot banner
   saying the gate is not enforced - described a stub that no longer exists. What matters now is the opposite: the dev store implements
   the gate, and the file that drives it against a real database still exists. */
assert.match(server, /async acceptPosition\(id, city, x, z, maxSpeed, opts\) \{/, 'the dev store implements acceptPosition rather than accepting everything');
assert.match(server, /'wrong-city' : 'city-change'/, 'and it refuses a city change, which is the teleport the ping now earns');
assert.ok(!/movement gate: NOT ENFORCED on this server/.test(server), 'and the boot no longer claims the gate is not enforced, because it is');
/* #1424zg the step now counts the files it is about to run and refuses when fewer ran: a step that ran nothing must not look like
   a step that passed, which is how the first version of it was red for the wrong reason. */
assert.match(wf, /want=\$\(echo "\$files" \| wc -l\)/, 'the step counts the files it will run');
assert.match(wf, /if \[ "\$ran" != "\$want" \]/, 'and refuses when fewer files ran than exist');
assert.match(wf, /ran=\$ran of \$want file\(s\)/, 'and says how many it ran on the way out');
/* #1424zf one file at a time, streamed, with a clock on each: three servers booting against one database at once contend for the
   same table locks, and a step that prints nothing until node exits cannot be diagnosed after it is killed. */
assert.match(wf, /for f in \$files; do/, 'the step runs the files one at a time');
assert.match(wf, /timeout 240 node --test "\$f" 2>&1 \| tee/, 'each file has its own clock and its output is streamed');
assert.match(wf, /ran=\$ran of \$want/, 'and the count is the files that ran, not the last summary line printed');

console.log('database test path: a service, an env, a refusal on skip, and a dev store that admits it');
