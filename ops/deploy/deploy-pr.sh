#!/bin/bash
# #469 the suite's time budget, in one place. Its job is to catch a hung test, not to enforce a performance budget: on
# 2026-12-14 the suite reached 85 s against a 105 s budget and one gate run was killed at the limit, which costs a whole deploy
# cycle and teaches nothing. A slow machine is not a hung test, so the number is generous and it lives here rather than inline.
# #1510 RAISED FROM 180 TO 360, AS A MEASURED DECISION RATHER THAN A RETRY. 180 was calibrated on 2026-12-14 against a suite whose route
# tests teleported the player to the position they were asserting, so they cost milliseconds. Once the dev store ran a mirror of the
# movement gate those tests had to walk to their positions at walking speed, and the same suite now takes about 215 s: the gate blocked
# at exit=124 with VERDICT=NO-LINE on a tree whose suite was 928 of 928 green. The suite got slower because it got honest, so the budget
# is re-derived rather than treated as fixed - and the gate now prints `suite=<duration>s limit=<this number>s` on every run, so the next
# increase is a visible decision and never a quiet absorption. Do not raise this again without a measurement in the same change.
# #1510 THE LIMIT SAYS WHERE IT CAME FROM. `${SUITE_TIMEOUT:-360}` is an override path, and the one an operator reaches for under
# pressure is the one nobody can see in the output. Every line that prints the limit prints `(default)` or `(env)` beside it, so an
# override announces itself in the output it produces instead of being absorbed silently.
SUITE_LIMIT_SRC=$([ -n "${SUITE_TIMEOUT:-}" ] && echo env || echo default)
SUITE_TIMEOUT=${SUITE_TIMEOUT:-360}
# #1424zh A BOX CONSTRAINT, measured on 2026-12-23: this box has 2 GB of memory, the suite takes ~95 s alone, and a headless
# Chrome running alongside it (a rig, or any browser test) pushes the run past SUITE_TIMEOUT and the gate stops with exit=124.
# That happened once and looked like a flake in a test that was fine. So: never run the gate and a rig at the same time, and treat
# any suite timeout here as a contention question BEFORE a code question.
# #482 SUITE_TIMEOUT is per invocation, not the gate's ceiling. There are two timed passes (the all-cities pass and the main suite), so
# the ceiling is 2 x SUITE_TIMEOUT - 720 s at the 360 s default, and it changes whenever that number does, which is why the sentence
# computes it rather than stating a figure. #1510 both passes now print their own duration and limit, and one line prints the sum
# labelled as the gate total: a duration measured on one pass is a duration of half the gate, and a budget decided from it is decided
# on half the number.
DEPLOY_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)  # #416 the gate calls its own copies, not whatever sits in the home directory
# Gated deploy: nothing is pushed or deployed unless the EXACT commit passes the full suite.
# 1) commit locally  2) export that commit to a clean dir and run all tests there
# 3) any failure (or no tests) blocks; a failed test file may be retried ALONE once, must then pass
# 4) only then push that sha and deploy an archive of that same sha.
REPO=${REPO:-${VAGRO_REPO:-${VAGRO_HOME:-/home/sandbox}/lw-clean}}; cd "$REPO" || exit 1
# #1466 ONE GATE AT A TIME, ENFORCED RATHER THAN REMEMBERED. Two gate runs in the same tree write the same dist and the same commit,
# and on 23 Dec that happened: the only thing that noticed was the dirty-tree check, which blocked for a reason it was not built for.
# A rule that depends on remembering is not a rule, so the second run refuses in its own words instead of racing.
LOCK="${VAGRO_GATE_LOCK:-/tmp/vagro-gate.lock}"
# #1585 STALENESS IS DECIDED BY A HEARTBEAT, NOT BY A PID. On 1 Jan a gate was killed with -9, which skips its EXIT trap, so its lock
# survived; the lock was then deleted by hand on the assumption the gate was gone, and a second gate started beside a live one. Two
# things were wrong and neither was the refusal path, which is unchanged: a live gate still refuses, with the same sentence.
#   1. TAKING THE LOCK IS ATOMIC. A plain `> file` recreates a lock a concurrent run has just cleared, which is how two gates end up
#      holding "the" lock. The take is a noclobber redirect, so exactly one process can create it.
#   2. THE HOLDER WRITES A HEARTBEAT. The holder rewrites the lock's timestamp on a timer, so "is a gate still running?" is answered by
#      how long ago the heartbeat was written, not by kill -0 on a pid that may have been reused or may belong to something else. A
#      gate killed with -9 stops beating, and the next run takes the lock after LOCK_STALE_SECONDS - with no hand deletion anywhere.
# No process-command-line inspection: matching a live gate by its arguments also matches a shell wrapper or a heredoc that merely
# names this file, which blocked the gate against its own tooling twice on 1 Jan. A check that fails closed on the tooling is a check
# people delete.
# #1585 THE THRESHOLD MUST BE LONGER THAN THE GATE'S LONGEST SYNCHRONOUS STEP, OR IT MEASURES THE STEP AND NOT THE GATE. That step
# is the suite: measured at 266 s on 1 Jan (pass=1065 fail=0 skipped=4), against SUITE_TIMEOUT 360 - 94 s of headroom, which also
# means the gate is one growth spurt from timing out rather than from failing. A 90 s threshold sat BELOW the work it was meant to
# survive, so a gate that was alive and working read as gone for the whole time the suite was running, and any second gate started
# in that window took the lock. 420 s is that 266 s with about 150 s of headroom.
# THE OTHER SIDE OF THE SAME NUMBER, SAID OUT LOUD: a gate that genuinely dies mid-suite now holds this lock for up to 420 s before
# the next run can take it. That is the side to err on - a lock taken too early ships a tree nobody gated, while a lock held too
# long costs seven minutes of waiting - but it is a trade, not a free win, so DO NOT SHORTEN THIS BACK without a measurement of the
# longest synchronous step in the same change. The number is derived from the suite, not chosen for feel.
LOCK_BEAT_SECONDS="${VAGRO_GATE_LOCK_BEAT_SECONDS:-30}"
LOCK_STALE_SECONDS="${VAGRO_GATE_LOCK_STALE_SECONDS:-420}"
take_lock() { ( set -o noclobber; printf '%s %s\n' "$$" "$(date +%s)" > "$LOCK" ) 2>/dev/null; }
if ! take_lock; then
  read -r HELD HELD_AT _ < "$LOCK" 2>/dev/null || { HELD=""; HELD_AT=""; }
  NOW=$(date +%s)
  if [ -n "$HELD_AT" ]; then BEAT_AGE=$(( NOW - HELD_AT )); else BEAT_AGE=""; fi
  if [ -z "$BEAT_AGE" ]; then
    # unreadable: fall back to the file's own age rather than asking a person to decide
    MT=$(date -r "$LOCK" +%s 2>/dev/null || echo 0)
    BEAT_AGE=$(( NOW - MT ))
  fi
  if [ "$BEAT_AGE" -le "$LOCK_STALE_SECONDS" ]; then
    echo "BLOCKED: another gate is running in this tree (pid ${HELD:-unknown}, lock $LOCK, heartbeat ${BEAT_AGE}s old). One gate at a time: two of them write the same dist and the same commit, and the tree ends up dirty for a reason that looks like something else."
    exit 1
  fi
  echo "gate lock at $LOCK has not been refreshed for ${BEAT_AGE}s (holder pid ${HELD:-unknown}), so that gate is gone: taking it"
  rm -f "$LOCK"
  take_lock || { echo "BLOCKED: the gate lock was recreated while this run was clearing it, so another gate started in that moment. Nothing built, nothing pushed, nothing merged."; exit 1; }
