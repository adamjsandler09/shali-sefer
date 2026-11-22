#!/bin/zsh
# Parameter sweep of the joint cut DP on the TRAIN half (every 4th section), all corpora in parallel; prints the NEW rows.
#   tools/align-check/tune.sh '{"pNone":0.3}' '{"W":24}' ...   (run from the repo root)
mkdir -p .cache/tune
for v in "$@"; do
  n=$(echo "$v" | tr -cd 'A-Za-z0-9.')
  node tools/align-check/evalshas.js --half train --every 4 --opts "{\"rf\":$v}" --name "tune-$n" > ".cache/tune/$n.out" 2>&1 &
done
wait
for v in "$@"; do n=$(echo "$v" | tr -cd 'A-Za-z0-9.'); echo "## $v"; grep -E " (NEW|BASE) " ".cache/tune/$n.out" | sed -E 's/segs +[0-9]+ lines +[0-9]+ \| //; s/ \| sanity.*//' | cut -c1-200; done
