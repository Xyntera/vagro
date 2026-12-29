#!/bin/sh
# #1512 PUSH A BRANCH, NEVER MAIN. Main carried a red commit for five minutes on 29 Dec because landing through a branch, a gate
# and a merge was something to remember rather than something that refuses. This is the refusal, and it is the only push entry
# point: `ops/deploy/push.sh <branch> [git-push-args...]`.
#
# Two things it has to do that a .git/hooks/pre-push does not:
#   1. This environment injects GIT_CONFIG_PARAMETERS with core.hookspath=/dev/null, so git hooks do not run here at all. The
#      value is cleared for this invocation, which is why the hook (ops/deploy/pre-push-refuse-main.sh) can still do its job.
#   2. It refuses on the DESTINATION, before git is invoked, so a typo cannot depend on a hook being installed and executable.
set -eu
ref="${1:-}"; [ -n "$ref" ] || { echo "usage: ops/deploy/push.sh <branch> [git push args...]" >&2; exit 2; }
shift # the branch is the refspec, so it must not also arrive through "$@"
case "$ref" in
  main|refs/heads/main|refs/heads/main:*|*:refs/heads/main|*:main)
    echo "push.sh: refusing to push to main. Land it on a branch, run the gate, then merge (ops/deploy/merge-pr.sh)." >&2
    exit 1 ;;
esac
T=$(cat /home/sandbox/.vault/github-little-world-sui-push-token-dfd70d/password)
cd "$(git rev-parse --show-toplevel)"
GIT_CONFIG_PARAMETERS='' git push "https://x-access-token:$T@github.com/Xyntera/vagro.git" "HEAD:refs/heads/$ref" "$@"
