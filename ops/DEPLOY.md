# How a change reaches production

## The state of the gate from 23 December 2026 (CI absent)

GitHub Actions stopped on 23 December with a billing failure: the job never starts, so every head's check is `failed:` and no merge
can pass the normal path. The decision was to keep building rather than pay or make the repository public.

**So for the duration: the local gate is the merge gate.** CI is absent, not failing; the reviewer still reads every change from file
contents at a sha, and it is now the only check in this pipeline that is not the machine that wrote the code. Every merge made this
way carries `CI-absent: true`, the reason and the gate line in its commit body, and `ops/deploy/merge-pr.sh --no-ci` refuses without
all three plus a fresh `GATE GREEN for <sha>` on the exact head.

**The exception expires on 2 January 2027 whether or not CI is back.** It also stops the moment CI returns. A temporary exception that
can be renewed is a permanent exception with paperwork.

**What this costs, stated rather than implied:** the local gate runs on the machine that wrote the change. Every failure of 23 December
- a fixture that existed only in the author's clone, a check that ran in a `git archive` with no `.git`, a test that read history and
did not know where the repository was - was green locally and wrong everywhere else. `tests/1460a` is the answer to that class, and it
is the reason the local gate is still worth something: it runs each artifact where its input is missing and requires it to block.

## A proof that depends on something only the prover can see (23 Dec 2026)

Eleven words for the whole of 23 December, and they belong above every other rule here, because every failure that day was one
shape and this is its shortest name.

Eight times a check reported clean while the thing it was checking was outside what it could see: a test file reported as relaxed
that was byte-identical; a fixture presented as the pre-#865 line with the alternation taken out; a commit titled "the pin lint
cannot be built" that kept the lint; a merge that re-added both files it was meant to delete; a commit-message check that exited
**0** on a commit it could not read, because the gate runs from `git archive` and there is no `.git` in it; a merge that ran after
a poll whose answer nobody consumed; a CI that was red because a fixture commit **existed only in the prover's clone**; and a
branch protection with `contexts: ["suite"]` and `enforce_admins: false`, where the required check was real and the account doing
the merging held the documented exception.

The purest case is `7bb21de8`: the gate was not wrong. It was answering a question about a repository that only one machine had.

**What enforces what, named rather than implied.** The `suite` status check on `main` is enforced in GitHub - once
`enforce_admins` is on, a merge with a red or missing check is refused by the API itself, whatever command anyone types. The second
read is a convention held by the reviewer and the main agent, and nothing in this repository can enforce it. `merge-pr.sh` is the
normal path for a merge and it reads the verdict before merging, but nothing forces anyone to run it. The protection is the control;
the script is the convenience; the second read is discipline. Anyone reading this should be able to tell which of the three is
holding the line at any moment.

**Rules that judge text fail; rules that run the artifact against the absence case hold.** This is the more important of the two
rules, because it is the one that generalises. The pin lint could not be built: deciding *which* pins are wrong is ownership, and
ownership is not in the text. What can be decided is behavioural - **take the artifact somewhere its input is missing and require it
to block, in its own words.** `tests/1460a` does exactly that: it runs every artifact that reads git history in a directory with no
`.git` and no `VAGRO_GIT_REPO`, requires a non-zero exit and a message that names the problem, and greps `tests/` and `ops/` so an
artifact that invokes git cannot be silently left out of the table. All three of the day's occurrences are caught by that one test,
and none of them were caught by any rule written about text.

**The rule that follows, and it is the same rule as the field rule below: the artifact answers, not the message.** A check must be
able to say "I could not look" and have that be a block in its own words, never a pass. A fixture must carry its own history, not
name a commit only the author can resolve. A required check is only required if it binds the account that merges. And a number that
can only say a count will eventually say the wrong one.

1. The change is committed locally in two commits: the source half (including the rebuilt `public/style.min.css` and the
   generated credits page), then the built `public/dist`. The source is committed **before** the bundle is built, because the
   bundle records the commit it was built from and a build on a dirty tree would record the commit before the change.
2. The full suite runs on that exact commit in a clean export of it (`node --test`). A red suite stops everything here.
3. The gate pushes the commit to a `deploy/<sha>` branch and opens a pull request against `main`.
4. GitHub runs the same suite as a check named `suite`. `main` requires that check, so a red or missing check cannot merge.
5. The gate merges the pull request and deploys the merged commit to Heroku.

