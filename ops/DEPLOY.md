# How a change reaches production

1. The change is committed locally, with the built `public/dist` and `public/style.min.css` rebuilt from source in the same commit.
2. The full suite runs on that exact commit in a clean export of it (`node --test`). A red suite stops everything here.
3. The gate pushes the commit to a `deploy/<sha>` branch and opens a pull request against `main`.
4. GitHub runs the same suite as a check named `suite`. `main` requires that check, so a red or missing check cannot merge.
5. The gate merges the pull request and deploys the merged commit to Heroku.

Nobody pushes to `main` directly. If the loop breaks, the fallback is to turn off the pull-request requirement on `main`,
deploy with the old script, and fix the loop before turning it back on.

## What `main` enforces now
- No direct pushes, administrators included.
- A pull request is required. The approval count is zero on purpose: there is one maintainer, so the gate's own PR is the review record.
- The check named `suite` (GitHub Actions, `.github/workflows/suite.yml`) must pass on the head commit.
- Force pushes and branch deletion are off.

## Reviews before merging
Every pull request gets its Codex review read before it merges, including the ones this agent opens itself. The review lands a
few minutes after the PR opens; read `pulls/<n>/comments` for inline findings and the issue comments for the review state,
fix anything real, and push again before merging. A review that lands after a merge is an incident: it gets fixed in the next
ship, with a note to the maintainer.

### When the reviewer is unavailable
A change may merge without its review only when all three hold:
- it is small and mechanical,
- it fixes a finding the reviewer itself raised,
- the full suite covers it and is green on that commit.

Anything bigger waits for the review to be available. When the exception is used, post the full diff in the PR with a
line-by-line note on what each line changes and why, so a written self-review is on the record, and run the review on that
commit when the reviewer is available again. If it then finds something, that is an incident under the rule above.

## If the loop is ever blocked
Turn the pull-request requirement off on `main`, deploy with `/home/sandbox/deploy.sh`, and turn it back on once the cause is fixed.
A blocked loop is worse than a sloppy merge, so the fallback is written down here rather than remembered.

## The share card's camera numbers
Measured on the live frame, not assumed: the Westerkerk stands 17.5 m to its crown. The card's camera sits 30 m out from the
landmark square (0,-26), 9.5 m up, aimed at 9.8 m, with a 42 degree field of view, which covers about 19 m of height and leaves
a strip of sky above and a strip of ground below. Change one number at a time: narrowing the field of view while backing the
camera off cancels out, which cost several passes on the first card.

## A required check that fails on a green commit

2026-12-12: PR #235 came back `suite failure` on a commit whose suite was 254 pass / 0 fail locally; a re-run of the same
commit, no code change, passed and merged. A required check that goes red on green code teaches everyone to press re-run,
and pressing re-run is how a real failure gets waved through. When it happens: read the failing job's log before re-running.
If the log shows no failing test, re-run once and record it here. If it happens twice on different commits, the workflow
itself is wrong (runner image, install step, or the summary grep in suite.yml) and that is a fix, not a re-run. Same class
as the exit-code bug: a verdict that is not the thing it claims to measure.

## Check main's head before you deploy (2026-12-12)

The gate deploys the merge of its own PR. That is not the same as deploying main. On 2026-12-12 PR #237 was merged by
the glaqz account 94 seconds after it opened, without review, and the site kept running the older commit for over an
hour: the chunks that PR added returned 404 from www.vagro.xyz. The fix is one check before every deploy:

    git fetch origin main && git log --oneline -1 origin/main

If main is ahead of the sha you are about to deploy, do not deploy on top of it blind. Read the commits that landed
(diff them), rebuild the served bundle from main's source rather than trusting any committed dist, deploy that, then
verify the new code is really in the served file (grep a string from the change in the live bundle) and boot the site.
That is what #441d did, merged as d41483a.

A merge from a write-level collaborator can also land while a deploy is in flight, so re-check main's head between
half one and half two, not only at the start.

## #416 the gate finishes itself

Two failures cost four deploys on 14 Dec, and both had the same shape: the gate needed a person to finish what it started.

**The finish step outlives the shell.** The tail (check-run poll, merge, Heroku build) takes about three minutes and a bash
window here is 120 s, so it was killed mid-flight every time. `--resume` now starts the tail detached in its own session
(`setsid`), writes `/tmp/deploy-tail.pid` and `/tmp/deploy-tail.log`, and polls it for 96 s before returning. A second
`--resume` while a tail is alive joins the running one instead of starting another, so a timeout cannot produce two builds
or two merges. The tail was already resumable at every stage - it re-reads `/tmp/deploy-state`, skips a merge it already
made, and goes straight to the build - so the only thing missing was a process that could survive the window closing.

**The deploy branch is rebuilt on origin/main.** A deploy branch cut from a local branch that has drifted comes out
CONFLICTING, the gate cannot merge its own PR, and the work lands by hand. `deploy-pr.sh` now checks whether `origin/main`
is an ancestor of the deploy commit and rebases onto it *before* the suite runs, so the sha that is gated is the sha that is
pushed and the PR is always a clean fast-forward. If it will not rebase cleanly the gate stops before opening a PR.
