/* #1462x A DRIVER RUN THAT FORGOT THE MARKER FAILS THE RUN, not the watch an hour later.

   `ops/rig/lib/cdp.mjs` gives a CDP driver the marking headers, but nothing makes a driver import it - and between 12:44 and 15:01
   today eleven unmarked players joined production from ad-hoc drivers in /tmp, each one cleaned up by hand after the fact. "The
   marker depends on the driver remembering" is true and unfixable; "the run fails if the marker did not get set" is enforceable
   with the check that already exists.

     DATABASE_URL=... node ops/rig/run.mjs <driver.mjs> [args...]

   Runs the driver, then runs unmarked-check.mjs. Non-zero if the driver failed, if the check found an unmarked headless account, or
   if the check could not run at all - a check that did not run and a check that passed look identical otherwise, which is the same
   shape as a gate whose failing-file list was blank. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const [driver, ...args] = process.argv.slice(2);

if (!driver) {
  console.error('run: usage: node ops/rig/run.mjs <driver.mjs> [args...]');
  process.exit(2);
}

/* #1462ac THE WINDOW IS THE RUN'S DURATION, measured on one clock. The check turns it into a database-side now() bound, so a
   sandbox clock that is slow cannot exclude this run's rows and pass. */
const startedAt = Date.now();
const env = { ...process.env };
/* #1462z A DRIVER THAT HANGS MUST NOT HANG THE WRAPPER SILENTLY: no timeout is a failure nobody can attribute. */
const DRIVER_TIMEOUT_MS = Number(process.env.RIG_DRIVER_TIMEOUT_MS || 900000);
const drive = spawnSync(process.execPath, [driver, ...args], { stdio: 'inherit', env, timeout: DRIVER_TIMEOUT_MS });
if (drive.error && drive.error.code === 'ETIMEDOUT') {
  console.error('run: the driver did not finish within ' + DRIVER_TIMEOUT_MS + 'ms and was killed; the marker check still runs, because a browser it left open may have joined');
}
const driverCode = drive.status === null ? 1 : drive.status;

/* #1462z AND A SHORT SETTLE FIRST: a driver can exit while the browser it started is still joining, and a check at the instant of
   exit would pass for the rows that had not landed yet. 3 s is a settle, not a guarantee - the run id in the message is what makes
   a late row attributable. */
spawnSync(process.execPath, ['-e', 'setTimeout(()=>{}, 3000)'], { env });
env.RUN_MS = String(Date.now() - startedAt);
const check = spawnSync(process.execPath, [join(here, 'unmarked-check.mjs')], { encoding: 'utf8', env });
const checkOut = String(check.stdout || '') + String(check.stderr || '');
process.stderr.write(checkOut);

if (check.status !== 0) {
  console.error('run: THE MARKER CHECK DID NOT PASS (exit ' + check.status + '). A driver that joins without markTarget leaves a row the funnel counts as a person; this run is a failure, not a cleanup task.');
  process.exit(check.status === 2 ? 3 : 1);
}
if (driverCode !== 0) { console.error('run: the driver exited ' + driverCode); process.exit(driverCode); }
console.log('run: driver ok, marker check ok');
