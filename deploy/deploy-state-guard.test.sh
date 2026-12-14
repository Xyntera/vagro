#!/usr/bin/env bash
# #397 the deploy-state guard, tested against a temporary path. It must never touch /tmp/deploy-state: a test that touches
# the live lock file is a test that can block the thing it is testing.
set -u
. "$(dirname "$0")/deploy-state-guard.sh"
DIR=$(mktemp -d); ST="$DIR/state"; pass=0; fail=0
ok() { if [ "$1" = "$2" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL $3: got $1 want $2"; fi; }

# 1. no state file: proceed, silently
out=$(deploy_state_guard "$ST" 900); rc=$?
ok "$rc" 0 'no state proceeds'
ok "$out" '' 'no state says nothing'

# 2. a fresh state file: refuse, keep it, and name both commands
printf 'run\nbranch\n396\nsha\n%d\n' "$(date +%s)" > "$ST"
out=$(deploy_state_guard "$ST" 900); rc=$?
ok "$rc" 1 'fresh state refuses'
ok "$([ -f "$ST" ] && echo kept)" kept 'fresh state is kept'
case "$out" in *'--resume'*) ok yes yes 'refusal names --resume';; *) ok no yes 'refusal names --resume';; esac
case "$out" in *"rm -f $ST"*) ok yes yes 'refusal names the rm';; *) ok no yes 'refusal names the rm';; esac

# 3. a state file older than the window: clear it and proceed
printf 'run\nbranch\n396\nsha\n%d\n' "$(( $(date +%s) - 1200 ))" > "$ST"
out=$(deploy_state_guard "$ST" 900); rc=$?
ok "$rc" 0 'stale state proceeds'
ok "$([ -f "$ST" ] && echo kept || echo gone)" gone 'stale state is cleared'
case "$out" in CLEARING*) ok yes yes 'stale state says it cleared';; *) ok no yes 'stale state says it cleared';; esac

# 4. an unreadable timestamp: cannot be a live run, so clear it and proceed
printf 'run\nbranch\n396\nsha\nnotanumber\n' > "$ST"
out=$(deploy_state_guard "$ST" 900); rc=$?
ok "$rc" 0 'junk timestamp proceeds'
ok "$([ -f "$ST" ] && echo kept || echo gone)" gone 'junk timestamp is cleared'

# 5. exactly at the boundary: at the window it is stale, one second under it is live
printf 'run\nbranch\n396\nsha\n%d\n' "$(( $(date +%s) - 900 ))" > "$ST"
deploy_state_guard "$ST" 900 >/dev/null; ok "$?" 0 'at the window it clears'
printf 'run\nbranch\n396\nsha\n%d\n' "$(( $(date +%s) - 899 ))" > "$ST"
deploy_state_guard "$ST" 900 >/dev/null; ok "$?" 1 'one second inside the window it refuses'

# 6. the live lock file is never touched by any of this
[ -f /tmp/deploy-state ] && before=$(md5sum /tmp/deploy-state | cut -d' ' -f1) || before=absent
deploy_state_guard "$ST" 900 >/dev/null; deploy_state_guard "$ST" 900 >/dev/null
[ -f /tmp/deploy-state ] && after=$(md5sum /tmp/deploy-state | cut -d' ' -f1) || after=absent
ok "$after" "$before" 'the real /tmp/deploy-state is untouched'

rm -rf "$DIR"
echo "deploy-state-guard: pass=$pass fail=$fail"
[ "$fail" = 0 ]
