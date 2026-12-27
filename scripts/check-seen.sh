#!/bin/bash
# How far each drawing is off its photograph, worst first: scripts/check-seen.sh e, or several letter files at once.
# JOBS=7 measures seven forms at a time instead of four.
# HOW=check also measures the originals that we may not show, if they are on this computer.
# HOW=missed only looks for ink we left out, such as serifs.
# SHEET=sheet with it draws each one, spots numbered, into proofs/missed/.
# HOW=added looks for ink of ours where the letter has none; in a typeface, STICKS OUT is a fault. In a photograph it is often only pale ink.
# HOW=holes only looks for holes in the letters that we inked over, in the unshown originals too, if they are on this computer.
T=$(mktemp -d); mkdir -p proofs; npx rolldown scripts/fit.ts -o proofs/fit.mjs --platform node --external @resvg/resvg-js --external yaml > /dev/null || exit 1
for l in "$@"; do
  node -e "const {parse}=require('yaml'),fs=require('fs');const r=f=>parse(fs.readFileSync(f,'utf8'));for(const l of r('letters/$l.yaml').lines)for(const s of l.stages??[])if(s.seen)console.log('$l',l.id,s.year,'${HOW:-check}', '$SHEET');
    if('$HOW')for(const [k,v] of Object.entries(r('letters/seen.yaml')))if(k.startsWith('$l ')&&fs.existsSync(v.file))console.log(k,'$HOW','$SHEET')"
done | sed 's/ *$//' > $T/forms  # a space at the end of a line would make xargs join it to the next
xargs -P ${JOBS:-4} -L 1 node proofs/fit.mjs < $T/forms > $T/found || bad=1
sort -t' ' -k6 -rn $T/found
[ $(wc -l < $T/found) -ge $(wc -l < $T/forms) ] || echo "Error: only $(wc -l < $T/found) of $(wc -l < $T/forms) forms were measured"