fi
# #1585 THE BEAT IS WRITTEN BY A PROCESS THE GATE'S OWN WORK CANNOT STARVE. A plain background subshell is a CHILD of this script:
# it shares the gate's process group, so a timeout or a signal aimed at the group reaches it, and a synchronous step that fills the
# box takes it down with everything else - which is how a live gate can stop beating while it is working. The beater is detached
# into its own session (setsid), so the gate's process group and its synchronous children cannot reach it, and it decides its own
# death from two facts instead of a signal: a token file this gate creates, and the gate's pid still answering kill -0. The token
# going away covers a clean exit or a trap; the pid check covers kill -9, which skips the trap and would otherwise leave a beater
# beating forever and a lock that never goes stale.
BEAT_TOKEN=$(mktemp /tmp/vagro-gate.beat.XXXXXX) || BEAT_TOKEN=""
beat_now() { printf '%s %s\n' "$$" "$(date +%s)" > "$LOCK" 2>/dev/null; }
start_beater() {
  [ -n "$BEAT_TOKEN" ] || return 0
  setsid bash -c 'tok="$1"; lock="$2"; period="$3"; pid="$4"; while [ -e "$tok" ] && kill -0 "$pid" 2>/dev/null; do sleep "$period"; printf "%s %s\n" "$pid" "$(date +%s)" > "$lock" 2>/dev/null || exit 0; done' \
    _ "$BEAT_TOKEN" "$LOCK" "$LOCK_BEAT_SECONDS" "$$" >/dev/null 2>&1 &
  LOCK_BEAT_PID=$!
}
stop_beater() { [ -n "${BEAT_TOKEN:-}" ] && rm -f "$BEAT_TOKEN"; [ -n "${LOCK_BEAT_PID:-}" ] && kill "$LOCK_BEAT_PID" 2>/dev/null; return 0; }
start_beater
beat_now
trap 'stop_beater; rm -f "$LOCK"' EXIT INT TERM
# Any failed step aborts the whole deploy. Added after a run where a failed `git checkout` was followed by a
# deploy anyway, which shipped a probe flag a second time. A step that fails must stop the chain, not be
# outvoted by the next command on the line.
# NOTE: no global set -e / ERR trap here on purpose. This script uses short-circuit `&&` chains and greps that
# are expected to find nothing, and a global trap aborts on those (it killed a green deploy on Dec 11). The
# guard that matters is probe_guard below, plus the explicit exit-code checks on push and on the Heroku build.

# 0) rebuild the served bundle from source. The page loads /dist/app.js, so a commit that changes public/*.js
#    without rebuilding ships code nobody runs (that is how #301, #305's JS half, #309 and #310 went out dead).
#    Build first and refuse on any failure or staleness; a loud stop beats a check someone has to remember.
# #487 one implementation of the build, so the gate's bundle and its verification cannot drift apart.
build_tree() {
  local T="$1"
  rm -rf "$T/dist"
  python3 - "$T" <<'PYX' || return 1
import re,os,sys
root=sys.argv[1]; pat=re.compile(r"""(\bfrom\s*|\bimport\s*\(?\s*)(['"])/([A-Za-z0-9_\-./]+\.js)\2"""); n=0
for dirpath,dirs,files in os.walk(root):
    for f in files:
        if not f.endswith('.js'): continue
        p=os.path.join(dirpath,f); s=open(p).read(); o=s
        def rep(m):
            pre,q,url=m.group(1),m.group(2),m.group(3)
            rel=os.path.relpath(os.path.join(root,url),dirpath)
            if not rel.startswith('.'): rel='./'+rel
            return pre+q+rel+q
        s=pat.sub(rep,s)
        if s!=o: open(p,'w').write(s); n+=1
print('bundle rewrite: %d files' % n)
PYX
  /tmp/bt/node_modules/.bin/esbuild "$T/app.js" --bundle --minify --format=esm --splitting --target=es2020 \
    --outdir="$T/dist" --entry-names='[name]' --chunk-names='chunk-[hash]' --metafile=/tmp/esbuild-meta.json --log-limit=4 >/tmp/build.log 2>&1 \
    || { tail -8 /tmp/build.log; return 1; }
  [ -s "$T/dist/app.js" ] || return 1
  # #1424y THE ANNOUNCEMENT IS A BUILD ARTIFACT, NOT A RUNTIME GUESS. The server used to walk dist/app.js's import lines on every
  # boot to decide which chunks to modulepreload - a parse of a build artifact, and a guess that would quietly go wrong the day the
  # bundler changed how it emits imports. esbuild already knows the static import graph, so it writes it here and the server reads it:
  # one step produces both the bundle and the list of what the bundle will fetch, so they cannot disagree.
  # #1424y the manifest is written by a node step rather than a heredoc, so the shape it writes is pinned by a test
  # (tests/1424y-preload-manifest.test.mjs) and it can carry what the bundle was built from. See that file for why.
  node "$DEPLOY_DIR/preload-manifest.mjs" "$T" /tmp/esbuild-meta.json || return 1
  # #1467 the merge audit ships with the build, derived from the commits at build time: a number nobody increments
  node "$DEPLOY_DIR/merge-audit.mjs" "$T/dist/merge-audit.json" || return 1
}

