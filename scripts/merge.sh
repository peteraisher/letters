#!/bin/bash
# scripts/merge.sh branch "message": types, tests and overlays must pass; then commit everything, merge to main and wait for GitHub to have it
set -e; cd "$(dirname "$0")/.."; T=$(mktemp -d)
npx tsc --noEmit; npx vitest run > $T/tests 2>&1 || { grep -E "×|Assert|^\+ +\"" $T/tests; exit 1; }
for l in $(git status --porcelain letters | grep -o 'letters/[a-z]\.yaml' | cut -c9); do
  scripts/check-seen.sh $l > $T/seen; head -4 $T/seen; if grep MISPLACED $T/seen; then echo 'NOT MERGED'; exit 1; fi; done
[ "$(git branch --show-current)" = main ] && git switch -qc "$1"
git add -A; git commit -qm "$2"
b=$(git branch --show-current); git push -q . HEAD:main; git switch -q main; git branch -qd "$b"
for i in $(seq 12); do scripts/mirror.sh --check && break; sleep 3; done; git log --oneline -1; git status -sb | head -1
