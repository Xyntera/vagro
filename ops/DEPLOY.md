# How a change reaches production

1. The change is committed locally in two commits: the source half (including the rebuilt `public/style.min.css` and the
   generated credits page), then the built `public/dist`. The source is committed **before** the bundle is built, because the
   bundle records the commit it was built from and a build on a dirty tree would record the commit before the change.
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
`ops/deploy/liveness.sh <sha>` asks five questions of the live site:

    ops/deploy/liveness.sh <merge-sha>          # exit 0 PASS, 1 FAIL, 2 usage

1. **Does the manifest name a commit, by sha?** Forty hex characters. A ref like `main` resolves, so anything else is a FAIL -
   otherwise a manifest could name nothing checkable and still pass an ancestry test.
2. **Is that commit in this history, and is it this sha or behind it?** `built_from` must be the sha or an ancestor of it.
3. **Did the source change after the build?** `git diff --name-only built_from..sha -- public ':!public/dist'` must be empty. If a
   file the bundle is built from changed between the build and the merge, the served bundle is missing that change while the sha
   says otherwise. `public/dist` is the build's own output and is expected to differ; docs and ops never enter the bundle.
4. **Do the bundle's own imports exist at this sha?** Every `chunk-*.js` name the served `app.js` references must be a file in
   `public/dist` at the sha. **This is the check the first version was missing.** It normalised chunk names away and then compared,
   which erases the only signal that says *which* build is being served: the live manifest named `c4d70944` while the served bundle
   was built from a later commit, and both passed. Now `c4d70944` fails on thirteen chunk names that do not exist there.
5. **Is the served manifest the committed one, and the served code that commit's code?** The manifest's chunk list is compared with
   the committed manifest's list, and `/dist/app.js` is compared with `public/dist/app.js` at the sha after normalising chunk names
   - names are the identity check above, this is the body check, so a rename cannot fail it and a changed line cannot pass it.

It prints one line - `liveness sha=... built_from=... built_at=... chunks=N app=match verdict=PASS` - so the deploy tail can quote
it. `built_from` is the source commit, not the merge sha: the gate commits the source, builds, then commits the dist, so the sha that
finally merges is one commit later than the one the bundle was built from. That is why the ancestry is "this sha or behind it"
rather than equality.

**What it does not prove, and this matters more than what it does:**

- **It proves the bundle, and says nothing about `server.js`.** The manifest and the chunks describe the client. A server change
  that never touched `public/` would pass liveness on any sha in history. Server behaviour is the suite's business, not this check's.
- **A rollback is a red liveness by design.** Roll back to an older sha and the served manifest will name a commit that is not an
  ancestor of the sha you ask about - FAIL, correctly, because the site is not serving that commit. Do not read a red liveness after
  a rollback as a broken deploy; read it as "this is not the sha you asked about".
- **It cannot see a cached copy.** It asks one host for two files. A CDN serving a stale `app.js` with a fresh manifest is outside
  what this can tell you.

**Who runs it and when:** whoever deploys, immediately after the deploy, and the line goes in the deploy tail with the merge sha.
Before a deploy, `git fetch origin main && git log --oneline -1 origin/main` still applies (see the section below); liveness is the
after-the-fact check, not a replacement for knowing what you deployed.

## The database connection's TLS (pin, and how to undo it)

`ssl: { rejectUnauthorized: false }` encrypts the connection and accepts **any** certificate on the other end, so anything that can
answer on the database host and port is trusted with every query. Since #1435 the settings come from `pg-ssl.js`, and the pin is a
**config value**, not a code change:

| `PGSSL_CA` | `PGSSL_VERIFY` | `PGSSL` | what the connection does |
|---|---|---|---|
| unset | unset | unset | `{ rejectUnauthorized: false }` — today's behaviour, unchanged |
| the CA PEM (or a path to it) | unset | unset | verifies the certificate against that CA and refuses anything else |
| set | `off` | unset | back to `{ rejectUnauthorized: false }` **without a deploy** |
| any | any | `false` | no TLS at all (local socket only) |

A PEM can live in one config line with literal `\n`. A path that does not resolve is treated as no CA — a pin with nothing to pin
is not attempted, because turning verification on with no CA takes the site down on the next deploy.

**To turn it on:** put the CA in `PGSSL_CA`, deploy nothing, restart the dyno, and watch the health check and the postgres idle
errors. **To undo it:** `PGSSL_VERIFY=off` and restart. **Rollback of last resort:** unset `PGSSL_CA`.

**What is not proven yet:** the CA's source is not pinned here. It has to be read from the Heroku Postgres credentials for this
app before the value is set, and the certificate the server presents has to be checked against it. Until that happens the pin is
implemented, tested and off.

### The certificate this database actually presents (checked 23 Dec 2026)

- leaf CN: `ier1k5bjs7m7co.czrs8kj4isg7.us-east-1.rds.amazonaws.com` — **a different cluster host from the one dialled**, so a
  CN-based check fails while the SAN check passes. Only the SAN path works here.
- leaf SAN: `DNS:ier1k5bjs7m7co…`, `DNS:cb2hoo1mhri2v2.cluster-czrs8kj4isg7.us-east-1.rds.amazonaws.com` (the host in
  `DATABASE_URL`), `DNS:cb2hoo1mhri2v2.cluster-ro-…`
- issuer: `Amazon RDS us-east-1 Subordinate CA RSA2048 G1`, which chains to `Amazon RDS us-east-1 Root CA RSA2048 G1`
- leaf valid 2026-08-13 → 2027-08-13