`ops/deploy/deploy-sha.sh` deploys an already-merged sha and does not consult the check itself: it is **downstream of the gate by
construction**, not unguarded. It is what deploys a merge the gate already made, and it is why a resume after a lost state file is
still deploying a commit a check has judged.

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

## A field must exist on every branch of a response (23 Dec 2026)

**A field must exist on every branch of the response, and must be able to say "not measured". Anything that can only say a number
will eventually say a wrong one.**

Three times in one afternoon, in three different shapes, all mine:

- `db` was on the failing health body and not on the healthy one, so `db: null` read as "no probe" when the probe was fine;
- `rowsExcludedAsRig` answered `{0,0,0}` when its query failed — byte-identical to an empty database, in the field whose entire
  purpose was to separate "no rows yet" from "not measured";
- and the outer catch of the same route omitted the field instead of nulling it, so "not measured" was zeros in one branch and
  absent in the other.

The rule that prevents all three: **a value that cannot be measured is `null`, never a zero, and it is present in every branch.**
A number that is missing and a number that is zero are the same thing to every reader who was not there when it was written.

## `rowsExcludedAsRig` reads `null` in production, and that is deliberate

`/api/people` carries the per-table rig/player split only to a caller presenting `OPERATOR_TOKEN` in `x-operator-token`. **No token
is configured, so the field is `null` for everyone.** That is not a broken field and not a pending setup: there is no operator
dashboard, and the one person who needs the split has the database. The question is answered in SQL, not on an endpoint:

```sql
SELECT 'players' AS t, count(*) FILTER (WHERE test_marker IS NOT NULL) AS rig,
       count(*) FILTER (WHERE test_marker IS NULL) AS unmarked, 0 AS orphan, count(*) AS total FROM players
UNION ALL
SELECT 'funnel_sessions', count(*) FILTER (WHERE p.id IS NOT NULL AND p.test_marker IS NOT NULL),
       count(*) FILTER (WHERE p.id IS NOT NULL AND p.test_marker IS NULL),
       count(*) FILTER (WHERE p.id IS NULL), count(*) FROM funnel_sessions r LEFT JOIN players p ON p.id = r.player_id
UNION ALL
SELECT 'positions', count(*) FILTER (WHERE p.id IS NOT NULL AND p.test_marker IS NOT NULL),
       count(*) FILTER (WHERE p.id IS NOT NULL AND p.test_marker IS NULL),
       count(*) FILTER (WHERE p.id IS NULL), count(*) FROM positions r LEFT JOIN players p ON p.id = r.player_id;
```

**The `orphan` column is the point of the LEFT JOIN.** It is the number an INNER JOIN hides: on 23 Dec 2026 it was **7,476 of
8,783 `positions` rows** — 85% of the table belonged to player ids with no `players` row, and the retention sweep is what creates
more of them. A total that cannot say how many of its rows it cannot attribute is a total that reads cleaner than the data is.

## Reading a 503 from `/api/health` (23 Dec 2026)

`/api/health` runs one bounded `SELECT 1` (1.5s) and answers **503** when it fails. The payload separates two of the three cases and
cannot separate the third:

| payload | what it means | how fast |
| --- | --- | --- |
| `db.state: "down"`, `code: "unreachable"` | the connection was **refused** — wrong host, refused port, no route | ~20 ms |
| `db.state: "down"`, `code: "permission"` / `"sql-error"` / `"no-table"` | the server answered and said no | as fast as the query |
| `db.state: "timeout"`, `code: "timeout"` | **either** slow **or** gone — the probe stopped waiting | pinned at the budget, `ms` ≈ 1500 |

**A `timeout` does not tell you which problem you have, and the payload never will**: from inside a single connection there is no
difference between a database that is thinking and a network that is swallowing packets. The difference is in the connection log —
`postgres idle client error` lines, or their absence. If a 503 reads `timeout` and the log is silent, suspect the network path before
the database.

## Undoing a bad prune (written 23 Dec 2026, because nobody had written it down)

