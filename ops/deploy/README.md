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

## Known edges

- **The gate lock decides staleness by a heartbeat, not by a pid.** `deploy-pr.sh` takes the lock with a `noclobber` redirect, so
  exactly one process can create it, and the holder rewrites its timestamp every `VAGRO_GATE_LOCK_BEAT_SECONDS` (default 30). A lock
  whose beat is older than `VAGRO_GATE_LOCK_STALE_SECONDS` (default 90) is stale and the next run clears it ITSELF and takes it; a
  fresh beat refuses in the same words as before, plus how old the beat is (#1585). This replaced the `kill -0` test, which could
  not tell a live gate from a reused pid and left a `-9`ed gate's lock wedged until a person deleted it by hand.
- **NOBODY DELETES THE LOCK BY HAND. NOBODY KILLS A GATE WITH `-9`.** Both were done on 1 Jan and together they put two gates in
  one tree: the `-9` skipped the gate's EXIT trap, so the lock survived; the lock was then removed on the assumption the gate was
  gone, and a second gate started beside a live one. Stop a gate with `TERM` so its trap runs. If a lock looks stuck, let the next
  run clear it (it will, once the beat is stale) or prove the holder is gone with `ps -p <pid> -o pid,etime,cmd`. Do not add a check
  that inspects another process's command line: an attempt to do that matched a shell wrapper quoting this filename and blocked the
  gate against its own tooling, twice. A check that fails closed on the tooling is a check people delete.
- **`kill -0` answering `EPERM` is read as "gone".** On this single-user sandbox the only process we cannot signal is one that
  does not exist, so the reading is right here and wrong in general: on a host with other users, a live gate owned by another
  user would be treated as gone and a second one would start. If this gate ever moves to a shared machine, that line has to
  change with it.
- **`--no-ci` must prove CI is broken, not merely that it has not succeeded.** It reads the repo's most recent completed workflow
  run and refuses when it concluded `success`, and it refuses when the read fails, because a check that could not run is not a
  pass. The date (`CI_EXCEPTION_END`) is the other stop; both are enforced in the script, not documented here and hoped for.
- **A script under `ops/rig/` must not act at import time.** `unmarked-check.mjs` first called `process.exit` at import, which killed
  any runner that walks that directory: the gate went red with a **blank** failing-file list, which is a red nobody can read. A
  failure that names nothing gets re-run until it passes rather than understood. Side effects belong behind
  `import.meta.url === 'file://' + process.argv[1]`.
- **A rig run must end with its marker check.** `node ops/rig/run.mjs <driver.mjs>` runs the driver and then
  `unmarked-check.mjs`, and fails the run when the check finds an unmarked headless account **or cannot run at all** — because a
  check that reports nothing looks exactly like a check that passed, the same shape as a gate whose failing-file list was blank.
  Eleven unmarked players joined production on 23 Dec from drivers that did not import `markTarget`; a run that fails at the end
  catches the row while it is still attributable, instead of the watch finding it an hour later.
- **An edit that matched nothing must fail.** Twice on 23 Dec a patch printed ok and changed nothing: a rewrite that replaced
  everything from a test to the end of its file, and a `String.replace` whose pattern that rewrite had removed. Both were counted as
  done, and the second was found three PRs later by a reviewer reading the tree. `node dev/replace.mjs <file> <edits.json>` requires
  each `old` to match exactly `count` times (default 1), refuses a replacement identical to its source, writes only when every edit
  applied, and exits non-zero naming the edit that matched nothing. **An operation whose success condition is "it returned" rather
  than "the thing changed" will eventually report a change it did not make** - the same sentence as `acted` before it was fixed, the
  count that read one behind, and the card that fired only at day close.
