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
# #1644 THE SERVED STYLESHEET HAS TO BE THE ONE IN THE ARCHIVE. The page loads /style.min.css, and on 1 Jan a CSS change shipped
# as a no-op because the rebuilt stylesheet was never committed: the deploy reported success, the site served the old file, and
# nothing anywhere said so. The hash of the file in this archive is the expectation; the hash of what the site serves is the fact;
# a deploy that cannot show the two agree fails here rather than in a screenshot three hours later.
# #1646 the expectation is its own script so its failure case can be tested: an empty expectation is a failure, not a skip.
CSS_WANT=$(bash "$(dirname "$0")/stylesheet-want.sh" "$BG")
tar -czf /tmp/src-$$.tgz -C "$BG" .
R=$(curl -s -X POST https://api.heroku.com/apps/$A/sources -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3")
PUT=$(echo "$R"|jq -r .source_blob.put_url); GET=$(echo "$R"|jq -r .source_blob.get_url)
curl -s -o /dev/null -w "put %{http_code}\n" -X PUT -H "Content-Type:" --data-binary @/tmp/src-$$.tgz "$PUT"
BID=$(curl -s -X POST https://api.heroku.com/apps/$A/builds -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3" -H "Content-Type: application/json" -d "{\"source_blob\":{\"url\":\"$GET\"}}" | jq -r .id)
echo "build $BID"
for i in $(seq 1 20); do
  S=$(curl -s https://api.heroku.com/apps/$A/builds/$BID -H "Authorization: Bearer $H" -H "Accept: application/vnd.heroku+json; version=3" | jq -r .status)
  echo "  $i $S"
  case "$S" in
    succeeded)
      echo "DEPLOYED $SHA"
      # the served stylesheet is checked against the archive, with a few retries for the rollout
      CSS_GOT=""
      for j in $(seq 1 8); do
        CSS_GOT=$(curl -s https://www.vagro.xyz/style.min.css | sha256sum | awk '{print $1}')
        [ "$CSS_GOT" = "$CSS_WANT" ] && break
        sleep 5
      done
      if [ "$CSS_GOT" != "$CSS_WANT" ]; then
        echo "STYLESHEET MISMATCH: the site serves a different /style.min.css than this archive carries"
        echo "  archive: $CSS_WANT"
        echo "  served:  $CSS_GOT"
        echo "  A CSS change that did not ship is the fault this check exists for: commit the rebuilt public/style.min.css."
        rm -rf "$BG" /tmp/src-$$.tgz
        exit 1
      fi
      echo "stylesheet: served hash matches the archive ($CSS_WANT, compared after $j attempt(s))" 
      rm -rf "$BG" /tmp/src-$$.tgz; exit 0;;
    failed) echo "BUILD FAILED"; exit 1;;
  esac
  sleep 5
done
echo "TIMED OUT waiting for build $BID"; exit 1
