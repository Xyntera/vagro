#!/usr/bin/env bash
# #1458 THE HALF OF THE MANIFEST THAT CARRIES THE CLAIM.
#
# `verify_dist` compared the chunk list and never looked at `built_from` - the field `/api/health` serves and the one a person reads
# to answer "which commit is running". A manifest with a right chunk list and a wrong sha passed the gate and was caught later by
# liveness.sh: two checks disagreeing instead of one check being right.
#
# THE RELATIONSHIP, CHECKED RATHER THAN NOTED: the manifest names the SOURCE commit the bundle was built from, and the tree commit
# that carries it is either that commit itself or its child. Anything else means the committed bundle was built from other code, and
# the health body would report that other sha as the build that is running.
#
# Usage: ops/deploy/built-from-check.sh <manifest.json> <tree-sha> <parent-sha|none>
#   exit 0  the manifest names this commit or the source commit it sits on
#   exit 1  it names something else, or names nothing
set -uo pipefail
MAN="${1:?manifest}"; TREE="${2:?tree sha}"; PARENT="${3:-none}"
BF=$(python3 -c "import json,sys
try:
    m=json.load(open(sys.argv[1]))
except Exception:
    print(''); raise SystemExit(0)
print(m.get('built_from','') if isinstance(m,dict) else '')" "$MAN" 2>/dev/null)
if [ -z "$BF" ] || [ "$BF" = "unknown" ]; then
  echo "built_from is '${BF:-empty}': the manifest names no commit, so nothing it says about the build can be checked"
  exit 1
fi
if [ "$BF" = "$TREE" ] || { [ "$PARENT" != "none" ] && [ "$BF" = "$PARENT" ]; }; then
  echo "built_from ${BF:0:8} is this commit or the source commit it sits on"
  exit 0
fi
echo "built_from $BF is neither this commit (${TREE:0:8}) nor the source commit it sits on (${PARENT:0:8})"
exit 1
