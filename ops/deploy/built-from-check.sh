#!/usr/bin/env bash
# #1458 THE HALF OF THE MANIFEST THAT CARRIES THE CLAIM.
#
# `verify_dist` compared the chunk list and never looked at `built_from` - the field `/api/health` serves and the one a person reads
# to answer "which commit is running". A manifest with a right chunk list and a wrong sha passed the gate and was caught later by
# liveness.sh: two checks disagreeing instead of one check being right.
#
# THE GUARANTEE IS NOT EQUALITY. The manifest names the source commit the bundle was built from, and the tree that carries it is
# usually that commit's child, so `built_from == tree` would fail on every merge that carries a dist change - which is most of them.
# The honest rule is the one liveness.sh already applies on the deployed side: this commit, OR an ancestor whose public source is
# identical. A dist-only commit has no public source change of its own, so the two agree exactly where they should.
#
# Usage: ops/deploy/built-from-check.sh <manifest.json> <tree-sha> [repo]
#   exit 0  built_from is this commit, or an ancestor with identical public source
#   exit 1  it names something else, names nothing, or the tree is not in this repository
set -uo pipefail
MAN="${1:?manifest}"; TREE="${2:?tree sha}"; REPO="${3:-.}"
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
if [ "$BF" = "$TREE" ]; then echo "built_from ${BF:0:8} is this commit"; exit 0; fi
if ! git -C "$REPO" merge-base --is-ancestor "$BF" "$TREE" 2>/dev/null; then
  echo "built_from $BF is not an ancestor of ${TREE:0:8}, so the bundle in this commit was built from code this commit does not contain"
  exit 1
fi
CHANGED=$(git -C "$REPO" diff --name-only "$BF" "$TREE" -- public ':!public/dist' 2>/dev/null)
if [ -n "$CHANGED" ]; then
  echo "built_from ${BF:0:8} is an ancestor, but the public source changed after the build: $(printf '%s' "$CHANGED" | tr '\n' ' ')"
  exit 1
fi
echo "built_from ${BF:0:8} is an ancestor of ${TREE:0:8} with identical public source"
exit 0
