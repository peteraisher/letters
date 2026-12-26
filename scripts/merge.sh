#!/bin/bash
# scripts/merge.sh branch "message": types, tests and overlays must pass; then commit everything, merge to main and wait for GitHub to have it
set -e; cd "$(dirname "$0")/.."; T=$(mktemp -d)
changed=$(git status --porcelain letters | grep -oE 'letters/[a-z]+\.yaml' | grep -vE 'palette|seen' | sed -E 's|letters/(.*)\.yaml|\1|' | sort -u || true)
{ [ -z "$changed" ] || { npx vite-node tools/off.ts -- limit=11 $changed; HOW=check scripts/check-seen.sh $changed; HOW=added scripts/check-seen.sh $changed | grep 'STICKS OUT' || true; }; } > $T/seen 2>&1 & seen=$!
npx tsc --noEmit; npx vitest run > $T/tests 2>&1 || { grep -E "×|Assert|^\+ +\"" $T/tests; exit 1; }
wait $seen || true; head -4 $T/seen; grep -E 'FILLED|STRAIGHT' $T/seen || true; if grep -E 'MISPLACED|Error|STICKS OUT|LEFT OUT ink ([6-9][0-9]|[0-9]{3})|REACHES OUT|TOO FAR' $T/seen | sort -u | head;  grep -qE 'MISPLACED|Error|STICKS OUT|LEFT OUT ink ([6-9][0-9]|[0-9]{3})|REACHES OUT|TOO FAR' $T/seen; then echo 'NOT MERGED'; exit 1; fi
[ "$(git branch --show-current)" = main ] && git switch -qc "$1"
git add -A; git commit -qm "$2"
b=$(git branch --show-current); git push -q . HEAD:main; git switch -q main; git branch -qd "$b"
for i in $(seq 12); do scripts/mirror.sh --check && break; sleep 3; done; git log --oneline -1; git status -sb | head -1
