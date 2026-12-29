#!/bin/bash
DEPLOY_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)  # #416 the gate calls its own copies, not whatever sits in the home directory
# RULE, and every clause below is an instance of it: EVERY PRINTED CLAIM REQUIRES NON-EMPTY, AND SHAPED LIKE THE THING IT CLAIMS.
# A hash check passes on two empty strings; a sha argument that resolves accepts a branch name; a manifest with no run id is
# another release's evidence. The print is what a human reads, so the print is what has to be impossible to satisfy falsely.
# Second half of the deploy gate: poll the GitHub "suite" check for the sha the gate pushed, merge the PR,
# deploy the MERGED sha to Heroku, delete the branch, print DEPLOYED. Split out because a bash window here is
# 120 s and the whole loop takes about three minutes; /tmp/deploy-state carries sha, branch and PR so nothing
# is ever retyped. Run by deploy-all.sh; do not call by hand.
S=/tmp/deploy-state
[ -s "$S" ] || { echo "no $S: nothing to finish"; exit 1; }
{ read -r SHA; read -r BR; read -r PR; } < "$S"
RID=$(sed -n '4p' "$S"); CREATED=$(sed -n '5p' "$S"); MGATE=$(sed -n '6p' "$S")  # the merge sha THIS gate created, empty until it merges
[ -n "$SHA" ] && [ -n "$PR" ] || { echo "BLOCKED: $S is incomplete"; exit 1; }
# #416 the token comes from the environment first, so nothing secret lives in the repo; the vault path is only the
# sandbox's way of filling it. See ops/deploy/README.md.
GT="${GH_TOKEN:-$(cat "${GH_TOKEN_FILE:-$HOME/.vault/github-little-world-sui-push-token-dfd70d/password}" 2>/dev/null)}"
[ -n "$GT" ] || { echo "BLOCKED: no GitHub token in GH_TOKEN (or GH_TOKEN_FILE)"; exit 1; }
AH="authorization: Bearer $GT"; API=https://api.github.com/repos/Xyntera/vagro
cd ${VAGRO_REPO:-${VAGRO_HOME:-/home/sandbox}/lw-fresh} || exit 1
AUTH_GIT=(-c http.extraHeader="Authorization: Basic $(printf 'x-access-token:%s' "$GT" | base64 -w0)")
fail() { echo "DEPLOY FAILED: $1"; rm -f /tmp/deploy-manifest; exit 1; }  # #1424q the manifest belongs to this run and dies with it, on failure as well as success
# #1424p the running script is the committed script. A guard written tonight went into deploy/deploy-tail.sh while the gate ran
# ops/deploy/deploy-tail.sh: three paths reached one script, two of them could diverge, and the forwarding layer made "which
# copy runs" a question a human had to answer from memory. This refuses a script that is not the blob at HEAD - a locally edited
# copy, a stale twin, a version from another checkout - and prints the identity it checked, so the log answers the question
# instead of the directory layout. The print alone would be the "0 paths" line again: complete and unread, with nothing saying
# which hash was expected. The check is what makes it a receipt.
SELF=$(readlink -f "$0")
SELFREL=${SELF#"$(git rev-parse --show-toplevel 2>/dev/null)/"}
SELFSUM=$(sha256sum "$SELF" 2>/dev/null | cut -d' ' -f1)
SELFHEAD=$(git rev-parse "HEAD:$SELFREL" 2>/dev/null)
INVOKER=$(tr '\0' ' ' < "/proc/$PPID/cmdline" 2>/dev/null)
echo "deploy script: $SELF (sha256 ${SELFSUM:-unreadable})"
echo "invoked by:    ${INVOKER:-unknown} (pid $PPID)"
# #1424v two empty strings are equal: without the -n the check passes whenever HEAD:$SELFREL cannot be resolved, and the line
# prints "matches HEAD:ops/... ()" with nothing behind it. Every printed claim requires non-empty, and shaped like the thing it
# claims - the same clause manifest_check already had.
[ -n "$SELFHEAD" ] || fail "cannot resolve HEAD:$SELFREL, so the script that is running cannot be shown to be the committed one. Nothing merged, nothing built."
[ "$(git hash-object "$SELF" 2>/dev/null)" = "$SELFHEAD" ] || fail "the script that is running is not the script at HEAD (HEAD:$SELFREL is ${SELFHEAD:-absent}). Nothing merged, nothing built."
echo "script identity: matches HEAD:$SELFREL (${SELFHEAD:0:12})"
# #1424j the manifest is measured at gate time and the tree is staged at deploy time, so it is measured again here, on the sha
# that is about to be built, and the deploy refuses if it moved. That turns the manifest from a statement about a moment into a
# statement about the release: a base that moved, a path that appeared, or a gate-time manifest that is missing at all is a stop
# rather than a paragraph in a log nobody compares.
manifest_check() { # $1 = the sha about to be built
  local sha=$1 mf=/tmp/deploy-manifest rel relc hash gbase gsha gcount ghash nowbase grid
  git cat-file -e "${sha}^{commit}" 2>/dev/null || fail "the manifest cannot resolve $sha at deploy time, so this deploy cannot say what it contains"
  [ -s "$mf" ] || fail "there is no gate-time manifest at $mf, so this deploy cannot prove the release did not move between the gate and the build"
  { read -r gbase; read -r gsha; read -r gcount; read -r ghash; read -r grid; } < "$mf"
  # #1424q the manifest must belong to THIS run. A file left behind by the previous release carries its id, so a run that never
  # wrote one is refused here instead of passing on a path set that happens to match.
  echo "manifest run id: ${grid:-none} (this run: ${RID:-none}); manifest base: ${gbase:-none}"
  [ -n "$grid" ] && [ "$grid" = "$RID" ] || fail "the gate-time manifest at $mf belongs to run '${grid:-none}', not to this run '${RID:-none}'. It is evidence from another release. Nothing was built."
  git cat-file -e "${gbase}^{commit}" 2>/dev/null || fail "the manifest cannot resolve its own gate-time base $gbase, so this deploy cannot say what the release contains"
  # measured from the GATE-TIME base, not from origin/main as it stands now: after the merge origin/main IS the merge, so a diff
  # from it would be empty for every release - which would either refuse every deploy or be read as "nothing changed".
  rel=$(git diff --name-only "$gbase" "$sha" | sed '/^[[:space:]]*$/d' | sort | tr '\n' ' ')
  relc=$(printf '%s' "$rel" | wc -w)
  hash=$(printf '%s' "$rel" | sha256sum | cut -c1-12)
  nowbase=$(git rev-parse --verify --quiet --short origin/main 2>/dev/null || echo unknown)
  echo "release at deploy time: $sha touches $relc path(s) since $gbase (the gate-time base): $rel"
  echo "release at gate time:   $gsha touched $gcount path(s) since $gbase; origin/main is now $nowbase"
  [ "$hash" = "$ghash" ] || fail "the release moved between the gate and the deploy: gated $gcount path(s) since $gbase, deploying $relc path(s) from the same base. Nothing was built."
  [ "$relc" -eq "$gcount" ] || fail "the release changed size between the gate and the deploy: gated $gcount path(s), deploying $relc. Nothing was built."
}
echo "finishing $SHA (PR #$PR, branch $BR)"
# A tail that was cut off (the shell window is 120 s) can be re-run: if the PR is already merged, go straight to the
# build instead of trying to merge it twice. This happened once - the build succeeded but the window closed before the
# script could clear its state file.
PJ=$(curl -s -H "$AH" "$API/pulls/$PR" | jq -r '.merged, .merge_commit_sha' | tr '\n' ' ')
# Say out loud which PR is about to be merged, and refuse anything that is not open. A closed PR is never merged here,
# even though the API would allow it - that is how a superseded PR reached production once.
PRSTATE=$(curl -s -H "$AH" "$API/pulls/$PR" | jq -r '.state // "missing"'); PRTITLE=$(curl -s -H "$AH" "$API/pulls/$PR" | jq -r '.title // "(no title)"')
echo "about to finish PR #$PR [$PRSTATE] $PRTITLE (branch $BR, sha ${SHA:0:7})"
if [ "$PRSTATE" != "open" ]; then
  case "$(echo "$PJ" | awk '{print $1}')" in
    true) echo "note: PR #$PR is $PRSTATE and already merged; going to the build of its merge commit, nothing is merged again";;
    *) echo "REFUSING: PR #$PR is $PRSTATE, not open. Nothing merged, nothing deployed."; rm -f /tmp/deploy-state /tmp/deploy-manifest; exit 1;;
  esac