The retention sweep (`prune.js`, merged in #854, its second read in #855) deletes rows from `positions`, `funnel_sessions` and
`join_views`. Until 23 Dec 2026 there was **no restore path at all** — no script, no fork, no rollback — and this section was
written to say so. The snapshot below is the restore path, and the paragraphs after it record what is still not covered, because a
partial answer written down is worth more during an incident than a complete one that lives in somebody's head.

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

### The snapshot (built 23 Dec 2026, same day as the question)

`backup.js` takes a gzipped `pg_dump` of the database once a day - everything except the snapshot table itself, so the series does not
carry its own history - and stores it in `backup_snapshots` **in this database**:

| | |
| --- | --- |
| what | one row per day: `day`, `at`, `bytes`, `gz` (the dump) |
| when | on the existing 24-hour timer, **before** the prune runs, so it captures the state the prune is about to change |
| size | **319,909 bytes** gzipped, 32 of 33 tables (all but `backup_snapshots`), measured on this app 23 Dec 2026 (14.5 MB on disk) |
| kept | 30 days, about 9 MB against a 1 GB plan |
| ceiling | 8 MB per snapshot. Over it the snapshot is **refused**, nothing is written, and `dbBackup.lastError` says so — growth is a signal, not something to absorb |
| health | `/api/health` → `dbBackup: { runs, failures, lastOkAt, lastError, bytes }` |

**It is in the same database on purpose.** The risk it answers is a bad `DELETE` — a rule that removes the wrong rows from one table
— and a `DELETE` on `positions` does not touch a different table. It does **not** survive losing the database, and that is the
trade: the alternative was a private git repository, which puts player rows into git history where they are effectively permanent.

**Both timers are boot-relative.** The snapshot and the prune run from a `setTimeout(…, 120 * 1000)` after boot, the funnel sweep
from an hourly `setInterval` started at boot, so **every deploy resets them**. `dbBackup.runs: 0` or `dbSweep.runs: 0` in the hour
after a deploy is the clock, not a failure; the fields only mean something once the interval since the deploy's boot time exceeds
their period.

**`backup_snapshots` is protected.** `prune.js` asks `isProtected(rule.table)` for every rule before it counts anything, so no rule
can reach it, and `tests/1443zh` hands the sweep a rule aimed at **every table in the database** and fails if one `DELETE` names the
snapshot table. A snapshot a sweep can delete is not a backup.

### Restoring a table from a snapshot

The repair this database needs is rows, not a database. Every snapshot is a `pg_dump`, so the rows are in a `COPY` block that needs
nothing but `gunzip` to read.

```
# 1. what is held (no bytes, just the index)
psql "$DATABASE_URL" -c "SELECT day, at, bytes FROM backup_snapshots ORDER BY day DESC LIMIT 10;"

# 2. the rows of one table, out of the snapshot and into a temp table
psql "$DATABASE_URL" -At -c "SELECT encode(gz,'base64') FROM backup_snapshots WHERE day='2026-12-23'" \
  | base64 -d | gunzip > /tmp/snap.sql
awk '/^COPY public.positions /{f=1} f{print} /^\\.$/{if(f)exit}' /tmp/snap.sql > /tmp/positions.copy

# 3. put back only what is missing
psql "$DATABASE_URL" -c "CREATE TEMP TABLE pos_restore (LIKE positions)"
psql "$DATABASE_URL" -c "\copy pos_restore FROM '/tmp/positions.copy' WITH (FORMAT text)"
psql "$DATABASE_URL" -c "INSERT INTO positions SELECT * FROM pos_restore ON CONFLICT DO NOTHING"
```

`restoreTable()` in `backup.js` does steps 2 and 3 in one call and is what `tests/1444zh` drives end to end.

**Restoring into a fresh database rebuilds the data but not the snapshot series.** The dumps are the one table a dump does not
contain, so the rebuilt database starts at day one and has no earlier copies. That is fine for a repair and worth knowing before
anyone reaches for it as disaster recovery. `ON CONFLICT DO
NOTHING` is what makes it a repair rather than a replacement: rows that survived are left alone and the count it returns is what was
actually missing.

### Turning deletion on is a separate decision

`PRUNE` is **unset in production**, so the sweep counts and deletes nothing (`dbPrune.runs` climbing with `deleted: 0` in the log is
what that looks like). Turning it on is not a config change to make in passing: the snapshot must have run at least once
(`dbBackup.runs >= 1`, `lastOkAt` today), the restore above must have been rehearsed against a scratch copy of the rows, and the
first live run should be watched. That decision is main's, not a task's.

### What is still not covered

Losing the whole database. `essential-0` has no fork, no follow, no rollback, and its backups and schedules endpoints answer 404;
the tier that changes that is `standard-0` at $50/month against $5/month. That is a disaster-recovery cost and it comes up the day
someone needs it, not before.

