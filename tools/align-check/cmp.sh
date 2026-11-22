#!/bin/zsh
# usage: tools/align-check/cmp.sh <label> <extra run.js args...>   compact held-out/train scores, all corpora (run from the repo root)
L=$1; shift
{ node tools/align-check/run.js --set full --corpus bavli,mishnah,tanach --name $L --examples 0 "$@"; node tools/align-check/run.js --corpus other --name ${L}o --examples 0 "$@"; } 2>/dev/null | grep -E "^(bavli|mishnah|tanach|other) |layout|lexical|SPILL" | sed -E 's/by type.*//; s/\(off-by-one [0-9.]+%\)//; s/English words whose best Hebrew partner is on a neighbour line/E/; s/Hebrew words whose translation landed on a neighbour/H/; s/ sections [0-9]+  segments [0-9]+//; s/anchored-lines [0-9.]+% \| //' | cut -c1-300
