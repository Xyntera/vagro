#!/usr/bin/env bash
# #1457 MERGE ONLY ON A RESULT THAT WAS READ. On 23 Dec 2026 a poll loop ran, printed its answer, and the merge call underneath it
# did not consume that answer: the PR merged with the suite check red, and the only reason anyone knows is that the red happened to
# be about fixtures. A green CI on the same path would have deleted the evidence.
#
# THE RULE, and it is the same rule as the message-verb check: a missing result is never a pass. It is a block, in different words
# from a failure, because "the suite did not run" and "the suite failed" send a reader to different places.
#
# #1461 THE NO-CI MODE. GitHub Actions stopped on 23 December 2026 with a billing failure - the job never started, so the verdict for
# every head is `failed:` and nothing could merge. The decision was to keep building rather than pay or make the repo public, so the
# merge needs a path that does not depend on CI. That path is NOT a bypass flag: it is a different gate with its own conditions, all
# of them required, and it expires.
#
#   1. an explicit --no-ci AND a written --reason; neither is a default
#   2. a FRESH local gate line for the EXACT head being merged, passed in as --gate-line, matching `GATE GREEN for <sha>` with
#      `fail=0` - a green from an earlier head is not a green
#   3. that line goes into the merge commit body verbatim, with the reason and `CI: absent`, so `git log` carries what was and was
#      not checked
#   4. it refuses when CI actually gave a success (use the normal path) and refuses after the expiry date
#   5. the marker it writes (`CI-absent: true`) is the data source for the mergesWithoutGreenSuite counter
#
# Usage: ops/deploy/merge-pr.sh <pr> <sha> [--no-ci --reason TEXT --gate-line TEXT]
#   exit 0  the suite check for <sha> completed successfully and the PR merged
#   exit 1  it did not: none | pending (after the wait) | failed | the merge itself refused
set -uo pipefail
PR="${1:?pr number}"; SHA="${2:?sha}"; shift 2
NO_CI=0; REASON=""; GATELINE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --no-ci) NO_CI=1; shift;;
    --reason) REASON="${2:-}"; shift 2;;
    --gate-line) GATELINE="${2:-}"; shift 2;;
    *) echo "merge-pr: unknown argument $1"; exit 2;;
  esac
done
CI_EXCEPTION_END="${CI_EXCEPTION_END:-20270102}"
API="${API:-https://api.github.com/repos/Xyntera/vagro}"
GT="${GH_TOKEN:-$(cat "${GH_TOKEN_FILE:-$HOME/.vault/github-little-world-sui-push-token-dfd70d/password}" 2>/dev/null)}"
[ -n "$GT" ] || { echo "merge-pr: no GitHub token (GH_TOKEN or GH_TOKEN_FILE) - refusing to merge unverified"; exit 1; }
AH="Authorization: Bearer $GT"
VERDICT_JQ="$(dirname "$0")/check-verdict.jq"
WAIT_SECONDS="${WAIT_SECONDS:-240}"

CS=""
for i in $(seq 1 $(( WAIT_SECONDS / 8 )) ); do
  RAW=$(curl -s --max-time 20 -H "$AH" "$API/commits/$SHA/check-runs")
  # an unreadable response is not a verdict either: jq failing here used to leave CS empty, which the old code treated as "go"
  CS=$(printf '%s' "$RAW" | jq -r -f "$VERDICT_JQ" 2>/dev/null) || CS="unreadable"
  case "$CS" in success) break;; pending) sleep 8;; *) break;; esac
done
# #1463 A MERGE THAT ALREADY HAPPENED IS NOT A MERGE. GitHub answers a merge PUT on an already-merged PR with merged:true and the
# EXISTING merge sha, so a script that only checks `merged` reports success for a head it never merged. This is the false-success
# shape the whole day was about, and it happened here first: merge-pr.sh printed "merged #874 at 1d6afd5e as e9759e54" for a head
# that is not in main.
# #1463 PORTED, NOT INVENTED: deploy-tail.sh already refuses a PR that is not open and only resumes one whose sha this gate recorded.
# This path never read the PR before the PUT, so the guard that existed did not cover the merge that was actually being used.
PRSTATE=$(curl -s --max-time 20 -H "$AH" "$API/pulls/$PR")
P_OPEN=$(printf '%s' "$PRSTATE" | jq -r '.state // empty'); P_MERGED=$(printf '%s' "$PRSTATE" | jq -r '.merged // false')
# two states, two sentences: a PR closed without merging is not a PR that merged, and saying so would be the same defect in words
if [ "$P_MERGED" = "true" ]; then
  echo "merge-pr: PR #$PR was already merged at a different head, so this head was NOT merged. Open a new PR for it"; exit 1
