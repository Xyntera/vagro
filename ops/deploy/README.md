# The deploy gate

These scripts are the gate. Nothing reaches production except a commit that passed the full suite here, then passed the
GitHub `suite` check on a pull request, then merged, and the merged sha is what Heroku builds. They live in the repo because
a gate that only exists in one sandbox is a repair, not a fix: it disappears the first time that sandbox is rebuilt.

## What they guarantee

1. **Nothing is pushed or deployed unless the exact commit passes `node --test`.** The suite runs on an archive of the sha,
   in a clean directory, and the gate refuses on a red suite with no retry-until-pass.
2. **Production is a merged commit, never a local one.** `deploy-pr.sh` opens a PR, waits for the GitHub `suite` check,
   merges it, and `deploy-tail.sh` builds the merged sha.
3. **The deploy branch is rebuilt on `origin/main` before the suite runs**, so the PR is always a fast-forward from main and
   GitHub always schedules the check. A branch cut from a drifted local branch comes out CONFLICTING, and a conflicting PR
   gets no check at all, which is what made the gate unmergeable four times on 14 Dec.
4. **The finish step outlives the shell.** The tail takes about three minutes and a bash window is 120 s, so it runs detached
   in its own session and a second `--resume` joins the running tail instead of starting a second build or a second merge.
5. **A resume never merges a PR this gate did not merge.** The merge sha is recorded in the state file, and a closed-and-
   merged PR is only resumed when that sha matches.

## Use

    ops/deploy/deploy-all.sh "<commit message>"   # half one: build, gate, commit, push, open the PR, stop
    ops/deploy/deploy-all.sh --resume             # half two: finish the recorded run (safe to run again)
    ops/deploy/deploy-sha.sh <sha>                # deploy an already-merged sha directly, when a run lost its state

## Secrets

No token or key is in the repo. The scripts read `GH_TOKEN` and `HEROKU_API_TOKEN` from the environment, falling back to
`GH_TOKEN_FILE` / `HEROKU_TOKEN_FILE` (or the sandbox vault) so the same scripts run here without a token on disk in git.

## Environment

- `VAGRO_REPO` - the working copy (default `/home/sandbox/lw-fresh`)
- `VAGRO_HOME` - where the helper scripts and vault live (default `/home/sandbox`)
- `MAX_RESUME_AGE` - seconds a state file may be resumed after (default 900)
