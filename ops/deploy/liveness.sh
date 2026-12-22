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
# dist/preload.json), and this script asks two questions instead of one:
#   1. did the code that produced the served bundle come from this history?  built_from must be the sha itself or an ancestor of it
#   2. is the served bundle the same bytes as that sha's?                   dist/app.js compared with chunk names normalised
#
# Exit 0 = PASS, 1 = FAIL, 2 = usage. Prints one verdict line; anything else is detail above it.
set -u
SHA=${1:-}
BASE=${2:-https://www.vagro.xyz}
if [ -z "$SHA" ]; then
  echo "usage: ops/deploy/liveness.sh <sha> [base-url]" >&2
  exit 2
fi
cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 2
git rev-parse --verify "$SHA^{commit}" >/dev/null 2>&1 || { echo "liveness sha=$SHA verdict=FAIL reason=unknown-sha"; exit 1; }

TMP=$(mktemp -d) || exit 2
trap 'rm -rf "$TMP"' EXIT

curl -fsS "$BASE/dist/preload.json" -o "$TMP/preload.json" || { echo "liveness sha=$SHA verdict=FAIL reason=preload-unreachable"; exit 1; }
curl -fsS "$BASE/dist/app.js" -o "$TMP/served.js" || { echo "liveness sha=$SHA verdict=FAIL reason=app-unreachable"; exit 1; }
git show "$SHA:public/dist/app.js" > "$TMP/committed.js" 2>/dev/null || { echo "liveness sha=$SHA verdict=FAIL reason=no-dist-at-sha"; exit 1; }

BUILT_FROM=$(python3 -c "import json,sys; m=json.load(open(sys.argv[1])); print(m.get('built_from','') if isinstance(m,dict) else '')" "$TMP/preload.json")
BUILT_AT=$(python3 -c "import json,sys; m=json.load(open(sys.argv[1])); print(m.get('built_at','') if isinstance(m,dict) else '')" "$TMP/preload.json")
CHUNKS=$(python3 -c "import json,sys; m=json.load(open(sys.argv[1])); c=m.get('chunks') if isinstance(m,dict) else m; print(len(c or []))" "$TMP/preload.json")

# The manifest must name a commit, and that commit must be this one or behind it. A manifest that says nothing (an older dist, a
# hand-built bundle) cannot answer the question, and "cannot answer" is a FAIL here rather than a pass with a caveat.
if [ -z "$BUILT_FROM" ] || [ "$BUILT_FROM" = "unknown" ]; then
  echo "liveness sha=$SHA chunks=$CHUNKS verdict=FAIL reason=manifest-has-no-built_from"
  exit 1
fi
git cat-file -e "$BUILT_FROM^{commit}" 2>/dev/null || { echo "liveness sha=$SHA built_from=$BUILT_FROM chunks=$CHUNKS verdict=FAIL reason=built_from-not-in-this-repo"; exit 1; }
if ! git merge-base --is-ancestor "$BUILT_FROM" "$SHA"; then
  echo "liveness sha=$SHA built_from=$BUILT_FROM chunks=$CHUNKS verdict=FAIL reason=built_from-is-not-an-ancestor"
  exit 1
fi

APP=$(python3 - "$TMP/served.js" "$TMP/committed.js" <<'PYA'
import re, sys
n = lambda s: re.sub(r'chunk-[A-Za-z0-9_-]+\.js', 'chunk-X.js', s)
a = open(sys.argv[1]).read(); b = open(sys.argv[2]).read()
print('match' if n(a) == n(b) else 'mismatch')
PYA
)
if [ "$APP" != "match" ]; then
  echo "liveness sha=$SHA built_from=$BUILT_FROM built_at=$BUILT_AT chunks=$CHUNKS app=$APP verdict=FAIL reason=served-bundle-is-not-this-commit"
  exit 1
fi
echo "liveness sha=$SHA built_from=$BUILT_FROM built_at=$BUILT_AT chunks=$CHUNKS app=$APP verdict=PASS"
