#!/usr/bin/env bash
# #1457 MERGE ONLY ON A RESULT THAT WAS READ. On 23 Dec 2026 a poll loop ran, printed its answer, and the merge call underneath it
# did not consume that answer: the PR merged with the suite check red, and the only reason anyone knows is that the red happened to
# be about fixtures. A green CI on the same path would have deleted the evidence.
#
# THE RULE, and it is the same rule as the message-verb check: a missing result is never a pass. It is a block, in different words
# from a failure, because "the suite did not run" and "the suite failed" send a reader to different places.
#
# Usage: ops/deploy/merge-pr.sh <pr> <sha>
#   exit 0  the suite check for <sha> completed successfully and the PR merged
#   exit 1  it did not: none | pending (after the wait) | failed | the merge itself refused
set -uo pipefail
PR="${1:?pr number}"; SHA="${2:?sha}"
API="${API:-https://api.github.com/repos/Xyntera/vagro}"
GT="${GH_TOKEN:-$(cat "${GH_TOKEN_FILE:-$HOME/.vault/github-little-world-sui-push-token-dfd70d/password}" 2>/dev/null)}"
[ -n "$GT" ] || { echo "merge-pr: no GitHub token (GH_TOKEN or GH_TOKEN_FILE) - refusing to merge unverified"; exit 1; }
AH="Authorization: Bearer $GT"
VERDICT_JQ="$(dirname "$0")/check-verdict.jq"
WAIT_SECONDS="${WAIT_SECONDS:-240}"

CS=""
for i in $(seq 1 $(( WAIT_SECONDS / 8 )) ); do
  RAW=$(curl -s -H "$AH" "$API/commits/$SHA/check-runs")
  # an unreadable response is not a verdict either: jq failing here used to leave CS empty, which the old code treated as "go"
  CS=$(printf '%s' "$RAW" | jq -r -f "$VERDICT_JQ" 2>/dev/null) || CS="unreadable"
  case "$CS" in success) break;; pending) sleep 8;; *) break;; esac
done
echo "suite check for $SHA: ${CS:-unreadable}"
case "$CS" in
  success) ;;
  none) echo "merge-pr: no suite check reported for $SHA - the workflow did not run for this commit. NOT a pass: nothing merged."; exit 1;;
  refused:*) echo "merge-pr: the check-runs API refused the request for $SHA (${CS#refused:}) - the workflow may be fine and the credential may not be. NOT a pass: nothing merged."; exit 1;;
  pending) echo "merge-pr: the suite check for $SHA was still pending after ${WAIT_SECONDS}s. This is a timeout, not a verdict: nothing merged."; exit 1;;
  unreadable|"") echo "merge-pr: the check-runs response for $SHA could not be read, so there is no result to merge on: nothing merged."; exit 1;;
  *) echo "merge-pr: the suite check for $SHA did not pass ($CS): nothing merged."; exit 1;;
esac
# the sha is passed so GitHub refuses a merge whose head moved while this was waiting
MG=$(curl -s -X PUT -H "$AH" -H "Accept: application/vnd.github+json" "$API/pulls/$PR/merge" \
     -d "$(jq -nc --arg sha "$SHA" '{merge_method:"merge",sha:$sha}')")
MERGED=$(printf '%s' "$MG" | jq -r '.merged // false'); MSHA=$(printf '%s' "$MG" | jq -r '.sha // empty')
if [ "$MERGED" != "true" ] || [ -z "$MSHA" ]; then
  echo "merge-pr: GitHub refused the merge of #$PR at $SHA: $(printf '%s' "$MG" | jq -r '.message // "no message"')"
  exit 1
fi
echo "merged #$PR at $SHA as $MSHA"
