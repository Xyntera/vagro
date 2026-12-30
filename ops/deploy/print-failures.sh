#!/bin/bash
# #1381 name the failing tests, or the failure is unactionable.
#
# The suite workflow printed `tail -25` of the run and nothing else, so a red check gave a count and no name. On 20 Dec the
# suite failed 593/1 on a PR, passed on re-run, and the failing test could not be recovered from any log we keep - the full
# output only ever existed on the runner. This prints the failures themselves, bounded, so the next red check names itself.
#
# #1387 two holes in that: the reason can sit ABOVE the first `not ok` (a test file that throws while it loads writes its
# AssertionError before TAP names the file), and a run that dies before its summary prints no `not ok` at all, so the old
# branch said "no failing tests" about a run that never finished. Both now print what is actually in the file.
#
# Usage: print-failures.sh <suite-output-file>
# Exit status is always 0: this reports, it does not judge. The caller owns the verdict.
f="${1:-/tmp/suite.txt}"
if [ ! -f "$f" ]; then
  echo "print-failures: no suite output at $f"
  exit 0
fi
names=$(grep -E '^not ok [0-9]+ - ' "$f" | sed -E 's/^not ok [0-9]+ - //' | sort -u)
if [ -z "$names" ]; then
  if grep -qE '^# fail 0[[:space:]]*$' "$f"; then
    echo "print-failures: the suite reported no failing tests"
  else
    echo "print-failures: the suite named no failing test and printed no green summary - the run did not complete; the last 40 lines:"
    tail -40 "$f" | sed 's/^/  /'
  fi
  exit 0
fi
echo "print-failures: $(printf '%s\n' "$names" | wc -l | tr -d ' ') failing test(s)"
printf '%s\n' "$names" | sed 's/^/  - /'
# #1573 AND THE FILE EACH ONE LIVES IN, because a title alone sent a whole run after the wrong test. On 30 Dec a red gate
# printed "failing files:" and nothing after it, while the only names in the log belonged to a sibling test that had been
# CANCELLED by the real failures - so the loudest line pointed at an innocent file. Every TAP failure carries its own
# `location: '.../tests/x.test.mjs:NN:1'` on one of the following lines; this walks the file and pairs them up.
echo "print-failures: the files they belong to"
awk '
  /^not ok [0-9]+ - / { title = substr($0, index($0, " - ") + 3); want = 1; next }
  want && /location: / { if (match($0, /tests\/[^:\047]+\.test\.mjs/)) { f = substr($0, RSTART, RLENGTH); print "  - " f "  <- " title } want = 0; next }
' "$f" | sort -u
first=$(grep -nE '^not ok [0-9]+ - ' "$f" | head -1 | cut -d: -f1)
from=$(( first > 20 ? first - 20 : 1 ))
echo "--- from line $from: 20 lines before the first failure, then its block ---"
sed -n "${from},\$p" "$f" | head -220
exit 0
