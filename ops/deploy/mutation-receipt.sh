#!/usr/bin/env bash
# #1424zf THE MUTATION RECEIPT. A test that passes proves nothing about what it can see; a test that goes RED when the rule it is
# supposed to protect is broken is the only evidence that it is testing anything. This script breaks the rule on purpose, one
# mutation at a time, runs the database test that is supposed to catch it, and reverts.
#
# Every mutation is a plausible bug, not a syntax error: a clause that stops checking, a bound that is dropped, a comparison that
# turns strict, two bounds whose order is swapped, a sentence read from the wrong branch.
#
# The verdict per mutation is KILLED (the test went red: it can see this) or SURVIVED (the test stayed green: it cannot). A survivor
# is a finding, not a failure of this script - it names exactly what the test does not cover. This script always exits 0 for that
# reason: it reports, it does not gate.
#
# Usage: TEST_DATABASE_URL=... bash ops/deploy/mutation-receipt.sh [testfile]
set +e
DB="${TEST_DATABASE_URL:?TEST_DATABASE_URL is required: the mutants run against a real database}"
TESTFILE="${1:-tests/db/accept-position.test.mjs}"
cd "$(dirname "$0")/../.." || exit 2
cp server.js /tmp/server.js.receipt.orig
restore() { cp /tmp/server.js.receipt.orig server.js; }
trap restore EXIT

run_test() {
  node --test "$TESTFILE" > /tmp/mutant.txt 2>&1
  pass=$(grep -E "^# pass [0-9]+" /tmp/mutant.txt | tail -1 | awk '{print $3}')
  fail=$(grep -E "^# fail [0-9]+" /tmp/mutant.txt | tail -1 | awk '{print $3}')
  pass=${pass:-0}; fail=${fail:-none}
}

mutate() {
  # $1 id, $2 description, $3 expected RED|GREEN, $4 the exact source text, $5 what it becomes
  id="$1"; desc="$2"; want="$3"
  restore
  python3 - "$4" "$5" <<'PY'
import sys
src = open('server.js').read()
old, new = sys.argv[1], sys.argv[2]
n = src.count(old)
if n != 1:
    print('MUTATION-NOT-APPLIED count=%d' % n); sys.exit(3)
open('server.js', 'w').write(src.replace(old, new))
PY
  if [ $? -ne 0 ]; then echo "$id | $desc | NOT APPLIED | the source did not match exactly once"; return; fi
  run_test
  if [ "$fail" != "0" ] && [ "$fail" != "none" ]; then got=RED; else got=GREEN; fi
  if [ "$got" = "$want" ]; then verdict=AS-EXPECTED; else verdict=UNEXPECTED; fi
  if [ "$got" = RED ]; then word=KILLED; else word=SURVIVED; fi
  echo "$id | $desc | expected $want | got $got (pass=$pass fail=$fail) | $word | $verdict"
  if [ "$got" = RED ]; then grep -E "^not ok|AssertionError|^  error:" /tmp/mutant.txt | head -3 | sed 's/^/    /'; fi
}

restore
run_test
if [ "$fail" = "0" ]; then b=GREEN; else b=RED; fi
echo "baseline | no mutation | expected GREEN | got $b (pass=$pass fail=$fail)"

DIST='sqrt((last_x-$2::real)^2 + (last_z-$3::real)^2)'
SLACK='LEAST($6, GREATEST(0, EXTRACT(EPOCH FROM (now()-last_ts))))'

mutate M1 'the distance clause never checks: every jump is inside the bound' RED \
  "$DIST <= \$5 * $SLACK + \$7" \
  "\$5 * $SLACK + \$7 >= 0"

mutate M2 'the bound turns strict: <= becomes <' RED \
  "$DIST <= \$5 *" \
  "$DIST < \$5 *"

mutate M3 'the 60 second cap is dropped: elapsed time is unbounded' RED \
  "$SLACK" \
  '(GREATEST(0, EXTRACT(EPOCH FROM (now()-last_ts))) + 0 * \$6)'

mutate M4 'the two bounds are swapped: LEAST/GREATEST in the wrong order' RED \
  "$SLACK" \
  'GREATEST($6, LEAST(0, EXTRACT(EPOCH FROM (now()-last_ts))))'

mutate M5 'the negative-elapsed guard is deleted: a clock that goes backwards refuses a walk' RED \
  "$SLACK" \
  'LEAST($6, EXTRACT(EPOCH FROM (now()-last_ts)))'

mutate M6 'a city change is refused again: the arrival ping is gated' RED \
  'OR (NOT $8::boolean AND last_city IS DISTINCT FROM $4)' \
  'OR FALSE'

mutate M7 'the refusal reason is assumed instead of read from the row' RED \
  "const reason = (sameCity && row.last_city && row.last_city !== (city || null)) ? 'wrong-city' : 'too-fast';" \
  "const reason = 'too-fast';"

restore
echo 'receipt: server.js restored from /tmp/server.js.receipt.orig'
exit 0
