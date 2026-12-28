/* #1462au the founder counter a player reads counts people, not accounts.

   On 28 Dec the production table held 128 unmarked players with a founder number and 14 marked rig/QA accounts holding one as
   well, so the counter read 142 where 128 people had claimed one. A rig that joins unmarked keeps its number even after the
   marker lands, because `setTestMarker` only clears the number at the moment it is set - and a marked account is not a founder.

   This pins the filter on the three reads that reach a player: the claimed count, the highest number, and the season board. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

const reads = {
  founderIssued: /async founderIssued\(\)[^;]*FROM players WHERE founder_no IS NOT NULL AND test_marker IS NULL/,
  founderHighest: /async founderHighest\(\)[^;]*FROM players WHERE founder_no IS NOT NULL AND test_marker IS NULL/,
  founderRows: /async founderRows\(\)[^;]*founder_no <= 1000 AND test_marker IS NULL/,
};

for (const [name, re] of Object.entries(reads)) {
  assert.match(server, re, name + ' counts only unmarked players');
}

assert.ok(!/async founderIssued\(\)[^;]*FROM players WHERE founder_no IS NOT NULL';/.test(server),
  'the claimed count does not read every founder_no regardless of who holds it');

console.log('1462au founders: the counter and the board exclude marked accounts');
