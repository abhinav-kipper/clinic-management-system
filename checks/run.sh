#!/bin/bash
# Opens the app in a real browser and clicks through it. Needs Node and Playwright (npm i playwright && npx playwright install chromium).
# Takes a few minutes. "ok" lines passed, "FAIL" lines did not. Pictures land in checks/out.
cd "$(dirname "$0")"; mkdir -p out rp k
seen() { n=$1; shift; timeout 90 node -r ./guide-seen.js "$n.js" "$@" > "out/$n.txt" 2>&1; }
plain() { n=$1; o=$2; shift 2; timeout 90 node "$n.js" "$@" > "out/$o.txt" 2>&1; }
(seen pages "$PWD/out"; seen links k) & (seen appointments "$PWD/out"; seen calendar) & (seen patients "$PWD/out"; seen reports) & (seen flows "$PWD/out"; plain guide-page guide-page) & wait
(plain guide-owner guide-owner) & (plain guide-desk guide-desk) & (plain guide-switching guide-switching) & wait
(plain guide-care guide-care) & (plain sounds sounds) & (plain online online) & (plain discounts discounts) & wait
plain menu menu; plain feedback feedback; plain several several; plain second second; plain testers testers; plain phone phone; plain told told; plain monkey monkey 1 400
for r in owner desk doctor therapist; do plain guide-walk "walk-$r" 390 844 $r & done; wait
for i in 0 1 2 3; do timeout 90 node -r ./guide-seen.js widths.js $i > out/widths-$i.txt 2>&1 & done; wait
for m in reports online; do for i in 0 1 2 3; do timeout 90 node -r ./guide-seen.js widths.js $i $m > out/$m-$i.txt 2>&1 & done; wait; done
bad=$(grep -l "FAIL\|TIMEOUT\|ERR" out/*.txt | grep -v walk-); echo "${bad:-All checks passed}"
for r in owner desk doctor therapist; do echo "$r guide: $(grep -c 'done after' out/walk-$r.txt) chapters finished"; done
