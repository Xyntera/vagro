#!/bin/bash
# Is the served bundle the merged code?
#
#   ops/deploy/liveness.sh <sha> [base-url]        # base-url defaults to https://www.vagro.xyz
#
# WHY THIS EXISTS. The proof that a deploy served a merge used to be "the sha256 of the live /dist/app.js equals the sha256 of
# public/dist/app.js at the merged commit". That answer decays: esbuild's chunk hash includes the build's staging path, and #488
# gives every gate run its own staging suffix, so identical source produces different chunk names on every run and the raw hashes
# stop matching at the next rebuild. A proof that goes quietly false is worse than none.
#
# So the bundle now records where it came from (ops/deploy/preload-manifest.mjs writes built_from and built_at into
# dist/preload.json), and this script asks FIVE questions, each with its own failure reason:
#   1. does the manifest name a commit by sha?          forty hex; a ref like "main" resolves and is refused
#   2. is that commit in this repo, at or behind the sha?
#   3. did anything the bundle is built from change after the build?   public/ outside public/dist must be untouched
#   4. does the served bundle's own import list exist at the sha?      every chunk-*.js it names must be a file there
#   5. is the served manifest the committed one, and the served code that commit's code?
#
# The framing that was the bug: "did the code come from this history" is answered by an ancestor test, and every earlier commit is
# an ancestor, so that question alone passes for any sha in history. Question 4 is the one that says WHICH build is on the wire.
#
# Exit 0 = PASS, 1 = FAIL, 2 = usage. Prints one verdict line; anything else is detail above it.
set -u
# #1585 A DEPLOY IN PROGRESS IS NOT A FAILED DEPLOY. On 1 Jan the liveness read taken straight after a deploy FAILED with
# manifest-chunks-differ - 5 chunks against 5 different names - and the identical read a few seconds later PASSED. Nothing was wrong
# with the release: the dyno swap was still in progress, so the new app.js was being served beside a manifest from the old build.
# The check was early, not the deploy wrong. So it reads once, and if that read fails it waits and reads again, and says which read
# it is reporting. The check itself is unchanged - the same five questions, the same failure reasons - because a check that lies to
# avoid a second call is worse than one that takes six more seconds. Both reads failing is still a FAIL, and prints the second read's
# reason so the message is about the state that persisted.
if [ "${VAGRO_LIVENESS_INNER:-0}" != "1" ]; then
  FIRST=$(VAGRO_LIVENESS_INNER=1 bash "$0" "$@" 2>&1); RC1=$?
  if [ "$RC1" -eq 0 ]; then printf '%s\n' "$FIRST"; exit 0; fi
  WAIT="${VAGRO_LIVENESS_RETRY_SECONDS:-6}"
  sleep "$WAIT"
  SECOND=$(VAGRO_LIVENESS_INNER=1 bash "$0" "$@" 2>&1); RC2=$?
  printf '%s\n' "$SECOND"
  if [ "$RC2" -eq 0 ]; then
    echo "liveness note: the first read failed ($(printf '%s' "$FIRST" | tail -1)) and the same read passed ${WAIT}s later - a deploy was still rolling out. Nothing was wrong with the release."
    exit 0
  fi
  echo "liveness note: both reads failed, ${WAIT}s apart, so this is the served state and not a rollout."
  exit 1
fi
SHA=${1:-}
BASE=${2:-https://www.vagro.xyz}
if [ -z "$SHA" ]; then
  echo "usage: ops/deploy/liveness.sh <sha> [base-url]" >&2
  exit 2
fi
# LIVENESS_REPO exists so a test can point this at a fixture repository instead of the checkout it lives in. Everything else about
# the check is the same code either way.
cd "${LIVENESS_REPO:-$(dirname "${BASH_SOURCE[0]}")/../..}" || exit 2
git rev-parse --verify "$SHA^{commit}" >/dev/null 2>&1 || { echo "liveness sha=$SHA verdict=FAIL reason=unknown-sha"; exit 1; }

TMP=$(mktemp -d) || exit 2
trap 'rm -rf "$TMP"' EXIT

fail() { echo "liveness sha=$SHA built_from=${BUILT_FROM:-none} chunks=${CHUNKS:-?} verdict=FAIL reason=$1"; exit 1; }

curl -fsS "$BASE/dist/preload.json" -o "$TMP/preload.json" || { echo "liveness sha=$SHA verdict=FAIL reason=preload-unreachable"; exit 1; }
curl -fsS "$BASE/dist/app.js" -o "$TMP/served.js" || { echo "liveness sha=$SHA verdict=FAIL reason=app-unreachable"; exit 1; }
git show "$SHA:public/dist/app.js" > "$TMP/committed.js" 2>/dev/null || { echo "liveness sha=$SHA verdict=FAIL reason=no-dist-at-sha"; exit 1; }

read -r BUILT_FROM BUILT_AT CHUNKS < <(python3 - "$TMP/preload.json" <<'PYJ'
import json, sys
m = json.load(open(sys.argv[1]))
if not isinstance(m, dict):
    print('- - 0'); raise SystemExit
c = m.get('chunks') if isinstance(m.get('chunks'), list) else []
print(m.get('built_from') or '-', m.get('built_at') or '-', len(c))
PYJ
)

# 1. THE MANIFEST MUST NAME A COMMIT, BY SHA. A ref like "main" resolves, so a manifest could say "main" and pass an ancestry
#    test while naming nothing that can be checked. Forty hex characters or it is not an answer.
case "$BUILT_FROM" in
  ''|-) fail manifest-has-no-built_from ;;
  *) printf '%s' "$BUILT_FROM" | grep -Eq '^[0-9a-f]{40}$' || fail built_from-is-not-a-sha ;;
