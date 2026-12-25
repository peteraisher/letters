#!/bin/bash
# Fits several forms side by side: scripts/fit-all.sh e "small 510" "small 777 pen" …
l=$1; shift
for a in "$@"; do (npx vite-node scripts/fit.ts -- $l $a 2>&1 | grep -v '^ *at ' | tail -3) & while [ $(jobs -r | wc -l) -ge 6 ]; do sleep .3; done; done; wait