build_dist() {
  # #487 a FIXED staging path, not mktemp. esbuild's chunk hash includes the chunk's path, so a random directory produces
  # different chunk names for identical source: measured, two builds of the same tree under two mktemp dirs gave 26
  # different chunk names, and two builds under one fixed path were byte-identical. A reproducible bundle is what makes
  # verify_dist below a check rather than a coin toss.
  # #488 per-run suffix: the fixed path must be the SAME for the build and the verification (the hash depends on it) and
  # must not be shared between two gate runs, which would clobber each other's half-written tree. $$ is one shell, so both
  # callers agree on it, and two runs never meet.
  local B=/tmp/vagro-build-$$
  rm -rf "$B"; mkdir -p "$B" || return 1
  cp -r public "$B/public" || { rm -rf "$B"; return 1; }
  build_tree "$B/public" || { echo "BLOCKED: bundle build failed, not committed, not deployed"; rm -rf "$B"; return 1; }
  rm -rf public/dist; cp -r "$B/public/dist" public/dist || { rm -rf "$B"; return 1; }
  # #498 the same shape as the ps pipeline in deploy-all.sh: `find ... | head -5` hands the decision to head, which exits 0
  # whatever find did, so a find that errored produced an empty list and this guard - the one that exists to catch a stale
  # bundle - passed silently. Decide on find's own status, and only then shorten the list for the message.
  local NEWER FR=0
  NEWER=$(find public -maxdepth 2 -name '*.js' -newer public/dist/app.js -not -path 'public/dist/*') || FR=$?
  if [ "$FR" -ne 0 ]; then echo "BLOCKED: the sources-newer-than-bundle check could not run (find exit $FR), so it cannot prove the bundle is fresh"; rm -rf "$B"; return 1; fi
  if [ -n "$NEWER" ]; then echo "BLOCKED: sources newer than the built bundle: $(printf '%s\n' "$NEWER" | head -5)"; rm -rf "$B"; return 1; fi
  rm -rf "$B"; echo "bundle rebuilt: $(ls public/dist | wc -l) files, $(wc -c < public/dist/app.js) bytes entry"
}

