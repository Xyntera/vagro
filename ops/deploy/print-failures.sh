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
failcount=$(grep -E '^# fail [0-9]+[[:space:]]*$' "$f" | tail -1 | awk '{print $3}')
if [ -z "$names" ]; then
  # #1595 THE NESTED LOOKUP RUNS FOR EVERY NAMELESS RUN. A test that runs the suite itself prints its own TAP summary inside the
  # outer one, and when the outer run dies before printing a summary that block is the ONLY record of the failure. The lookup used
  # to live inside the branch that required an outer `# fail N` to have counted a failure first, so the one case it exists for -
  # no outer summary at all - could never reach it, and the report called a run with its evidence on screen "incomplete".
  nested=$(awk '/^#[ ]*Subtest: /{ name=substr($0, index($0,"Subtest: ")+9) } /^[[:space:]]*# pass [0-9]+ fail [1-9][0-9]*/{ if (name!="") print "  - " name " (its own TAP summary: " substr($0, index($0,"# pass ")+2) ")" }' "$f" | sort -u)
  if grep -qE '^# fail 0[[:space:]]*$' "$f"; then
    if [ -n "$nested" ]; then
      echo "print-failures: the suite reported no failing tests at the top level, but a block printed its own TAP summary counting a failure:"
    else
      echo "print-failures: the suite reported no failing tests"
    fi
  elif [ -n "$failcount" ] && [ "$failcount" != "0" ]; then
    # #1585 A COUNT WITH NO NAME IS STILL A FAILURE WITH A COUNT. On 1 Jan the suite printed "# fail 2" and not one "not ok" line,
    # and this branch said "the run did not complete" about a run that had completed - a wrong sentence about a real red. It now
    # says what is true: the summary counted failures and this output cannot name them.
    echo "print-failures: the suite counted $failcount failure(s) and printed no 'not ok' line, so this output cannot name them. That is a red gate whose reason is not in the log, and the run is recorded for the next comparison; the last 40 lines:"
    tail -40 "$f" | sed 's/^/  /'
  else
    if [ -n "$nested" ]; then
      echo "print-failures: no top-level summary, but a block printed its own TAP summary counting a failure - the run's evidence is that block, not a hang; the last 40 lines:"
    else
      echo "print-failures: the suite named no failing test and printed no summary at all - the run did not complete; the last 40 lines:"
    fi
    tail -40 "$f" | sed 's/^/  /'
  fi
  if [ -n "$nested" ]; then
    echo "print-failures: blocks whose own TAP summary counted a failure:"
    printf '%s\n' "$nested"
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
