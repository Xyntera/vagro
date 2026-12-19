#!/bin/bash
# #1381 name the failing tests, or the failure is unactionable.
#
# The suite workflow printed `tail -25` of the run and nothing else, so a red check gave a count and no name. On 20 Dec the
# suite failed 593/1 on a PR, passed on re-run, and the failing test could not be recovered from any log we keep - the full
# output only ever existed on the runner. This prints the failures themselves, bounded, so the next red check names itself.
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
  echo "print-failures: the suite reported no failing tests"
  exit 0
fi
echo "print-failures: $(printf '%s\n' "$names" | wc -l | tr -d ' ') failing test(s)"
printf '%s\n' "$names" | sed 's/^/  - /'
echo "--- first 200 lines from the first failure ---"
awk '/^not ok [0-9]+ - /{seen++} seen>=1' "$f" | head -200
exit 0