# #487 the committed bundle must be what a fresh build of the committed source produces. A clean tree says nothing about
# that: public/dist is a build artifact, and a stale one ships silently and looks like a feature that did not deploy. This
# extracts the commit, builds it under the same fixed path, and diffs. It is a real check because the build is
# reproducible at a fixed path; it can fail on a hand-edited dist, a skipped file, or a bundle built from other source.
verify_dist() {
  # #487 the SAME fixed path build_dist used, not a second one: the chunk hash includes the path, so building the committed
  # tree at /tmp/vagro-verify produced different chunk names from the same source and the diff failed on its own staging
  # directory. One path, used by both, is what makes the comparison a comparison.
  local V=/tmp/vagro-build-$$
  rm -rf "$V"; mkdir -p "$V" || return 1
  git archive HEAD public | tar -x -C "$V" || { echo "BLOCKED: could not extract the committed tree"; rm -rf "$V"; return 1; }
  build_tree "$V/public" || { echo "BLOCKED: the committed tree does not build"; rm -rf "$V"; return 1; }
  # #1424y preload.json is EXCLUDED from the byte diff and compared structurally instead. It carries built_from and built_at, which
  # are facts about the run: the committed manifest was written by the build that ran on the source commit, and this one by a build
  # running on the dist commit a few seconds later. They are supposed to differ. What must not differ is the chunk list - a stale or
  # hand-edited manifest still fails here, which is the thing this check exists for.
  local D; D=$(diff -rq -x preload.json "$V/public/dist" public/dist 2>&1 | head -8)
  if [ -n "$D" ]; then
    echo "BLOCKED: the committed bundle is not what a fresh build of this commit produces. Either the bundle in the commit is stale or hand-edited, or the build stopped being deterministic (esbuild hashing, or a staging path that differs between the two builds):"
    echo "$D"
    rm -rf "$V"; return 1
  fi
  local MC; MC=$(python3 -c "
import json,sys
def chunks(p):
    m=json.load(open(p)); return sorted(m.get('chunks') if isinstance(m,dict) else (m or []))
a,b=chunks(sys.argv[1]),chunks(sys.argv[2])
print('match' if a==b else 'MISMATCH %s vs %s' % (a,b))
" "$V/public/dist/preload.json" public/dist/preload.json 2>&1)
  if [ "$MC" != "match" ]; then
    echo "BLOCKED: the committed preload manifest does not list the chunks a fresh build produces: $MC"
    rm -rf "$V"; return 1
  fi
  # #1458 the chunk list is the easy half; built_from is the half that carries the claim. The rule lives in a script so the test
  # drives the shipped thing rather than a copy of it.
  local BFRC=0
  bash "$DEPLOY_DIR/built-from-check.sh" public/dist/preload.json "$(git rev-parse HEAD)" "$REPO" || BFRC=$?
  if [ "$BFRC" != 0 ]; then
    echo "BLOCKED: the committed preload manifest's built_from does not describe this tree, so /api/health would report a sha that did not build the code that is running"
    rm -rf "$V"; return 1
  fi
  rm -rf "$V"; echo "bundle verified: a fresh build of $(git rev-parse --short HEAD) matches the committed dist, its preload manifest lists the same chunks, and its built_from names this commit or an ancestor with identical public source"
}

# #493 a syntax error must fail in the first second, not at the bundle step: the fastest possible failure was happening last.
# The public files are ES modules, so each is checked as .mjs - node --check reads a .js file as CommonJS and every import
# would be an error.
syntax_check() {
  local f t rc=0
  # #494 every module that goes through this door, not three hand-picked ones: the asset modules ship the same way and are
  # covered by the same gap. Cheapest check first is the standing rule here: a parse error must fail in the first second,
  # before the build, the 37 city builds and both gate passes.
  for f in public/*.js public/assets/*.js server.js; do
    t=$(mktemp /tmp/syntax.XXXXXX.mjs) || return 1
    cp "$f" "$t" || { rm -f "$t"; return 1; }
    node --check "$t" 2>/tmp/syntax.log || { echo "BLOCKED: $f does not parse"; head -5 /tmp/syntax.log; rc=1; }
    rm -f "$t"
    [ "$rc" = 0 ] || return 1
  done
  echo "syntax ok: app.js, cities.js, server.js"
}
syntax_check || exit 1
MSG="$1"
# Probe guard: a ?probe / __lk hook / TEMP PROBE marker is allowed for one proof run and must be removed after.
# If one is still in the tree, this deploy is almost certainly shipping it by accident, so stop before the commit.
probe_guard() {
  local hits
  hits=$(grep -rn "TEMP PROBE" public/*.js 2>/dev/null | head -5 || true)
  if [ -n "$hits" ]; then
    echo "BLOCKED by probe_guard: a TEMP PROBE marker is still in the tree. Remove it, or pass ALLOW_PROBE=1 if this run really is the one proof run."
    echo "$hits"
    [ "${ALLOW_PROBE:-0}" = "1" ] || exit 1
  fi
}
probe_guard
# Lockfile guard: a dependency entry the lockfile does not contain passes every local check (the package is already installed)
# and fails the Heroku build, because the buildpack installs from the lockfile. That happened on 2026-12-23: puppeteer-core was
# added to package.json without the lock, the deploy came back `4 failed / BUILD FAILED`, and nothing in this gate could see it -
# the gate does not build the slug. This step makes the class visible before the push instead of after the deploy.
lockfile_guard() {
  local out
  if ! out=$(npm ls --package-lock-only 2>&1); then
    echo "BLOCKED by lockfile_guard: package.json and package-lock.json disagree, and the Heroku build installs from the lock."
    echo "$out" | tail -12
    return 1
  fi
  # The other direction: a lock entry for a package package.json no longer lists. This is caught for the accuracy of the message
  # above, not because it is known to break a build - a local, offline test of that tree exited 0, so the honest state is unproven.
  if echo "$out" | grep -q extraneous; then
    echo "BLOCKED by lockfile_guard: package-lock.json lists a package package.json does not."
    echo "$out" | grep extraneous | head -5
    return 1
  fi
  echo "lockfile ok: package.json and package-lock.json agree"
}
lockfile_guard || exit 1
# The page loads /style.min.css, not /style.css. Same hole as the stale JS bundle (#311): a CSS change that is
# not re-minified ships as a file nobody runs, and the deploy still says succeeded. Rebuild it here and refuse on
# failure, so the served stylesheet always matches the source.
build_css() {
  local ESB=/tmp/bt/node_modules/.bin/esbuild
  [ -x "$ESB" ] || { echo "BLOCKED: esbuild is missing, so style.min.css cannot be rebuilt"; return 1; }
  "$ESB" public/style.css --minify --outfile=public/style.min.css --log-level=error || { echo "BLOCKED: style.min.css did not build"; return 1; }
  echo "css rebuilt: $(wc -c < public/style.min.css) bytes from style.css"
}
build_css || exit 1
# #419 the credits page is generated from the manifest, and nothing in the build used to regenerate it, so a deploy that
# changed the manifest could ship a page built from the old one (the suite catches it, but only if the suite runs the file).
node ops/build-assets.mjs || { echo "BLOCKED: the credits page did not regenerate from the manifest"; exit 1; }
# #360 the copy's city count is derived from public/city-count.js, which cross-checks it against the server's CITIES list, so it
# cannot drift from the travel panel's live count. #1658: THIS STOPS THE DEPLOY. It used to be `|| echo "WARN: place counts not
# derived"`, and it had been exiting 1 on every run since a copy change while the deploy carried on, so nothing reconciled the
# surfaces for weeks. A reconciler whose failure is a warning is not a reconciler.
node ops/derive-counts.mjs || { echo "BLOCKED: the city count did not reconcile across the surfaces"; exit 1; }
# #1424y COMMIT THE SOURCE BEFORE BUILDING THE BUNDLE, in two commits rather than one. The manifest records the commit the build
# ran from, and a bundle built on a dirty tree records the commit BEFORE the change - that is exactly how the live manifest came
# to name c4d70944 while serving a later bundle. So: the source half first (everything except public/dist), then the build, then
# the dist half. After this, `git diff built_from..HEAD` touches only public/dist, which is what liveness.sh checks.
git add -A -- . ':!public/dist'; MADE=0
if ! git diff --cached --quiet; then git commit -qm "$MSG" && MADE=1; fi
# #1424y THE REBASE RUNS BEFORE THE BUILD, NOT AFTER IT. It rewrites the source commit, so a bundle built before it names a commit
# the rebase then throws away: the deploy on 2026-12-22 recorded built_from=b88d696a, a sha that never reached main, and liveness
# reported built_from-is-not-an-ancestor on a deploy that was otherwise correct. Rebase first, then build, then the manifest names a
# commit that survives into the merge.
git fetch -q origin 2>/dev/null; [ -z "$TEST_REMOTE" ] && [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main 2>/dev/null)" ] && { echo "BLOCKED: nothing new to deploy (HEAD equals origin/main)"; exit 1; }
# #416 a deploy branch built from a local branch that has drifted from origin/main comes out CONFLICTING, the gate cannot
# merge its own PR, and every deploy has to be finished by hand. That happened four times today. Rebuild the commit on
# origin/main BEFORE the suite runs, so the sha that is gated is the sha that is pushed and the PR is always a clean
# fast-forward from main. If it will not rebase cleanly the gate stops here rather than opening a PR that cannot merge.
if ! git merge-base --is-ancestor origin/main HEAD; then
  echo "deploy commit is not on top of origin/main; rebasing it before the gate runs"
  if ! git rebase origin/main >/tmp/rebase.log 2>&1; then
    # The gate rebuilds the generated files itself (css, counts, dist), so a conflict in them is not a real conflict: take
    # the deploy commit's side for those paths and carry on. Anything else conflicting is real and stops the gate.
    # #419 during a rebase, --ours is the branch being rebased ONTO (origin/main) and --theirs is the deploy commit being
    # replayed. The deploy commit is the newer work, so it takes the newer side; the earlier version of this line said
    # "ours" and kept main's files, which is the opposite of what the comment claimed. The gate then regenerates all three
    # (css, counts, dist, credits) before committing, so this only decides what survives the conflict.
    GEN="public/dist public/style.min.css public/credits.html"
    git checkout --theirs -- $GEN 2>/dev/null; git add $GEN 2>/dev/null
    if ! GIT_EDITOR=true git rebase --continue >>/tmp/rebase.log 2>&1; then
      git rebase --abort 2>/dev/null
      echo "BLOCKED: the deploy commit does not rebase onto origin/main cleanly outside the generated files (see /tmp/rebase.log). Nothing pushed, nothing deployed."
      exit 1
    fi
  fi
  MADE=1
  echo "rebased onto origin/main: $(git rev-parse --short HEAD) ($(git log -1 --format=%s))"
fi
build_dist || exit 1
git add -A
if ! git diff --cached --quiet; then git commit -qm "$MSG (dist)" && MADE=1; fi
# #487 the bundle in this commit is the gate's build; prove it is also what a fresh build of this commit produces.
verify_dist || exit 1
SHA=$(git rev-parse HEAD)
G=/tmp/gate-$$; rm -rf "$G"; mkdir -p "$G"; git archive "$SHA" | tar -x -C "$G"
# #1456 THE EXPORT HAS NO .git. Anything that has to read a commit - the message check, and the test that proves it - runs inside
# this archive, so the repository is exported by name. The first version of the check did not know that, could not read its own
# commit, and exited 0: it went green on a commit it never looked at.
export VAGRO_GIT_REPO="$REPO"
[ -d "$REPO/node_modules" ] && ln -s "$REPO/node_modules" "$G/node_modules"
block(){ cd "$REPO"; echo "BLOCKED: $1. Not pushed, not deployed. Commit $SHA stays local only."; [ "$MADE" = 1 ] && { echo "undoing the commit this run made (changes kept)"; git reset -q --soft HEAD~1; }; rm -rf "$G"; exit 1; }
# #482 the full city list runs as its own pass, before the suite, not inside it. Measured on 15 Dec: with VAGRO_SLOW=1 in the
# main run, 37 city builds starved the tests that spawn a server and time a request - echo-api, ping-rate and
# founder-test-players all failed under the load and all passed alone. A gate that fails on its own contention is a false red.
# #486 side-streets runs in BOTH passes on purpose, and it is a decision rather than an oversight: the main pass is a bare
# `node --test`, which auto-discovers every test file, so it still runs side-streets there and adding it here is a second run
# rather than a move. Explicit file lists in both invocations would make each file run exactly once, and they introduce the
# class of bug this whole night was about: a new test file that nobody adds to a list never runs, and nothing goes red to say
# so. The redundant run costs about 13 s and cannot hide a test. If contention comes back, the next lever is
# --test-concurrency on the main pass, not file lists.
SLOW_T0=$(date +%s)
cd "$G"; VAGRO_SLOW=1 timeout "$SUITE_TIMEOUT" env -u DATABASE_URL NODE_OPTIONS='--import ./tests/support/no-remote-db.mjs' node --test tests/475-welcome-trigger.test.mjs tests/side-streets.test.mjs > /tmp/slowsuite.txt 2>&1; SLOWRC=$?   # #482 the compute-heavy files run here, away from the wall-clock tests
SLOW_SECS=$(( $(date +%s) - SLOW_T0 ))
SLOWFAIL=$(grep -E "^# fail " /tmp/slowsuite.txt | tail -1 | awk '{print $3}')
echo "slow pass (all cities) on $SHA: fail=${SLOWFAIL:-?} exit=$SLOWRC slow=${SLOW_SECS}s limit=${SUITE_TIMEOUT}s (${SUITE_LIMIT_SRC})"
if [ "$SLOWRC" != 0 ] || [ "${SLOWFAIL:-x}" != 0 ]; then
  tail -20 /tmp/slowsuite.txt
  block "the all-cities pass is not green (fail=${SLOWFAIL:-?} exit=$SLOWRC)"
fi
# #1424zg ONE COMMAND, ONE VERDICT, AND THE VERDICT CARRIES THE SKIPS. The gate printed "726 pass 0 fail" on a tree where the only
# database test was skipping, and the number was read as covering it. The suite now runs through ops/deploy/suite.sh, which prints a
# single line carrying pass, fail AND skipped, and marks itself INCOMPLETE when anything skipped - which the gate allows (there is no
# database here) but the line says so, so a report that quotes it cannot leave the skips out.
# #1510 THE VERDICT CARRIES ITS DURATION AND ITS LIMIT. SUITE_TIMEOUT was 180 s, set when the route tests could teleport the player to
# wherever they were asserting; once the dev store ran the movement gate the tests had to walk, and the same suite took about 215 s and
# the gate blocked on its own clock rather than on the code. Raising a timeout every time it is hit turns the gate into a number that
# follows the suite upward and catches nothing, including the hang it exists to catch - so the duration and the limit are printed beside
# the verdict, and a future increase is visible as a decision in the output rather than absorbed as a fix. If this reads 215 s today and
# 300 s in a fortnight, someone has to say why.
SUITE_T0=$(date +%s)
cd "$G"; GATE_SHA="$SHA" timeout "$SUITE_TIMEOUT" env -u DATABASE_URL NODE_OPTIONS='--import ./tests/support/no-remote-db.mjs' GATE_SHA="$SHA" bash ops/deploy/suite.sh --allow-skips --out /tmp/lastsuite.txt > /tmp/suiteline.txt 2>&1; RC=$?
SUITE_SECS=$(( $(date +%s) - SUITE_T0 ))
SUITELINE=$(grep -E "^suite pass=" /tmp/suiteline.txt | tail -1)
PASS=$(echo "$SUITELINE" | sed -E 's/.*pass=([0-9]+).*/\1/'); FAIL=$(echo "$SUITELINE" | sed -E 's/.*fail=([a-z0-9]+).*/\1/')
SKIPN=$(echo "$SUITELINE" | sed -E 's/.*skipped=([0-9]+).*/\1/')
# #1585 A FLAKE IS NAMED BY THE NEXT RUN, NOT BY A GUESS. On 1 Jan the same tree went red (fail=2, no name printed) and then green
# (pass=1065 fail=0) an hour later, and nothing in either run could say what differed: the failure was real, the names were gone, and
# the only way left to find them was to re-run a 266 s suite until it reproduced - which is how a flake turns into an expensive habit.
# So every run appends what it saw to a history file OUTSIDE the repo (a file in the repo would need committing from the gate, which
# is the tree-dirtying this lock exists to prevent), and a run whose verdict is the opposite of an earlier run of the SAME SHA says
# so in its own words. The record is what makes the second run useful; nothing here retries anything.
SUITE_LOG="${VAGRO_SUITE_HISTORY:-/home/sandbox/gate-suite-history.jsonl}"
FAILNAMES_TXT=$(grep -E '^not ok [0-9]+ - ' /tmp/lastsuite.txt | sed -E 's/^not ok [0-9]+ - //' | sort -u | tr '\n' ' ' | sed -E 's/ +$//')
PREVLINE=$(jq -r --arg sha "$SHA" 'select(.sha==$sha) | [.at,(.fail|tostring),(.names // "")] | @tsv' "$SUITE_LOG" 2>/dev/null | tail -1)
if jq -nc --arg sha "$SHA" --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --argjson pass "${PASS:-0}" --arg fail "${FAIL:-x}" --arg skipped "${SKIPN:-?}" --arg names "$FAILNAMES_TXT" \
     '{sha:$sha,at:$at,pass:$pass,fail:$fail,skipped:$skipped,names:$names}' >> "$SUITE_LOG" 2>/dev/null; then :; else
  echo "suite history: could not append to $SUITE_LOG (a flake this run will not be comparable later)"
fi
if [ -n "$PREVLINE" ]; then
  IFS=$'\t' read -r P_AT P_FAIL P_NAMES <<< "$PREVLINE"
  if [ "${P_FAIL}" != "0" ] && [ "${FAIL:-x}" = "0" ]; then
    echo "FLAKE: the same tree ($SHA) was RED earlier and is GREEN now. earlier: fail=$P_FAIL on [${P_NAMES:-no names printed}] at $P_AT; now: fail=0. The difference between those two runs is the run, not the code - do not read this green as a fix."
  elif [ "${P_FAIL}" = "0" ] && [ "${FAIL:-x}" != "0" ]; then
    echo "FLAKE: the same tree ($SHA) was GREEN earlier and is RED now. earlier: fail=0 at $P_AT; now: fail=$FAIL on [${FAILNAMES_TXT:-no names printed}]. The difference between those two runs is the run, not the code."
  fi
fi
echo "gate run on $SHA: ${SUITELINE:-suite pass=? fail=? skipped=? VERDICT=NO-LINE} suite=${SUITE_SECS}s limit=${SUITE_TIMEOUT}s (${SUITE_LIMIT_SRC}) exit=$RC"
echo "gate total: slow=${SLOW_SECS}s + suite=${SUITE_SECS}s = $(( SLOW_SECS + SUITE_SECS ))s across two passes, ceiling $(( 2 * SUITE_TIMEOUT ))s (2 x limit)"
tail -20 /tmp/suiteline.txt | grep -v '^suite pass=' || true
if [ "$RC" != 0 ] || [ "${FAIL:-x}" != 0 ] || [ "${PASS:-0}" -lt 1 ]; then
  FILES=$(grep -E "^not ok [0-9]+ - tests/" /tmp/lastsuite.txt | sed -E 's/^not ok [0-9]+ - //' | sort -u)
  # #1585 A FAILURE WITH NO FILE NAME IS STILL A FAILURE WITH A NAME. node --test prints a failing subtest as "not ok N - <name>"
  # with no path, so a test whose name describes the RULE rather than the file it lives in produced an empty list - and the tests
  # most likely to be written that way are the ones written to protect a rule. It cost a run on 1 Jan: the suite was red on
  # "refuse draws a must-see toast and cannot draw a decorative one" and the gate said "failing files:  ." The fallback lists the
  # subtest names and says which form was read, so nobody mistakes a test name for a path. Named failures still take the branch
  # above and are reported exactly as before.
  if [ -z "$FILES" ]; then
    FILES=$(grep -E "^not ok [0-9]+ - " /tmp/lastsuite.txt | sed -E 's/^not ok [0-9]+ - //' | head -12 | sort -u)
    [ -n "$FILES" ] && FILES="(no file path printed; subtest names follow) $(echo $FILES | tr '\n' ' ')"
  fi
  # #1585 a red that can name nothing says so, with the count and where the record went, instead of printing a blank list
  [ -z "$FILES" ] && FILES="$FAIL failure(s), no names printed - recorded in $SUITE_LOG for the next run of this sha to compare"
  # No retry-until-pass. Main, 12:45: a gate that re-runs a failing file and calls it green is a required check that
  # lies, and it hides a real intermittent failure until production. If the suite is not green the gate stays red and a
  # person re-runs it; that is the honest failure mode.
  block "suite not green (fail=$FAIL exit=$RC); failing files: $(echo $FILES | tr '\n' ' ')"
fi
# #1424j the gate's output is the release manifest: the pass count is the number in every report, so what the release actually
# contains belongs in the same block. On 20 Dec a tree holding two unrelated changes was committed and deployed as one, and nothing
# in the gate's output said so - the tree is clean by the time the gate runs, because this script commits everything first, so the
# paths in the commit are what says it. The first version of this line read the commit from the build directory and printed
# "touches 0 paths", which is the failure it exists to prevent: a line that looks like a manifest and says nothing. It reads from
# the repo, which always has the commit.
# The manifest carries its own inputs: the base it is measured from, the commit it is measured at, and the count. "0 paths" is
# then a statement about a named pair of shas rather than an empty line, and a sha that cannot be resolved is a hard failure
# instead of a list that is empty for the wrong reason - which is exactly how the first version printed "touches 0 paths".
# Existence is asked with cat-file, not rev-parse: rev-parse --verify answers 0 for any well-formed 40-hex string, whether or not
# the object exists, so an unknown sha came back looking resolved and the diff below was empty for the wrong reason - the same
# failure as the first version's "0 paths". A ref is verified as a ref; a sha is proved to be an object before it is displayed.
BASE=$(git -C "$REPO" rev-parse --verify --quiet --short origin/main 2>/dev/null || true)
if git -C "$REPO" cat-file -e "${SHA}^{commit}" 2>/dev/null; then RELSHA=$(git -C "$REPO" rev-parse --short "$SHA"); else RELSHA=""; fi
if [ -z "$RELSHA" ]; then block "the manifest cannot resolve $SHA in the repo, so this gate cannot say what the release contains"; fi
if [ -z "$BASE" ]; then block "the manifest cannot resolve origin/main, so this gate cannot say what the release contains"; fi
REL=$(git -C "$REPO" diff --name-only "$BASE" "$RELSHA" | sed '/^[[:space:]]*$/d' | sort | tr '\n' ' ')
RELC=$(printf '%s' "$REL" | wc -w)
echo "release: $RELSHA touches $RELC path(s) since $BASE: $REL"
if [ "$RELC" -eq 0 ]; then block "the manifest is empty: $RELSHA differs from $BASE in 0 paths, so this gate cannot say what the release contains"; fi
# #1424y git status piped into sed and wc reports WC's status, so a git status that could not run - a broken .git, a permissions
# problem, an object store that cannot be read - yields 0, and the strict check below reads 0 as a clean tree and lets the release
# through. The output is captured first, with its own exit check, and counted afterwards. Same shape as the liveness diff and the
# find-pipe before it: a check that could not run must never look like a check that found nothing.
if ! git -C "$REPO" status --porcelain > /tmp/gate-dirty-$$.txt 2> /tmp/gate-dirty-$$.err; then
  block "git status could not run, so this gate cannot say whether the tree is clean: $(head -1 /tmp/gate-dirty-$$.err | cut -c1-80)"
fi
DIRTYNOW=$(sed '/^[[:space:]]*$/d' /tmp/gate-dirty-$$.txt | wc -l)
# three ways the ref can make the count lie, each said out loud rather than trusted:
SHALLOW=$(git -C "$REPO" rev-parse --is-shallow-repository 2>/dev/null || echo unknown)
BASEDATE=$(git -C "$REPO" log -1 --format=%cI origin/main 2>/dev/null || echo unknown)
ONBRANCH=$(git -C "$REPO" symbolic-ref -q HEAD >/dev/null 2>&1 && echo yes || echo no)
# the base must be an ancestor of the release commit: this gate commits onto a detached HEAD and pushes that sha, so the release
# is main plus that commit. Asking it the other way round (is the release an ancestor of main) is false for every release this
# gate makes and blocked a deploy on the first run of this check.
ANCESTOR=no; git -C "$REPO" merge-base --is-ancestor "$BASE" "$RELSHA" 2>/dev/null && ANCESTOR=yes
if [ "$SHALLOW" = "true" ]; then AHEAD="unknown (shallow clone)"; else AHEAD=$(git -C "$REPO" rev-list --count "$BASE".."$RELSHA" 2>/dev/null || echo '?'); fi
echo "tree: $DIRTYNOW uncommitted path(s), $AHEAD commit(s) ahead of $BASE (last moved $BASEDATE) at $RELSHA (branch: $ONBRANCH, ancestor of base: $ANCESTOR)"
# status --porcelain respects .gitignore, so an ignored file the deploy copies changes the release without appearing in this
# line. That is the limit of this manifest, and the deploy re-prints the same values at build time and refuses if they moved.
if [ "${VAGRO_GATE_STRICT:-1}" = "1" ]; then
  [ "$DIRTYNOW" -gt 0 ] && block "the tree has $DIRTYNOW uncommitted path(s) at gate time, so the release contains more than $SHA"
  [ "$SHALLOW" = "true" ] && block "this is a shallow clone, so the commits-ahead count is not a count and the release cannot be described"
  [ "$ONBRANCH" = "no" ] && [ "$ANCESTOR" = "no" ] && block "HEAD is detached and $BASE is not an ancestor of $RELSHA, so this tree is not a release of main"
fi
# recorded for the deploy to re-check at build time: base, sha, count, a hash of the sorted path list, and the RUN ID.
# #1424q the run id is the fifth line because /tmp/deploy-manifest outlived every run: nothing deleted it, so a run that did not
# write one arrived at the tail carrying the PREVIOUS release's manifest and passed whenever the path set happened to match -
# which, since every release touches public/app.js, is the common case rather than an edge. The id is what makes the manifest a
# statement about THIS run; the tail refuses a manifest whose id is not the state file's.
RID="run-$(date +%s)-$$"
printf '%s\n%s\n%s\n%s\n%s\n' "$BASE" "$RELSHA" "$RELC" "$(printf '%s' "$REL" | sha256sum | cut -c1-12)" "$RID" > /tmp/deploy-manifest
# #1427 THE SUMMARY WORD CARRIES ITS OWN QUALIFIER. Every gate run tonight read "GATE GREEN" with "skipped=3" one line above it, and
# a green that hides its skip count is how a person learns to stop reading the line above. The count comes from the suite line the
# gate just printed, and it is printed at zero too, so the absence of a number can never mean the number was not looked for.
SKIPS=$(printf '%s' "$SUITELINE" | sed -n 's/.*skipped=\([0-9][0-9]*\).*/\1/p'); SKIPS=${SKIPS:-?}
# #1456 A COMMIT MESSAGE IS A CLAIM; THE STAT IS THE ARTIFACT. Four times on 23 Dec a message was right and the commit was not, and
# every one was caught by reading the artifact back rather than by the command that claimed to do the work. Two of the four are
# mechanically checkable: a message that says something was removed must show a deletion, one that says something was added must
# show an insertion. Checked BEFORE the push, so it fails the release rather than advising it.
# #1456 the check reads the REPO, not the export: $G is `git archive` and has no .git, and the first version of this check ran
# plain `git` here, could not read its own commit, and exited 0 - a check that passed on a commit it never looked at. It fails
# closed (exit 2) and both exits block, with different words, because "could not check" and "the check failed" are not the same
# statement and the gate's output is what a report quotes.
bash "$G/ops/deploy/commit-message-check.sh" "$SHA" "$REPO"; CMC=$?
if [ "$CMC" = 2 ]; then block "the commit-message check could not read $SHA in $REPO, so it did not run (it fails closed rather than passing unchecked)"
elif [ "$CMC" != 0 ]; then block "the commit message claims a change the stat does not show (see the lines above); amend the message or the commit"; fi
echo "GATE GREEN for $SHA ($SKIPS skipped)"; cd "$REPO"
if [ -n "$GATE_ONLY" ]; then echo "GATE_ONLY: push and deploy skipped"; rm -rf "$G"; exit 0; fi
# #416 the token comes from the environment first, so nothing secret lives in the repo; the vault path is only the
# sandbox's way of filling it. See ops/deploy/README.md.
GT="${GH_TOKEN:-$(cat "${GH_TOKEN_FILE:-$HOME/.vault/github-little-world-sui-push-token-dfd70d/password}" 2>/dev/null)}"
[ -n "$GT" ] || { echo "BLOCKED: no GitHub token in GH_TOKEN (or GH_TOKEN_FILE)"; exit 1; }
API=https://api.github.com/repos/Xyntera/vagro
AH="Authorization: Bearer $GT"
if [ -n "$TEST_REMOTE" ]; then git push -q "$TEST_REMOTE" "$SHA:main" 2>&1 | tail -1; echo "TEST_REMOTE push done, production untouched"; rm -rf "$G"; exit 0; fi

# #402 main no longer takes a direct push. The gate opens a pull request with the commit, waits for the "suite"
# check that GitHub runs, merges it, and deploys the MERGED sha - so production is always a commit that passed
# the suite on GitHub as well as here, and every change is a PR someone can read afterwards.
BR="deploy/$(echo "$SHA" | cut -c1-8)"
AUTH_GIT=(-c http.extraHeader="Authorization: Basic $(printf 'x-access-token:%s' "$GT" | base64 -w0)")
git "${AUTH_GIT[@]}" push -q origin "$SHA:refs/heads/$BR" 2>&1 | tail -1
PRC=${PIPESTATUS[0]}; if [ "$PRC" != 0 ]; then block "pushing the deploy branch failed (exit $PRC), so nothing was deployed"; fi
SUBJ=$(git log -1 --format=%s "$SHA")
PR=$(curl -s -X POST -H "$AH" -H "Accept: application/vnd.github+json" "$API/pulls" -d "$(jq -nc --arg t "$SUBJ" --arg h "$BR" '{title:$t,head:$h,base:"main",body:"Opened by the deploy gate after the local suite went green. The GitHub check suite must pass before this merges."}')" | jq -r '.number // empty')
if [ -z "$PR" ]; then git "${AUTH_GIT[@]}" push -q --delete origin "$BR" 2>/dev/null; block "opening the pull request failed, so nothing was deployed"; fi
echo "PR #$PR opened for $SHA"
printf '%s\n%s\n%s\n%s\n%s\n%s\n' "$SHA" "$BR" "$PR" "$RID" "$(date +%s)" "" > /tmp/deploy-state  # the same run id the manifest carries (#1424q)  # line 6 is the merge sha this gate creates, written after the merge
if [ "${STOP_AFTER_PR:-0}" = "1" ]; then echo "STOPPED after opening PR #$PR on $SHA - run deploy-all.sh again to finish"; exit 0; fi
. "$DEPLOY_DIR/deploy-tail.sh"