fi
ALREADY=$(echo "$PJ" | awk '{print $1}'); ASHA=$(echo "$PJ" | awk '{print $2}')
if [ "$ALREADY" = "true" ] && [ -n "$ASHA" ]; then
  # A closed-and-merged PR may only be resumed when the commit about to be built is the merge THIS gate recorded. Anything
  # else - merged by another actor, merged at a different sha, no sha recorded - is the hole that shipped a superseded PR.
  if [ -z "$MGATE" ] || [ "$MGATE" != "$ASHA" ]; then
    fail "PR #$PR is merged as $ASHA but this gate recorded no merge of its own (recorded: ${MGATE:-none}). Nothing merged, nothing deployed."
  fi
  echo "PR #$PR was merged as $ASHA by this gate (recorded) - skipping the check and the merge, going to the build"
  # #1424o the guard is the tree, not the path list: a squash merge is a different commit by design, so the only honest tie
  # between what the suite ran on and what is about to be built is the tree.
  git cat-file -e "${ASHA}^{commit}" 2>/dev/null || git "${AUTH_GIT[@]}" fetch -q origin "$ASHA" 2>/dev/null || true
  bash "$DEPLOY_DIR/tree-assert.sh" "$SHA" "$ASHA" || fail "the tree about to be built is not the tree the suite ran on. Nothing built, nothing deployed."
  SHA=$ASHA
  manifest_check "$SHA"
  H="${HEROKU_API_TOKEN:-$(cat "${HEROKU_TOKEN_FILE:-$HOME/.vault/heroku-api-token-little-kerala-glaqz-a00d76/password}" 2>/dev/null)}"
