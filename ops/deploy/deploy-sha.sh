#!/bin/bash
# Deploy an already-merged sha to Heroku with the same mechanism the deploy gate uses after a merge: archive the sha,
# upload it as a source blob, create a build, poll it. Exists because a gate whose state file was lost can no longer
# finish itself, and the work it was deploying is already merged and green.
set -e
SHA="$1"; [ -n "$SHA" ] || { echo "usage: deploy-sha.sh <sha>"; exit 1; }
H="${HEROKU_API_TOKEN:-$(cat "${HEROKU_TOKEN_FILE:-$HOME/.vault/heroku-api-token-little-kerala-glaqz-a00d76/password}" 2>/dev/null)}"
[ -n "$H" ] || { echo "BLOCKED: no Heroku token in HEROKU_API_TOKEN (or HEROKU_TOKEN_FILE)"; exit 1; }; A=c52e760e-4426-42a2-9efb-780f670dafe5
cd ${VAGRO_REPO:-${VAGRO_HOME:-/home/sandbox}/lw-clean}
BG=/tmp/bid-$$; rm -rf "$BG"; mkdir -p "$BG"; git archive "$SHA" | tar -x -C "$BG"; echo "${SHA:0:7}" > "$BG/build-id.txt"
# #1467 the merge audit is derived at DEPLOY time from the sha that is shipping: at build time the branch does not yet contain the
# merges that landed after it, so the number would lag the thing it counts.
# #1525 THE PATH WAS WRONG AND NOTHING SAID SO. The bundle lives at public/dist, not dist, so this wrote into a directory the archive
# does not have: node exited with ENOENT, the `|| echo` swallowed it, and the deploy shipped with the health body reporting the merge
# audit as "not measured" on every deploy this line has ever run. A path that exists only in a comment is not a measurement, so the
# directory is created first and the file is checked after, and a missing audit still does not stop a deploy - it names itself.
mkdir -p "$BG/public/dist"
node "$(dirname "$0")/merge-audit.mjs" "$BG/public/dist/merge-audit.json" "$SHA" || echo "merge-audit: not written (deploy continues; health will say it was not measured)"
[ -s "$BG/public/dist/merge-audit.json" ] || echo "merge-audit: public/dist/merge-audit.json is empty or absent after the run (deploy continues; the served build will report it as not measured)"
tar -czf /tmp/src-$$.tgz -C "$BG" .
R=$(curl -s -X POST https://api.heroku.com/apps/$A/sources -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3")
PUT=$(echo "$R"|jq -r .source_blob.put_url); GET=$(echo "$R"|jq -r .source_blob.get_url)
curl -s -o /dev/null -w "put %{http_code}\n" -X PUT -H "Content-Type:" --data-binary @/tmp/src-$$.tgz "$PUT"
BID=$(curl -s -X POST https://api.heroku.com/apps/$A/builds -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3" -H "Content-Type: application/json" -d "{\"source_blob\":{\"url\":\"$GET\"}}" | jq -r .id)
echo "build $BID"
for i in $(seq 1 20); do
  S=$(curl -s https://api.heroku.com/apps/$A/builds/$BID -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3" | jq -r .status)
  echo "  $i $S"
  case "$S" in succeeded) echo "DEPLOYED $SHA"; rm -rf "$BG" /tmp/src-$$.tgz; exit 0;; failed) echo "BUILD FAILED"; exit 1;; esac
  sleep 5
done
echo "TIMED OUT waiting for build $BID"; exit 1
