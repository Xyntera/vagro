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

## The build's chunk names are not stable, so a bundle hash is not a liveness proof (2026-12-21, amended 2026-12-22)

The build produces different chunk names for identical source. Two gate runs over the same tree on 2026-12-21 produced two
different sets of `chunk-XXXXXXXX.js` names, with `public/dist/app.js` byte-identical at 521,014 bytes once the names are
normalised. The cause is in the gate rather than in the source: esbuild's chunk hash includes the chunk's path, and `#488` gives
every run its own staging suffix so two runs cannot clobber each other's half-written tree. Identical source therefore produces new
names on every gate run, by design.

Three things follow, and all three are in the loop as it runs today:

- **Every gate run commits a `public/dist` churn.** A typical one is 16 files, 12 insertions and 12 deletions: chunk renames plus
  the references to them in `dist/app.js` and `preload.json`. The served code does not change.
- **A plan-only pull request moves the served bundle.** A document-only change still carries a rebuilt `public/dist`, so the
  bundle's filenames change on merge even though nothing a player runs changed.
- **A raw bundle hash is a proof with a shelf life.** Comparing the hash of the served `/dist/app.js` to the hash of
  `public/dist/app.js` at the merged commit was used to show that #787 and #790 were live. It was true when it was measured, and it
  stops being true at the next rebuild of the same source, because the names move.

### What answers the question now

The bundle carries its own record of where it came from. `ops/deploy/preload-manifest.mjs` writes `dist/preload.json` in the same
step that writes the bundle - `{chunks, built_from, built_at}`, where `built_from` is the commit the build ran from - and
`ops/deploy/liveness.sh <sha>` asks two questions of the live site:

    ops/deploy/liveness.sh <merge-sha>          # exit 0 PASS, 1 FAIL, 2 usage

1. **Did the code that produced the served bundle come from this history?** `built_from` must be the sha or an ancestor of it. A
   manifest that cannot name a commit is a FAIL, not a pass with a caveat.
2. **Is the served bundle that commit's?** `/dist/app.js` compared with `public/dist/app.js` at the sha, chunk names normalised, so
   a rename cannot fail it and a code change cannot pass it.

It prints one line - `liveness sha=... built_from=... built_at=... chunks=N app=match verdict=PASS` - so the deploy tail can quote
it. `built_from` is the source commit, not the merge sha: the gate commits the source, builds, then commits the dist, so the sha
that finally merges is one commit later than the one the bundle was built from. That is why the check is "this sha or behind it"
rather than equality.
