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

const drive = spawnSync(process.execPath, [driver, ...args], { stdio: 'inherit', env: process.env });
const driverCode = drive.status === null ? 1 : drive.status;

const check = spawnSync(process.execPath, [join(here, 'unmarked-check.mjs')], { encoding: 'utf8', env: process.env });
const checkOut = String(check.stdout || '') + String(check.stderr || '');
process.stderr.write(checkOut);

if (check.status !== 0) {
  console.error('run: THE MARKER CHECK DID NOT PASS (exit ' + check.status + '). A driver that joins without markTarget leaves a row the funnel counts as a person; this run is a failure, not a cleanup task.');
  process.exit(check.status === 2 ? 3 : 1);
}
if (driverCode !== 0) { console.error('run: the driver exited ' + driverCode); process.exit(driverCode); }
console.log('run: driver ok, marker check ok');
