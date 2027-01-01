/* #1585 A CHECK-RUN THAT CANNOT START WILL NEVER CARRY THE ANNOTATION.

   On 1 Jan the merge script waited more than three minutes, twice, on one `curl` with no clock, for the annotations of a head whose
   check-run was stuck in_progress because Actions could not start. The wait looked like a hang and cost the run. Two rules come out
   of it, and this pins both:

   1. EVERY NETWORK CALL IN THE DECISION HAS A DEADLINE. A read that misses it is a read that failed, which the next block already
      knows how to handle.
   2. WHEN THE HEAD'S CHECK-RUN HAS NO ANNOTATION BECAUSE IT NEVER STARTED, THE BLOCK IS LOOKED FOR ON THE ACCOUNT - the same
      annotation on the repo's recent completed runs - and the evidence is named (run and check-run) so the claim is auditable. If it
      is not found, the script still refuses: this widens where the proof may come from, it does not lower what counts as proof. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const s = readFileSync(new URL('../ops/deploy/merge-pr.sh', import.meta.url), 'utf8');

assert.match(s, /ANN=\$\(curl -sf --max-time 10 -H "\$AH" "\$API\/check-runs\/\$RUN_ID\/annotations"\)/,
  'the head annotation read has a deadline');
const curls = s.match(/curl [^\n]*/g) || [];
const noClock = curls.filter(c => !/--max-time/.test(c) && !/^\s*curl -s --max-time/.test(c));
assert.equal(noClock.length, 0, 'no curl in the merge decision is allowed to wait forever: ' + noClock.join(' | '));

assert.match(s, /#1585 A CHECK-RUN THAT CANNOT START WILL NEVER CARRY THE ANNOTATION ITSELF/, 'the fallback says why it exists');
assert.match(s, /BILLING_FROM="run \$RID check-run \$CID"/, 'the evidence is named, so the claim can be audited');
assert.match(s, /if printf '%s' "\$A" \| grep -qi 'payments have failed\\\|spending limit'; then BILLING=1; BILLING_FROM=/, 'and only the billing annotation opens it');
assert.match(s, /no recent run carries the billing annotation either, so neither CI being broken nor CI being fixed is proven\. Refusing --no-ci/,
  'with no evidence anywhere it still refuses');

/* the fallback has to be reached BEFORE the refusal, or it is decoration */
const fb = s.indexOf('RECENT=$(curl -s --max-time 10');
const refuse = s.indexOf('no recent run carries the billing annotation either');
assert.ok(fb > 0 && refuse > fb, 'the account-side search runs before the refusal');

console.log('1585 ci proof without annotation: ok');
