#!/bin/sh
# #1512 REFUSE A PUSH THAT TARGETS MAIN. Main carried a red commit for five minutes tonight because the branch flow was
# something to remember rather than something the machine enforces. This is the machine's half: every commit reaches main
# through a branch, a gate and a merge, and a direct push is refused here with the reason rather than silently allowed.
# Install with: cp ops/deploy/pre-push-refuse-main.sh .git/hooks/pre-push && chmod +x .git/hooks/pre-push
refused=0
while read -r local_ref local_sha remote_ref remote_sha; do
  case "$remote_ref" in
    refs/heads/main)
      echo "pre-push: refusing to push to main. Land it on a branch, run the gate, then merge (ops/deploy/merge-pr.sh)." >&2
      refused=1
      ;;
  esac
done
exit "$refused"