`checkServerCert(leafPem, host)` in `pg-ssl.js` answers the hostname question from the certificate the server presents. Verified
against this database before the pin was set: `openssl verify -CAfile root.pem -untrusted inter.pem leaf.pem` → `leaf.pem: OK`,
and a real `pg` connect with `{ca: root, rejectUnauthorized: true}` → `{"ok":1}`.

**Rotation:** the leaf expires in August 2027 and Amazon rotates the RDS CA before that. When it does, the pin fails closed — the
site stops connecting — and the rollback is `PGSSL_VERIFY=off` while the new root is fetched and verified.

## Undoing a bad prune (written 23 Dec 2026, because nobody had written it down)

The retention sweep (`prune.js`, merged in #854, its second read in #855) deletes rows from `positions`, `funnel_sessions` and
`join_views`. **There is no restore path today.** This section says so plainly and records what an operator would actually do, so
the next person does not have to work it out during an incident.

### What it deletes, and the default that bounds it

| rule | table | keeps | rows it owns |
| --- | --- | --- | --- |
| `positions:rig` | positions | 24 hours | `test_marker LIKE 'rig%'` |
| `positions:orphan` | positions | 24 hours | no `players` row |
| `positions:player` | positions | 14 days | `test_marker IS NULL` |
| `funnel_sessions:rig` | funnel_sessions | 7 days | `test_marker LIKE 'rig%'` |
| `funnel_sessions:player` | funnel_sessions | 90 days | `test_marker IS NULL` |
| `join_views:rig` | join_views | 7 days | `rig` |
| `join_views:unmarked` | join_views | 180 days | `NOT rig` |

`players` is not in the file. **The sweep is a dry run unless `PRUNE=1`** — production does not set it, so today the sweep counts
and deletes nothing. Check that before anything else: `heroku config:get PRUNE --app vagro` must print nothing.

### Why there is no restore path

- **No script.** `ops/` has no `pg_dump` or `pg_restore` wrapper, and nothing in `tests/` exercises a restore. Fifteen candidate
  paths were searched across `ops/` and `tests/` on 23 Dec and none of them restores a row.
- **The plan offers no fork and no rollback.** The database is `heroku-postgresql:essential-0`
  (`postgresql-dimensional-26898`). Heroku's plan comparison lists Essential as Fork **No**, Follow **No**, Rollback **No**, HA
  **No** (https://devcenter.heroku.com/articles/heroku-postgres-plans, checked 23 Dec 2026). Standard has a 4-day rollback;
  Essential has none.
- **No backups are reachable for this addon. Checked 23 Dec 2026, not assumed.** The Heroku CLI is not installed on the box, so the
  answer came from the same API `heroku pg:backups` calls, with the app's own token:
  - `GET https://api.data.heroku.com/client/v11/databases/3cdedd18-a17f-4850-a999-c4c23652dfaf/backups` → **404 `{"id":"not_found",
    "message":"Not found."}`**
  - `GET …/backups/schedules` → **404, the same shape**
  - the addon's own `info` block reports `Fork/Follow: Unsupported`, `Rollback: Unsupported`, `Continuous Protection: On`.
  Read together: continuous protection is on as a disaster-recovery mechanism on Heroku's side, and there is **no self-service
  backup, no fork, and no rollback**. Recovery would be a Heroku support action, and what that costs or guarantees is not something
  this repository can state.
- **What enabling backups would cost:** `essential-0` is **$5/month**; the tier with fork, follow and a 4-day rollback is
  `standard-0` at **$50/month** — **+$45/month** (https://www.heroku.com/pricing, checked 23 Dec 2026). Heroku's PGBackups page
  describes automatic backups as coming with Standard tier or higher. This is a spending decision and it has not been made.

### What an operator does today, in order

1. **Stop the deleting.** `heroku config:unset PRUNE --app vagro` (or confirm it was never set). Nothing else matters while the
   next run is still armed.
2. **Find out what copies exist.** `heroku pg:backups --app vagro` and `heroku pg:backups:schedules --app vagro`. If both answer
   "not found" or "not available", there is no copy and step 3 is the whole recovery.
3. **If there is no copy, the rows are gone.** Say that to whoever is waiting rather than spending an hour looking. What survives:
   - the sweep's own log line per rule (`prune sweep <rule>: N row(s) past <keep>, M deleted`) — counts, never ids;
   - the second read's `STILL PAST THE WINDOW` line, which says what the delete did not take;
   - `/api/health` → `dbPrune` (`runs`, `failures`, `lastOkAt`, `lastError`), which says whether a run happened at all.
   None of these can rebuild a row. `positions` and `funnel_sessions` are instrumentation: losing them costs measurement, not
   player state. `players` is never touched by this sweep.
4. **If a copy does exist**, restore it into a **scratch database** first (`heroku pg:backups:restore <backup> <target> --app
   vagro`), compare row counts against the counts in step 3's log lines, and only then decide whether to restore over the live one.
   A restore over the live database also reverts every write since the backup, which is a bigger incident than the prune.

### What would make this safe, and is not built

A scheduled `pg_dump` written somewhere outside the database, and a rehearsal that restores it into a scratch database and asserts
the row counts come back. **The test the review asked for cannot exist until that does**: a test that takes a pruned row set,
restores it and asserts the rows return needs a restore to call. Writing the test first would mean asserting that a function
exists, which is the check that could not see what it claimed to cover — the exact failure this codebase keeps finding.
