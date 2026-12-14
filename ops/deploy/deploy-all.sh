#!/bin/bash
DEPLOY_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)  # #416 the gate calls its own copies, not whatever sits in the home directory
# One command for the whole deploy.
#   deploy-all.sh "<commit message>"   half one: build, gate, commit, push, open the PR, record state, stop.
#   deploy-all.sh --resume             half two: finish the run recorded in /tmp/deploy-state (poll, merge, Heroku).
# Resuming is OPT-IN. A plain call never reads the state file: on 2026-12-13 a plain call four minutes after a half-one
# silently resumed that run and merged a PR nobody meant to merge, because a run id written by a previous run is younger
# than any timeout and looks exactly like the current one. A timeout cannot close that hole; only an explicit flag can.
# Every invocation prints what it is about to do before it does anything, so the mistake is visible in the output.
ST=/tmp/deploy-state
MODE=fresh
if [ "$1" = "--resume" ]; then MODE=resume; shift; fi
DIRTY=$(cd ${VAGRO_REPO:-${VAGRO_HOME:-/home/sandbox}/lw-fresh} && git status --porcelain | wc -l | tr -d ' ')
HEAD=$(cd ${VAGRO_REPO:-${VAGRO_HOME:-/home/sandbox}/lw-fresh} && git log --oneline -1)
if [ "$MODE" = resume ]; then
  [ -s "$ST" ] || { echo "REFUSING to resume: $ST does not exist, so there is no run to finish. Nothing merged, nothing deployed."; exit 1; }
  PR=$(sed -n '3p' "$ST"); SHA=$(sed -n '1p' "$ST"); BR=$(sed -n '2p' "$ST")
  echo "about to RESUME run $(sed -n '4p' "$ST"): PR #${PR:-?} branch ${BR:-?} sha ${SHA:-?} (state written $(( $(date +%s) - $(sed -n '5p' "$ST") ))s ago)"
  echo "tree: $DIRTY modified path(s); HEAD $HEAD"
  if [ "$DIRTY" -ne 0 ]; then
    echo "REFUSING to resume: the tree has $DIRTY uncommitted path(s). A resume switches and merges branches, so it needs a clean tree. Commit or stash them, then run --resume again. Nothing merged, nothing deployed."
    exit 1
  fi
  RID=$(sed -n '4p' "$ST"); CREATED=$(sed -n '5p' "$ST"); NOW=$(date +%s)
  case "$RID" in run-*) ;; *) echo "REFUSING to resume: $ST carries no run id, so it was not written by this gate. Delete $ST and run half one with a message."; exit 1;; esac
  case "$CREATED" in ''|*[!0-9]*) echo "REFUSING to resume: $ST carries no creation time. Delete $ST and run half one with a message."; exit 1;; esac
  AGE=$(( NOW - CREATED ))
  if [ "$AGE" -gt "${MAX_RESUME_AGE:-900}" ]; then
    echo "REFUSING to resume: $ST is ${AGE}s old (limit ${MAX_RESUME_AGE:-900}s). Check 'git log --oneline -1' and 'gh pr list --state open', then delete $ST and run half one with a message."
    exit 1
  fi
  # #416 the tail takes about three minutes (check-run poll, merge, Heroku build) and a bash window here is 120 s, so it
  # used to be killed mid-flight and the deploy then had to be finished by hand. It runs detached now, in its own session,
  # and this call polls it briefly instead of being it. A second --resume while a tail is alive joins the running one
  # rather than starting another, so a timeout can never produce two builds or two merges.
  PIDF=/tmp/deploy-tail.pid; LOG=/tmp/deploy-tail.log
  # #421 a killed tail can leave its pidfile behind, and the pid may be reused by anything - so the check is on what the
  # process actually is, not on whether some process answers to that number. A resume that silently does nothing while
  # looking healthy is the same class of bug as the unauthenticated fetch: trusting a proxy for the thing itself.
  # #437 fail closed: if ps is missing or errors we cannot prove the tail is dead, and starting a second tail is the
  # double-merge this guard exists to prevent. Only an explicit "no such process" counts as dead.
  tail_alive() {
    [ -s "$PIDF" ] || return 1
    local p; p=$(cat "$PIDF")
    if kill -0 "$p" 2>/dev/null; then
      ps -p "$p" -o args= 2>/dev/null | grep -q 'deploy-tail.sh' && return 0
      # the pid answers but is not a tail: it was reused, so the tail is gone
      return 1
    fi
    # kill -0 failed: either the process is gone (dead) or we cannot signal it. If ps cannot tell us, assume alive.
    if ps -p "$p" -o pid= >/dev/null 2>&1; then return 1; fi   # ps ran and found nothing: dead
    echo "cannot prove tail pid $p is dead (ps unavailable); treating it as alive to avoid a second tail" >&2
    return 0
  }
  if tail_alive; then
    echo "a tail is already running (pid $(cat "$PIDF")); joining it, log $LOG"
  else
    : > "$LOG"
    setsid bash "$DEPLOY_DIR/deploy-tail.sh" >> "$LOG" 2>&1 < /dev/null &
    echo $! > "$PIDF"
    echo "tail started detached (pid $!), log $LOG"
  fi
  for i in $(seq 1 24); do
    sleep 4
    tail_alive || break
  done
  tail -6 "$LOG"
  if tail_alive; then
    echo "still running after 96s: the tail survives this shell ending. Run deploy-all.sh --resume again to join it, or read $LOG."
  else
    rm -f "$PIDF"
    echo "tail finished; state file: $( [ -s /tmp/deploy-state ] && echo present || echo cleared )"
  fi
  exit 0
fi
[ -n "$1" ] || { echo "usage: deploy-all.sh \"<commit message>\"   |   deploy-all.sh --resume"; exit 1; }
. "$DEPLOY_DIR/deploy-state-guard.sh"
deploy_state_guard "$ST" 900 || exit 1
echo "about to START a fresh deploy: tree has $DIRTY modified path(s), HEAD $HEAD; it will build, gate, commit, push, open a PR and stop"
STOP_AFTER_PR=1 bash "$DEPLOY_DIR/deploy-pr.sh" "$1" || exit $?
if [ -s /tmp/deploy-state ]; then echo "--- half one done; run: deploy-all.sh --resume"; fi
