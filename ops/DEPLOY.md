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