esac
git cat-file -e "$BUILT_FROM^{commit}" 2>/dev/null || fail built_from-not-in-this-repo
git merge-base --is-ancestor "$BUILT_FROM" "$SHA" || fail built_from-is-not-an-ancestor

# 2. NOTHING THE BUNDLE IS BUILT FROM MAY HAVE CHANGED AFTER THE BUILD. The point of naming built_from is that the served bytes
#    came from it; if public/*.js changed between that commit and this one, the served bundle is missing a change and the sha
#    says otherwise. public/dist is the build's own output and is expected to differ; docs and ops do not enter the bundle.
# The diff is written to a file and read back rather than piped into head: a pipeline reports head's status, so a git diff that
# could not run at all - a shallow clone with no merge base, a missing object - would hand back an empty string and read as a clean
# diff. That is the same shape as a check that could not run reporting as a check that found nothing, and it gets its own reason so
# it can never be mistaken for one.
if ! git diff --name-only "$BUILT_FROM" "$SHA" -- public ':!public/dist' > "$TMP/source-diff.txt" 2> "$TMP/source-diff.err"; then
  fail "diff-failed:$(head -1 "$TMP/source-diff.err" | tr -d '\n' | cut -c1-80)"
fi
CHANGED=$(head -5 "$TMP/source-diff.txt")
[ -z "$CHANGED" ] || fail source-changed-after-the-build

# 3. THE SERVED BUNDLE'S OWN IMPORTS MUST EXIST AT THIS SHA. This is the check the first version was missing: it normalised
#    chunk names away and then compared, which erases the only signal that says WHICH build is being served. Every chunk name
#    the served app.js references must be a file in public/dist at the sha - so a bundle built from a later commit cannot pass
#    as an earlier one, however similar the code is.
NAMES=$(grep -oE 'chunk-[A-Za-z0-9_-]+\.js' "$TMP/served.js" | sort -u)
# A served bundle that names no chunks would make the loop below a no-op that passes. It cannot happen while the build splits, and
# the day it stops splitting this check must say so rather than go quietly vacuous - check 5 would still pass, which is exactly how
# a permanent no-op hides.
[ -n "$NAMES" ] || fail no-chunks-in-served-bundle
MISSING=''
for c in $NAMES; do
  git cat-file -e "$SHA:public/dist/$c" 2>/dev/null || MISSING="$MISSING $c"
done
[ -z "$MISSING" ] || fail "chunk-not-in-this-commit:$MISSING"

# 4. THE MANIFEST'S OWN CHUNK LIST MUST BE THE COMMITTED ONE. It was counted and printed and never compared, so a manifest with
#    an empty list printed chunks=0 and passed. Compared as sets, because the served file and the committed one are the same
#    artifact and any difference means one of them is not the other.
MAN=$(python3 - "$TMP/preload.json" "$TMP/committed-manifest.json" "$SHA" <<'PYM'
import json, subprocess, sys
served = json.load(open(sys.argv[1]))
served = served.get('chunks') if isinstance(served, dict) else served
raw = subprocess.run(['git', 'show', sys.argv[3] + ':public/dist/preload.json'], capture_output=True, text=True)
if raw.returncode != 0:
    print('no-committed-manifest'); raise SystemExit
m = json.loads(raw.stdout)
committed = m.get('chunks') if isinstance(m, dict) else m
print('match' if sorted(served or []) == sorted(committed or []) else 'differ %s vs %s' % (sorted(served or []), sorted(committed or [])))
PYM
)
[ "$MAN" = "match" ] || fail "manifest-chunks-$MAN"

# 5. AND THE SERVED CODE MUST BE THIS COMMIT'S CODE. Chunk names are the identity check above; this is the body check, so a
#    rebuild that renames chunks but changes a line still fails.
APP=$(python3 - "$TMP/served.js" "$TMP/committed.js" <<'PYA'
import re, sys
n = lambda s: re.sub(r'chunk-[A-Za-z0-9_-]+\.js', 'chunk-X.js', s)
print('match' if n(open(sys.argv[1]).read()) == n(open(sys.argv[2]).read()) else 'mismatch')
PYA
)
[ "$APP" = "match" ] || fail served-bundle-is-not-this-commit

echo "liveness sha=$SHA built_from=$BUILT_FROM built_at=$BUILT_AT chunks=$CHUNKS app=$APP verdict=PASS"
