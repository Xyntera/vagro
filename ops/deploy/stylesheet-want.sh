#!/bin/bash
# The stylesheet the deploy must serve, or a refusal. Exists as its own script because the guard's failure case is the case that
# matters - a tree where the rebuilt stylesheet was never committed - and a case that can only be reached by deploying cannot be
# tested. #1646: an empty expectation used to skip the comparison and still print "matches", which is the guard saying the
# opposite of the truth on the day it matters.
set -e
DIR="$1"; [ -n "$DIR" ] || { echo "usage: stylesheet-want.sh <archive-dir>"; exit 2; }
WANT=$(sha256sum "$DIR/public/style.min.css" 2>/dev/null | awk '{print $1}')
if [ -z "$WANT" ]; then
  echo "STYLESHEET MISSING FROM THE ARCHIVE: public/style.min.css is not in this build, so the page's own stylesheet cannot be served or checked."
  echo "  expected: $DIR/public/style.min.css"
  echo "  A tree without it is a tree whose CSS change never shipped: run the build and commit public/style.min.css before deploying."
  exit 1
fi
echo "$WANT"