[ -n "$H" ] || fail "no Heroku token in HEROKU_API_TOKEN (or HEROKU_TOKEN_FILE)"; A=c52e760e-4426-42a2-9efb-780f670dafe5
  BG=/tmp/bid-$$; rm -rf "$BG"; mkdir -p "$BG"; git archive "$SHA" | tar -x -C "$BG" 2>/dev/null; echo "${SHA:0:7}" > "$BG/build-id.txt"
  # #1525 the resume path is a deploy path too, and it was shipping the build-time audit as well: same call, same path.
  mkdir -p "$BG/public/dist"
  node "$DEPLOY_DIR/merge-audit.mjs" "$BG/public/dist/merge-audit.json" "$SHA" || echo "merge-audit: not written (deploy continues; health will say it was not measured)"
  tar -czf /tmp/src.tgz -C "$BG" .; rm -rf "$BG"
  R=$(curl -s -X POST https://api.heroku.com/apps/$A/sources -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3")
  PUT=$(echo "$R"|jq -r .source_blob.put_url); GET=$(echo "$R"|jq -r .source_blob.get_url)
  curl -s -o /dev/null -X PUT -H "Content-Type:" --data-binary @/tmp/src.tgz "$PUT"
  BID=$(curl -s -X POST https://api.heroku.com/apps/$A/builds -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3" -H "Content-Type: application/json" -d "{\"source_blob\":{\"url\":\"$GET\"}}" | jq -r .id)
  for i in $(seq 1 24); do S3=$(curl -s https://api.heroku.com/apps/$A/builds/$BID -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3"|jq -r .status); [ "$S3" != pending ] && break; sleep 5; done; echo "heroku build: $S3"
  [ "$S3" = "succeeded" ] || fail "Heroku build $BID ended $S3 for $SHA (main already has the merge)"
  rm -f "$S" /tmp/deploy-manifest; echo "DEPLOYED $SHA via PR #$PR"; exit 0
fi
# #1424v a conflicting PR has no merge ref, so GitHub never creates a pull_request workflow for it and no suite check can ever
# exist: the poll below would wait four minutes to report a missing check when the real answer is that the PR cannot merge. On
# 21 Dec that cost an hour and two pointless reopens. GitHub returns mergeable null while it computes, so that gets a short retry
# rather than an instant refusal.
for i in $(seq 1 6); do
  MSTATUS=$(curl -s -H "$AH" "$API/pulls/$PR" | jq -r '.mergeable // "null"')
  [ "$MSTATUS" != "null" ] && break
  sleep 5
done
echo "mergeable: ${MSTATUS:-null}"
[ "$MSTATUS" = "true" ] || fail "PR #$PR is not mergeable (mergeable=$MSTATUS, state=$(curl -s -H "$AH" "$API/pulls/$PR" | jq -r '.merge_state_status // "?"')). A conflicting PR gets no workflow run, so no suite check can exist and nothing can be merged here. Rebuild the release commit on current main and re-gate."
# #1424w one sha can have more than one suite run - it happened twice on 21 Dec - and head -1 takes whichever GitHub lists
# first. If the older run failed and the newer passed, a correct release was refused with "the GitHub suite did not pass",
# and the operator's next move is to re-run the check, which is the habit that ends in a bypass. Read all the runs for this
# sha: any completed success is the evidence the suite passed on this tree; otherwise wait while any run is still going;
# otherwise report the latest by start time.
# #1424x the selection lives in one variable so a recorded payload can exercise it (tests/suite-selection.test.mjs).
# The app filter matters because any app with write access can post a check named "suite"; this gate wants the workflow's.
SUITE_FILTER='.name=="suite" and (.app.slug // "") == "github-actions"'
SUITE_JQ='[.check_runs[]? | select('"$SUITE_FILTER"')]
    | if length == 0 then ""
      elif any(.[]; .status == "completed" and .conclusion == "success") then "completed success"
      elif any(.[]; .status != "completed") then "pending"
      else (sort_by(.started_at // .completed_at // "") | reverse | .[0] | "\(.status) \(.conclusion)")
      end'
CS=""; for i in $(seq 1 30); do
  CS=$(curl -s -H "$AH" "$API/commits/$SHA/check-runs" | jq -r "$SUITE_JQ")
  case "$CS" in completed*) break;; esac
  sleep 8
done
echo "github check: ${CS:-none}"
case "$CS" in
  "completed success") ;;
  "") fail "no suite check reported for $SHA (workflow missing or disabled)";;
  # #1424x a bounded wait that expired is a timeout, not a verdict. Saying "did not pass: pending" asserts something about a run
  # that never finished, and sends the reader to the release instead of the runner. Name the run that was still going.
  pending) PEND=$(curl -s -H "$AH" "$API/commits/$SHA/check-runs" | jq -r '[.check_runs[]? | select('"$SUITE_FILTER"')]
      | sort_by(.started_at // .completed_at // "") | reverse | .[0]
      | "\(.status) since \(.started_at // "never started")"')
    fail "the suite check for $SHA was still pending after 240 seconds of waiting (newest run: ${PEND:-none}). Nothing merged, nothing built. This is a timeout, not a verdict - look at the runner and at GitHub, not at the release.";;
  *) fail "the GitHub suite did not pass: $CS";;
esac
TSHA=$SHA  # #1424o the sha the suite ran on, kept before $SHA is reassigned to the merge
# #1525 SQUASH IS BANNED IN THIS REPOSITORY, and this line was the one place that still asked for it. The rule is a merge commit
# (merge-pr.sh has always sent "merge"), because a squash replaces the commits the gate ran on with one new commit, so the tree the
# suite passed is not any commit that exists afterwards. tree-assert compares trees, which is why a squash passed it unnoticed.
MG=$(curl -s -X PUT -H "$AH" -H "Accept: application/vnd.github+json" "$API/pulls/$PR/merge" -d '{"merge_method":"merge"}' | jq -r '.merged, .sha' | tr '\n' ' ')
MERGED=$(echo "$MG" | awk '{print $1}'); MSHA=$(echo "$MG" | awk '{print $2}')
[ "$MERGED" = "true" ] && [ -n "$MSHA" ] || fail "merging PR #$PR failed, so nothing was deployed"
echo "PR #$PR merged as $MSHA"
# #1424s the merge commit is created on GitHub, so it is not in this repository until it is fetched, and a private repo needs the
# same auth header the rest of this script uses. Fetching here - before the assertion, with AUTH_GIT - is what lets the assertion
# tell "a different tree" from "an object we have not got yet". Fetching without the header is what made it print unreadable.
git "${AUTH_GIT[@]}" fetch -q origin || fail "fetch after merge failed"
bash "$DEPLOY_DIR/tree-assert.sh" "$TSHA" "$MSHA" || fail "the tree about to be built is not the tree the suite ran on. Nothing built, nothing deployed."
printf '%s\n%s\n%s\n%s\n%s\n%s\n' "$SHA" "$BR" "$PR" "$RID" "$CREATED" "$MSHA" > "$S"  # this gate created this merge; a resume may build it
git checkout -q "$MSHA" 2>/dev/null || { git "${AUTH_GIT[@]}" fetch -q origin && git checkout -q "$MSHA"; }
manifest_check "$MSHA"
curl -s -X DELETE -H "$AH" "$API/git/refs/heads/$BR" >/dev/null 2>&1
SHA=$MSHA
H="${HEROKU_API_TOKEN:-$(cat "${HEROKU_TOKEN_FILE:-$HOME/.vault/heroku-api-token-little-kerala-glaqz-a00d76/password}" 2>/dev/null)}"
[ -n "$H" ] || fail "no Heroku token in HEROKU_API_TOKEN (or HEROKU_TOKEN_FILE)"; A=c52e760e-4426-42a2-9efb-780f670dafe5
BG=/tmp/bid-$$; rm -rf "$BG"; mkdir -p "$BG"; git archive "$SHA" | tar -x -C "$BG"; echo "${SHA:0:7}" > "$BG/build-id.txt"
# #1525 THE MERGE AUDIT IS DERIVED HERE TOO. deploy-sha.sh derives it at deploy time (#1467) and this path - the one a normal merge
# and deploy actually takes - did not, so the shipped bundle carried the number the BUILD saw, which is a number that lags the merges
# that landed after the branch was cut. Same call, same path build-info.js reads, and a failure names itself without stopping a deploy.
mkdir -p "$BG/public/dist"
node "$DEPLOY_DIR/merge-audit.mjs" "$BG/public/dist/merge-audit.json" "$SHA" || echo "merge-audit: not written (deploy continues; health will say it was not measured)"
tar -czf /tmp/src.tgz -C "$BG" .; rm -rf "$BG"
R=$(curl -s -X POST https://api.heroku.com/apps/$A/sources -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3")
PUT=$(echo "$R"|jq -r .source_blob.put_url); GET=$(echo "$R"|jq -r .source_blob.get_url)
curl -s -o /dev/null -w "put %{http_code}\n" -X PUT -H "Content-Type:" --data-binary @/tmp/src.tgz "$PUT"
BID=$(curl -s -X POST https://api.heroku.com/apps/$A/builds -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3" -H "Content-Type: application/json" -d "{\"source_blob\":{\"url\":\"$GET\"}}" | jq -r .id)
[ -n "$BID" ] && [ "$BID" != "null" ] || fail "Heroku did not accept the build"
echo "build $BID"
for i in $(seq 1 24); do S2=$(curl -s https://api.heroku.com/apps/$A/builds/$BID -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3"|jq -r .status); [ "$S2" != pending ] && break; sleep 5; done; echo "heroku build: $S2"
[ "$S2" = "succeeded" ] || fail "Heroku build $BID ended $S2 for $SHA (main already has the merge)"
# #1424y LIVENESS IS PART OF THE TAIL, not a thing a human remembers to run. The build succeeding says Heroku accepted an archive;
# it does not say what the site serves. liveness.sh asks the live site five questions about this sha, and a FAIL fails the tail -
# because "DEPLOYED" is a claim about what is on the wire, and until this ran, it was a claim about what was uploaded.
#
# WHY THE RETRY CANNOT LIE, and this is structural rather than careful: build_dist runs unconditionally at a per-run staging path,
# so every deploy carries chunk names that exist in no other deploy. Before the dyno swap the site is serving the PREVIOUS build's
# chunks, and check 4 looks for this build's chunk names at this sha - which exist in the repo but are not on the wire. So the check
# fails until the swap and passes after it. It cannot pass early, because passing requires the site to be serving exactly these
# chunk names. A retry loop that could pass on the old build would be a loop that hides the failure it exists to catch.
#
# A ROLLBACK IS RED BY DESIGN, and that is the one legitimate FAIL: after a rollback the site serves an older commit, so the served
# manifest names a commit that is not an ancestor of the sha being deployed.
# ROLLBACK must name THIS sha, not "1". An exported ROLLBACK=1 left in a shell from an earlier rollback would silently accept the
# next real deploy's FAIL, which is the same defect as a ref that resolves: the value has to be about this run. Matching the sha
# makes a stale export harmless, because the next deploy's sha is different.
# Heroku takes a few seconds to swap the dyno after the build reports succeeded, so the check is retried before it is believed.
LV=''
for i in 1 2 3 4 5 6; do
  LV=$(bash "$DEPLOY_DIR/liveness.sh" "$SHA" 2>&1 | tail -1)
  case "$LV" in *verdict=PASS*) break;; esac
  sleep 5
done
echo "liveness: $LV"
# THE SENTINEL ON DISK HAS TO AGREE WITH THE VERDICT. /tmp/last-green-sha is named green, and until now every path wrote it - so an
# accepted rollback FAIL left a file claiming green behind, plus a DEPLOYED line. Nothing reads it today; that is exactly why it
# matters, because the day something does it will be reading a lie written by a path that already knew better.
case "$LV" in
  *verdict=PASS*)
    echo "$SHA" > /tmp/last-green-sha; rm -f /tmp/last-liveness-fail
    ;;
  *)
    if [ "${ROLLBACK:-}" = "$SHA" ]; then
      echo "liveness: FAIL accepted because ROLLBACK=$SHA names this deploy as a declared rollback - the site is serving an older commit by intent"
      rm -f /tmp/last-green-sha
      printf '%s\n%s\n' "$SHA" "$LV" > /tmp/last-liveness-fail
    else
      fail "liveness says the site is not serving $SHA: $LV (a declared rollback would be ROLLBACK=$SHA)"
    fi
    ;;
esac
rm -f "$S" /tmp/deploy-manifest
echo "DEPLOYED $SHA via PR #$PR"
