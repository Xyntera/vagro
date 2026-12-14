#!/usr/bin/env bash
# #397 a deploy that timed out mid-resume used to leave /tmp/deploy-state behind, and every later deploy then refused to
# start until a human deleted the file by hand. That is the wrong failure: it blocks the deploy at the moment nobody is
# watching, and the fix it demands is knowledge only the person who ran it has. The state file is written by this box and
# read by this box, only ever by the same agent, so a file that has sat there longer than a run can possibly last is stale
# by construction. A fresh one is left alone, and the refusal now says the exact command that finishes or clears it.
#
# state file layout (written by deploy-pr.sh): line 2 branch, line 3 PR number, line 5 epoch seconds
#
# Why fifteen minutes: a run here is build + gate + PR + poll + merge + Heroku and has never taken more than about six, a
# resume that times out is exactly what leaves the file behind, only this box writes it and only one deploy runs at a time.
# Known edge, written down on purpose: a deploy that hangs for more than fifteen minutes without finishing would be cleared
# out from under it by the next attempt. The symptom of that would be two interleaved deploys, which is unmistakable. If it
# ever happens, the fix is a lock with a heartbeat - not before, because that complexity has to earn itself.
deploy_state_age() { # $1 = state file -> seconds since it was written, or empty
  local st="$1" ts
  [ -s "$st" ] || return 1
  ts=$(sed -n '5p' "$st" 2>/dev/null)
  case "$ts" in ''|*[!0-9]*) echo ""; return 1 ;; esac
  echo $(( $(date +%s) - ts ))
}

deploy_state_guard() { # $1 = state file, $2 = stale after seconds (default 900) -> 0 proceed, 1 refuse
  local st="$1" stale="${2:-900}" age pr branch
  [ -s "$st" ] || return 0
  pr=$(sed -n '3p' "$st"); branch=$(sed -n '2p' "$st")
  age=$(deploy_state_age "$st")
  if [ -z "$age" ]; then
    echo "CLEARING $st: it has no readable timestamp, so it cannot be a run that is still going. Nothing merged, nothing deployed by this line."
    rm -f "$st"; return 0
  fi
  if [ "$age" -ge "$stale" ]; then
    echo "CLEARING $st: it names PR #$pr on branch $branch and is $((age / 60)) minutes old, longer than a run lasts. A resume that timed out leaves exactly this. Starting fresh."
    rm -f "$st"; return 0
  fi
  echo "REFUSING to start a fresh deploy: $st holds a run from $((age / 60)) minutes ago (PR #$pr, branch $branch)."
  echo "Finish it:  bash ${VAGRO_HOME:-/home/sandbox}/deploy-all.sh --resume"
  echo "Or clear it: rm -f $st   (only if you know that run is dead; a fresh one clears itself after $((stale / 60)) minutes)"
  echo "Nothing merged, nothing deployed."
  return 1
}
