#!/usr/bin/env bash
# #1424o the guard is the tree, not the path list.
#
# The manifest above compares path names: `git diff --name-only "$gbase" "$sha"`, a count, and a hash of the sorted list. The
# suite check is a check-run on the gated sha. But the merge is a squash, so the built commit is a different commit by design,
# and the only thing that tied the two together was that path set. Every release here touches public/app.js, so a different
# change to the same file on main while the gate was in flight gives an identical path set, an identical count and an
# identical hash: both comparisons pass, and an untested tree ships. A path list cannot see that; a tree can.
#
# Usage: tree-assert.sh <tested-sha> <built-sha>. Exit 0 when the trees are identical, 1 when they differ or either tree
# cannot be read (fail closed - an unreadable tree is not evidence of equality).
TSHA=$1
BSHA=$2
if [ -z "$TSHA" ] || [ -z "$BSHA" ]; then
  echo "TREE MISMATCH: missing sha (tested '${TSHA:-}', built '${BSHA:-}')"
  exit 1
fi
TT=$(git rev-parse "$TSHA^{tree}" 2>/dev/null)
BT=$(git rev-parse "$BSHA^{tree}" 2>/dev/null)
if [ -z "$TT" ] || [ -z "$BT" ]; then
  echo "TREE MISMATCH: cannot read a tree (tested '${TSHA:0:7}' -> '${TT:-unreadable}', built '${BSHA:0:7}' -> '${BT:-unreadable}')"
  exit 1
fi
if [ "$TT" != "$BT" ]; then
  echo "TREE MISMATCH: the commit about to be built is not the commit the suite ran on"
  echo "  tested ${TSHA:0:7} tree $TT"
  echo "  built  ${BSHA:0:7} tree $BT"
  exit 1
fi
echo "tree check: ${BSHA:0:7} is the tree the suite ran on (${TSHA:0:7}, $TT)"
exit 0
