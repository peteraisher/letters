#!/usr/bin/env bash
# Pushes local main to origin now and says whether origin matches.
#   scripts/mirror.sh           push, then compare
#   scripts/mirror.sh --check   compare only
set -u
if [ "${1:-}" != --check ]; then
  git push -q origin main || { echo "mirror: push failed" >&2; exit 1; }
fi
git fetch -q origin main || exit 1
l="$(git rev-parse main)" r="$(git rev-parse origin/main)"
[ "$l" = "$r" ] && { echo "mirror: origin/main = main (${l:0:9})"; exit 0; }
echo "mirror: main ${l:0:9}, origin/main ${r:0:9}: differ" >&2
tail -3 "$(git rev-parse --git-common-dir)/mirror.log" >&2 2>/dev/null
exit 1