fi
if [ "$P_OPEN" != "open" ]; then
  echo "merge-pr: PR #$PR is $P_OPEN and was closed WITHOUT merging, so nothing was merged for this head. Open a new PR for it"; exit 1
fi
echo "suite check for $SHA: ${CS:-unreadable}"
if [ "$NO_CI" = 1 ]; then
  if [ "$CS" = "success" ]; then echo "merge-pr: CI gave a success for $SHA - use the normal path, the exception is for a CI that cannot run"; exit 1; fi
  if [ -z "$REASON" ]; then echo "merge-pr: --no-ci needs --reason; a merge that cannot say why it had no CI does not happen"; exit 1; fi
  if [ "$(date +%Y%m%d)" -gt "$CI_EXCEPTION_END" ]; then echo "merge-pr: the no-CI exception expired on $CI_EXCEPTION_END. It stops on that date even if CI is still down: batch instead of extending"; exit 1; fi
  # #1462g THE EXCEPTION MUST PROVE CI IS BROKEN, NOT MERELY THAT IT HAS NOT SUCCEEDED. The expiry date was the only stop, so the
  # moment Actions came back a head pushed before the first successful run could still go through --no-ci, and a head with a green
  # run could not: the exception closed for some heads and not others, decided by timing rather than by whether CI works.
  # #1462s AND IT MUST NOT CLOSE FOREVER. The first version refused whenever the most recent completed run concluded success - but a
  # billing failure creates no completed run at all, so the last success stayed the newest one and the exception refused permanently
  # with nothing but the date, which only blocks. Detecting breakage by the ABSENCE of success works until the breakage also removes
  # the success, at which point the last success becomes permanent. So: the head's own check-run annotation is the evidence of
  # breakage, and only a success with no such evidence shuts the exception.
  RUN_ID=$(printf '%s' "$RAW" | jq -r '[.check_runs[]? | select(.name == "suite")][0].id // empty' 2>/dev/null)
  BILLING=0; ANN_STATUS=ok
  if [ -z "$RUN_ID" ]; then ANN_STATUS=no-suite-check-run; fi
  if [ "$ANN_STATUS" = ok ]; then
    # #1585 A NETWORK CALL WITH NO CLOCK IS A GATE WITH NO CLOCK. On 1 Jan this merge waited more than three minutes on this one
    # curl, twice, on heads whose check-runs were stuck in_progress - the script looked hung and the run was lost waiting for an
    # answer that was never coming. Every call here now has a deadline, and a read that misses it is a read that failed, which the
    # next block already knows how to handle.
    ANN=$(curl -sf --max-time 10 -H "$AH" "$API/check-runs/$RUN_ID/annotations"); ANN_RC=$?
    # #1462ab AN UNREADABLE ANSWER IS NOT "NO BILLING EVIDENCE". A 403, a 404 or a rate limit used to fall through to BILLING=0 and
    # let an unrelated workflow's last conclusion decide - honest in the message and wrong in the behaviour. It refuses now.
    # #1462ac AND AN EMPTY BODY IS NOT A READ: jq -e exits 0 on empty input, so a failed fetch passed as a clean read.
    if [ "$ANN_RC" != 0 ] || [ -z "$ANN" ] || ! printf '%s' "$ANN" | jq -e 'type == "array"' >/dev/null 2>&1; then ANN_STATUS=unreadable; fi
    if [ "$ANN_STATUS" = ok ] && printf '%s' "$ANN" | grep -qi 'payments have failed\|spending limit'; then BILLING=1; fi
  fi
  # #1585 A CHECK-RUN THAT CANNOT START WILL NEVER CARRY THE ANNOTATION ITSELF. When Actions is billing-blocked the head's run can sit
  # in_progress indefinitely, so the head has no annotation to read - not because the read failed, but because the symptom has not been
  # produced yet. The block is on the ACCOUNT, so the evidence is looked for there: the same annotation on the recent completed runs of
  # this repo. It is a narrower proof than the head's own annotation (it names a run and a check-run, so it is auditable) and it is
  # still evidence rather than assumption: nothing is merged unless that annotation is found somewhere.
  if [ "$ANN_STATUS" != ok ] && [ "$BILLING" != 1 ]; then
    RECENT=$(curl -s --max-time 10 -H "$AH" -H "Accept: application/vnd.github+json" "$API/actions/runs?per_page=8")
    for RID in $(printf '%s' "$RECENT" | jq -r '[.workflow_runs[]? | select(.status=="completed")][0:5][].id' 2>/dev/null); do
      CRS=$(curl -s --max-time 10 -H "$AH" "$API/actions/runs/$RID/check-runs")
      for CID in $(printf '%s' "$CRS" | jq -r '[.check_runs[]? | select(.name=="suite")][].id' 2>/dev/null); do
        A=$(curl -sf --max-time 10 -H "$AH" "$API/check-runs/$CID/annotations" 2>/dev/null)
        if printf '%s' "$A" | grep -qi 'payments have failed\|spending limit'; then BILLING=1; BILLING_FROM="run $RID check-run $CID"; break 2; fi
      done
    done
    if [ "$BILLING" = 1 ]; then
      echo "no-ci: this head's own check-run carries no annotation ($ANN_STATUS), and it cannot: it has not started. The account's recent runs carry it ($BILLING_FROM), so Actions cannot run and the block is on the account, not on this head"
    fi
  fi
  if [ "$ANN_STATUS" != ok ] && [ "$BILLING" != 1 ]; then
    echo "merge-pr: the check-run annotations could not be read ($ANN_STATUS) and no recent run carries the billing annotation either, so neither CI being broken nor CI being fixed is proven. Refusing --no-ci: an unread answer is not a direction."
    exit 1
  fi
  if [ "$BILLING" = 1 ]; then
    echo "no-ci: the head's check-run carries the billing annotation, so Actions cannot run: the exception is open"
  else
    # #1462z AND IT SAYS WHICH PATH IT TOOK. An unreadable annotation is not "no billing evidence", it is "cannot tell" - and a
    # direction chosen silently from an unread answer is how the first version of this check closed the exception forever.
    echo "no-ci: the check-run annotations read cleanly and carry no billing notice (check-run $RUN_ID), so the decision falls to the newest completed run"
    RUNS=$(curl -s --max-time 20 -H "$AH" -H "Accept: application/vnd.github+json" "$API/actions/runs")
    LAST=$(printf '%s' "$RUNS" | jq -r '[.workflow_runs[]? | select(.status == "completed")] | sort_by(.created_at // "") | reverse | .[0] | "\(.id) \(.conclusion)"' 2>/dev/null)
    LAST_ID=${LAST%% *}; LAST_CONC=${LAST#* }
    if [ -z "$LAST" ] || [ "$LAST_ID" = "$LAST_CONC" ]; then
      echo "merge-pr: could not read the most recent completed workflow run, so CI being broken is not proven. Refusing --no-ci"
      exit 1
    fi
    echo "no-ci: most recent completed workflow run $LAST_ID concluded $LAST_CONC"
    if [ "$LAST_CONC" = "success" ]; then
      echo "merge-pr: the most recent completed workflow run ($LAST_ID) concluded success, so CI works: use the normal path"
      exit 1
    fi
  fi
  # #1462 THE GATE WRITES AN ARTIFACT AND THE MERGE READS IT. A typed string is a claim; a file the gate wrote is provenance, and the
  # difference is the whole afternoon. suite.sh writes gate-<sha>.json with the sha it actually ran on; this refuses without it, with a
  # different sha, with fail != 0, or when it is older than this run.
  ART="${GATE_ARTIFACT_DIR:-/tmp}/gate-$SHA.json"
  if [ ! -s "$ART" ]; then
    echo "merge-pr: no gate artifact at $ART. A typed GATE GREEN line is a claim, not provenance - run the gate on this head first"
    exit 1
  fi
  A_SHA=$(jq -r '.sha // empty' "$ART" 2>/dev/null); A_FAIL=$(jq -r '.fail // "?"' "$ART" 2>/dev/null)
  A_AT=$(jq -r '.at // empty' "$ART" 2>/dev/null)
  if [ "$A_SHA" != "$SHA" ]; then echo "merge-pr: the gate artifact names $A_SHA, not the head being merged ($SHA)"; exit 1; fi
  if [ "$A_FAIL" != "0" ]; then echo "merge-pr: the gate artifact reports fail=$A_FAIL"; exit 1; fi
  A_AGE=$(( $(date +%s) - $(date -d "$A_AT" +%s 2>/dev/null || echo 0) ))
  if [ -z "$A_AT" ] || [ "$A_AGE" -gt 21600 ]; then echo "merge-pr: the gate artifact is older than six hours (${A_AT:-no timestamp}), so it is not a green for this merge"; exit 1; fi
  case "$GATELINE" in
    "GATE GREEN for $SHA "*) ;;
    *) echo "merge-pr: --gate-line must still quote this head's line for the commit body, and it must match the artifact. Got: ${GATELINE:-nothing}"; exit 1;;
  esac
  GATELINE="$GATELINE [artifact gate-$SHA.json pass=$(jq -r '.pass' "$ART") at $A_AT]"
  # #1463 THE LINE IS THE CLAIM, so it is printed LAST, after the parent check proves the merge happened. It used to print here,
  # before the PUT, and a test that pinned the line would have passed while the merge silently did not happen.
  MG=$(curl -s --max-time 30 -X PUT -H "$AH" -H "Accept: application/vnd.github+json" "$API/pulls/$PR/merge" \
       -d "$(jq -nc --arg sha "$SHA" --arg t "Merge #$PR without CI: $REASON" --arg b "$(printf 'CI-absent: true\nCI-reason: %s\n%s\n\nMerged through ops/deploy/merge-pr.sh --no-ci. GitHub Actions could not run, so the local gate on this exact head is the only check that judged it.' "$REASON" "$GATELINE")" '{merge_method:"merge",sha:$sha,commit_title:$t,commit_message:$b}')")
  MERGED=$(printf '%s' "$MG" | jq -r '.merged // false'); MSHA=$(printf '%s' "$MG" | jq -r '.sha // empty')
  if [ "$MERGED" != "true" ] || [ -z "$MSHA" ]; then echo "merge-pr: GitHub refused the merge of #$PR at $SHA: $(printf '%s' "$MG" | jq -r '.message // "no message"')"; exit 1; fi
  # #1463 and the merge commit must actually carry this head as a parent
  if ! curl -s --max-time 20 -H "$AH" "$API/commits/$MSHA" | jq -r '.parents[]?.sha' | grep -qx "$SHA"; then
    echo "merge-pr: GitHub said merged as $MSHA, but that commit does not have $SHA as a parent - the merge did not happen for this head. Treat it as NOT merged"
    exit 1
  fi
  echo "MERGE WITHOUT CI: $SHA reason=$REASON gate=$GATELINE"
  echo "merged #$PR at $SHA as $MSHA (CI absent)"
  exit 0
fi
case "$CS" in
  success) ;;
  none) echo "merge-pr: no suite check reported for $SHA - the workflow did not run for this commit. NOT a pass: nothing merged."; exit 1;;
  refused:*) echo "merge-pr: the check-runs API refused the request for $SHA (${CS#refused:}) - the workflow may be fine and the credential may not be. NOT a pass: nothing merged."; exit 1;;
  pending) echo "merge-pr: the suite check for $SHA was still pending after ${WAIT_SECONDS}s. This is a timeout, not a verdict: nothing merged."; exit 1;;
  unreadable|"") echo "merge-pr: the check-runs response for $SHA could not be read, so there is no result to merge on: nothing merged."; exit 1;;
  *) echo "merge-pr: the suite check for $SHA did not pass ($CS): nothing merged."; exit 1;;
esac
# the sha is passed so GitHub refuses a merge whose head moved while this was waiting
MG=$(curl -s --max-time 30 -X PUT -H "$AH" -H "Accept: application/vnd.github+json" "$API/pulls/$PR/merge" \
     -d "$(jq -nc --arg sha "$SHA" '{merge_method:"merge",sha:$sha}')")
MERGED=$(printf '%s' "$MG" | jq -r '.merged // false'); MSHA=$(printf '%s' "$MG" | jq -r '.sha // empty')
if [ "$MERGED" != "true" ] || [ -z "$MSHA" ]; then
  echo "merge-pr: GitHub refused the merge of #$PR at $SHA: $(printf '%s' "$MG" | jq -r '.message // "no message"')"
  exit 1
fi
if ! curl -s --max-time 20 -H "$AH" "$API/commits/$MSHA" | jq -r '.parents[]?.sha' | grep -qx "$SHA"; then
  echo "merge-pr: GitHub said merged as $MSHA, but that commit does not have $SHA as a parent - the merge did not happen for this head"
  exit 1
fi
echo "merged #$PR at $SHA as $MSHA"
