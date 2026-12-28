/* #1469 A STORE WRITE THAT FAILS ON PURPOSE, for the one failure no client-side probe can produce.

   The collect's pickup mark is written by the server, so failing the network between the browser and the server never reaches it.
   This preload is loaded into the local server the test spawns (`--import`), and it refuses exactly one disk write: the first one
   whose content carries a `"pickup"` key, which is the json-file store persisting the mark. Everything after that write goes
   through untouched, so the rest of the collect (the payout, the player write) runs as normal and the test measures the failure
   rather than a dead server.

   WHY THE MARKER LINE: a patch that does not bite proves nothing, and a silent patch is indistinguishable from a code path that
   never ran. `REFUSE-PICKUP-SAVE-ARMED` says the preload loaded; `REFUSE-PICKUP-SAVE` says the refusal actually happened. The test
   asserts both before it judges anything about the collect.

   This module never ships: it lives under tests/ and is only ever loaded by a child process the test starts. */
import fs from 'node:fs';

const realWriteFileSync = fs.writeFileSync;
let bites = 0;

fs.writeFileSync = function writeFileSync(file, data, ...rest) {
  if (typeof data === 'string' && data.includes('"pickup"') && bites === 0) {
    bites++;
    process.stderr.write('REFUSE-PICKUP-SAVE ' + String(file) + '\n');
    const e = new Error('EACCES: permission denied, open (refused by the test, not by the disk)');
    e.code = 'EACCES';
    throw e;
  }
  return realWriteFileSync.call(fs, file, data, ...rest);
};

process.stderr.write('REFUSE-PICKUP-SAVE-ARMED\n');
