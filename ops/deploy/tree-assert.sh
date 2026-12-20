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
# #1424v both arguments must BE a full commit id, not something that resolves to one. `git rev-parse --verify main^{tree}`
# happily peels a branch, a tag or a reflog entry - and the worst case is the one that matters: if the tested argument were
# "main", then after the merge main IS the merge commit, the assertion would compare the built tree with itself and print green.
# The resume path reads the tested sha from line 1 of a state file, with no shape check of its own, so the shape is checked here.
# #1424w ORDER: shape, then fetch, then commit. The first version of #1424v did the commit test inside this loop, before the
# fetch below, so the one case the fetch exists for - a merge commit that is on GitHub and not yet here - was rejected at the
# commit test and the fetch never ran. It failed closed with the wrong reason, which is the failure #1424r was written to stop.
for x in "$TSHA" "$BSHA"; do
  case "$x" in
    *[!0-9a-f]*) echo "TREE MISMATCH: '$x' is not a full commit id"; exit 1;;
  esac
  [ "${#x}" -eq 40 ] || { echo "TREE MISMATCH: '$x' is ${#x} characters, not a 40-character commit id"; exit 1; }
done
# #1424r the merge commit is created on GitHub, so it does not exist locally until it is fetched. The first version of this
# check ran before the fetch and read an unresolvable sha as a different tree: it refused a correct release for the wrong
# reason, which is the failure this whole file exists to prevent, in the other direction. Fetch the built sha when it is
# missing, and resolve with --verify so an object that is genuinely absent reports "unreadable" rather than echoing the
# argument back as if it were a hash.
# #1424w whichever argument is not here yet gets one fetch attempt, then both are required to be commits. A sha that is on
# GitHub and not local must reach the commit test as "not fetched", not as "not a commit".
# #1424x this backstop fetch is unauthenticated, so on a private repo it cannot succeed on its own: the tail's authenticated
# fetch runs first on both paths. It is here so a local sha that is merely absent gets one more attempt, and the message below
# says which attempt failed rather than letting a reader assume the fetch was authenticated.
for x in "$TSHA" "$BSHA"; do
  git cat-file -e "${x}^{commit}" 2>/dev/null || git fetch -q origin "$x" 2>/dev/null || true
done
for x in "$TSHA" "$BSHA"; do
  git cat-file -e "${x}^{commit}" 2>/dev/null || { echo "TREE MISMATCH: '$x' is not a commit in this repository after one unauthenticated fetch attempt (the caller fetches with credentials first)"; exit 1; }
done
TT=$(git rev-parse --verify --quiet "$TSHA^{tree}" 2>/dev/null)
BT=$(git rev-parse --verify --quiet "$BSHA^{tree}" 2>/dev/null)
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
