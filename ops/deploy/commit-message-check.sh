#!/usr/bin/env bash
# A commit message is a claim; the stat is the artifact.
#
# FOUR TIMES ON 23 DECEMBER 2026 a message was right and the commit was not:
#   - a report said tests/collect-city-mismatch.test.mjs was relaxed when the file was byte-identical;
#   - a fixture presented as "the exact pre-#865 line" had the alternation removed, which is the only reason the rule appeared to work;
#   - a commit titled "the pin lint cannot be built" did not remove the lint, because `git rm` failed on modified files;
#   - a merge re-added both files it was supposed to delete, as a modify/delete resolution.
# Every one was caught by reading the artifact back, never by the command that claimed to do the work.
#
# TWO OF THOSE FOUR ARE MECHANICALLY CHECKABLE, and unlike the pin rule the signal is structural rather than semantic: if the message
# says something was removed, the stat must show a removal, and if it says something was added, the stat must show an addition.
#
# WHAT THIS DOES NOT COVER, stated rather than implied: a merge commit (two parents) is skipped, because its stat against one parent
# is not the change it describes; and a message that describes something in neither direction is not checked at all. The third of the
# four failures above was a merge or would not have been caught by the verb rule anyway - it is the check for the class it can see,
# not for the class.
#
# WHERE IT READS FROM: the repository, never the working tree. The first version ran plain `git` and was called from the gate's
# export directory, which is `git archive` and has no .git at all - so it could not read its commit, printed one line, and exited 0.
# A check that cannot read its input and passes is worse than no check: it reports "ok" for a commit it never looked at. It takes
# the repo explicitly (arg 2, else $VAGRO_GIT_REPO, else the current directory) and it FAILS CLOSED - exit 2 - when the commit
# cannot be read there.
#
# USAGE: ops/deploy/commit-message-check.sh [rev] [repo]
#   exits 0  message and stat agree (or the commit is a merge, skipped, and says so)
#   exits 1  the message claims a change the stat does not show
#   exits 2  the commit could not be read in that repository - NOT a pass
set -uo pipefail

REV="${1:-HEAD}"
GITREPO="${2:-${VAGRO_GIT_REPO:-.}}"
if ! git -C "$GITREPO" cat-file -e "${REV}^{commit}" 2>/dev/null; then
  echo "commit-message-check: CANNOT READ $REV in $GITREPO - the check did not run, and an unchecked commit is not a passing one"
  exit 2
fi
MSG=$(git -C "$GITREPO" log -1 --format=%B "$REV" 2>/dev/null)
PARENTS=$(git -C "$GITREPO" rev-list --parents -n 1 "$REV" | wc -w)

if [ "$PARENTS" -gt 2 ]; then
  echo "commit-message-check: $REV is a merge, skipped (its stat against one parent is not the change it describes)"
  exit 0
fi

STAT=$(git -C "$GITREPO" show --stat --format= "$REV" 2>/dev/null | tail -1)
INSERTIONS=$(printf '%s' "$STAT" | sed -nE 's/.* ([0-9]+) insertion.*/\1/p'); INSERTIONS=${INSERTIONS:-0}
DELETIONS=$(printf '%s' "$STAT" | sed -nE 's/.* ([0-9]+) deletion.*/\1/p'); DELETIONS=${DELETIONS:-0}
DELETED_FILES=$(git -C "$GITREPO" show --name-status --format= "$REV" 2>/dev/null | grep -c '^D' || true)
ADDED_FILES=$(git -C "$GITREPO" show --name-status --format= "$REV" 2>/dev/null | grep -c '^A' || true)
NET=$(( INSERTIONS - DELETIONS ))

LOWER=$(printf '%s' "$MSG" | tr '[:upper:]' '[:lower:]')

fails=0
if printf '%s' "$LOWER" | grep -qE '\b(remov(e|ed|es|ing)|delet(e|ed|es|ing)|drop(ped|s)?|strip(ped|s)?|kill(ed|s)?)\b'; then
  if [ "$DELETED_FILES" -eq 0 ] && [ "$NET" -ge 0 ]; then
    echo "commit-message-check: $REV says something was removed, but the stat shows no deleted file and $NET net lines"
    echo "  message: $(printf '%s' "$MSG" | head -1)"
    echo "  stat:    $STAT"
    fails=1
  fi
fi
if printf '%s' "$LOWER" | grep -qE '\b(add(s|ed|ing)?|introduc(e|ed|es|ing)|new)\b'; then
  if [ "$ADDED_FILES" -eq 0 ] && [ "$INSERTIONS" -eq 0 ]; then
    echo "commit-message-check: $REV says something was added, but the stat shows no new file and no inserted line"
    echo "  message: $(printf '%s' "$MSG" | head -1)"
    echo "  stat:    $STAT"
    fails=1
  fi
fi

if [ "$fails" -eq 0 ]; then
  echo "commit-message-check: $REV ok (+$INSERTIONS -$DELETIONS, $ADDED_FILES added, $DELETED_FILES deleted)"
fi
exit "$fails"
