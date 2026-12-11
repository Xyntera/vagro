# How a change reaches production

1. The change is committed locally, with the built `public/dist` and `public/style.min.css` rebuilt from source in the same commit.
2. The full suite runs on that exact commit in a clean export of it (`node --test`). A red suite stops everything here.
3. The gate pushes the commit to a `deploy/<sha>` branch and opens a pull request against `main`.
4. GitHub runs the same suite as a check named `suite`. `main` requires that check, so a red or missing check cannot merge.
5. The gate merges the pull request and deploys the merged commit to Heroku.

Nobody pushes to `main` directly. If the loop breaks, the fallback is to turn off the pull-request requirement on `main`,
deploy with the old script, and fix the loop before turning it back on.
