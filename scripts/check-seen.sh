#!/bin/bash
# How far each drawing is off its photograph, worst first: scripts/check-seen.sh e
for l in "$@"; do
  node -e "const {parse}=require('yaml');for(const l of parse(require('fs').readFileSync('letters/$l.yaml','utf8')).lines)for(const s of l.stages)if(s.seen)console.log(l.id,s.year,'check')"
done | xargs -P 6 -L 1 npx vite-node scripts/fit.ts -- "$1" | sort -t' ' -k6 -rn
