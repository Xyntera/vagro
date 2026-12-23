#!/usr/bin/env bash
# #1424zg ONE COMMAND, ONE VERDICT, AND THE VERDICT CARRIES THE SKIPS.
#
# The gate printed "726 pass 0 fail" on a tree where the one database test this repo had was skipping, and that number was read as
# covering it. The count was true about a smaller set than it was read as covering, which is harder to catch than a wrong number.
# So the test command lives here, every caller goes through it, and the line it prints carries the skip count in the same string as
# the pass count. A report quotes that line verbatim.
#
# Usage: ops/deploy/suite.sh [--allow-skips] [--out FILE]
#   default            exit non-zero when fail != 0 OR skipped != 0; prints VERDICT=green
#   --allow-skips      exit non-zero only when fail != 0; prints VERDICT=INCOMPLETE when anything skipped (the deploy gate)
set +e
allow_skips=0
out=/tmp/suite.txt
while [ $# -gt 0 ]; do
  case "$1" in
    --allow-skips) allow_skips=1 ;;
    --out) shift; out="$1" ;;
    *) echo "suite.sh: unknown argument $1" >&2; exit 2 ;;
  esac
  shift
done
node --test > "$out" 2>&1
rc=$?
pass=$(grep -E "^# pass [0-9]+" "$out" | tail -1 | awk '{print $3}')
fail=$(grep -E "^# fail [0-9]+" "$out" | tail -1 | awk '{print $3}')
skip=$(grep -E "^# skipped [0-9]+" "$out" | tail -1 | awk '{print $3}')
pass=${pass:-0}; fail=${fail:-none}; skip=${skip:-0}
if [ "$fail" = "none" ] || [ "$pass" = "0" ]; then
  echo "suite pass=$pass fail=$fail skipped=$skip VERDICT=NO-SUMMARY"
  bash "$(dirname "$0")/print-failures.sh" "$out"
  exit 1
fi
if [ "$fail" != "0" ]; then
  echo "suite pass=$pass fail=$fail skipped=$skip VERDICT=red"
  bash "$(dirname "$0")/print-failures.sh" "$out"
  exit 1
fi
# #1462 THE VERDICT AS AN ARTIFACT, because a string a caller types is a claim and a file the gate writes is provenance. The no-CI
# merge reads this file instead of trusting a pasted line: it carries the sha the suite actually ran on, the counts, and a timestamp.
GATE_SHA_JSON="${GATE_SHA:-$(git rev-parse HEAD 2>/dev/null || echo '')}"
printf '{"sha":"%s","pass":%s,"fail":"%s","skipped":"%s","at":"%s","verdict":"%s"}\n' \
  "$GATE_SHA_JSON" "${pass:-0}" "$fail" "$skip" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$( [ "$fail" = "0" ] && echo green || echo red )" \
  > "${GATE_ARTIFACT_DIR:-/tmp}/gate-${GATE_SHA_JSON}.json" 2>/dev/null || true

if [ "$skip" != "0" ] && [ "$allow_skips" = "0" ]; then
  echo "suite pass=$pass fail=$fail skipped=$skip VERDICT=INCOMPLETE"
  echo "suite.sh: $skip test(s) skipped and this caller does not allow skips - a skipped test is not a passing test"
  exit 1
fi
if [ "$skip" != "0" ]; then
  echo "suite pass=$pass fail=$fail skipped=$skip VERDICT=INCOMPLETE"
else
  echo "suite pass=$pass fail=$fail skipped=$skip VERDICT=green"
fi
exit 0
