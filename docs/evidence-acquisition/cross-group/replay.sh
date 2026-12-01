#!/bin/bash
# Inputs are read-only local samples. No fetch, production writes or callbacks.
set -euo pipefail
root=$(git rev-parse --show-toplevel)
samples=${1:?usage: replay.sh /path/to/authorized/local/samples}
samples=$(realpath "$samples")
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
e2=717788bb67b850d8cd284f845c0d64d1e30ba155
e1=7d37256e19cd5a945db48733e7f2dbb0a08fc087
e3=07989c41bb44aa50fb226aa35c49522a41e88951

git -C "$root" archive "$e2" V6_BO/src V6_BO/config V6_BO/strategies V6_BO/public | tar -xf - -C "$dir"
core=V6_BO/src/core
for file in evidence-contract data-source-lineage; do
  git -C "$root" show "$e1:$core/$file.js" > "$dir/$core/$file.js"
done
for file in fayo-e3-cninfo-intake fayo-e3-evidence-bridge fayo-e3-financial-table fayo-e3-pdf-pages; do
  git -C "$root" show "$e3:$core/$file.js" > "$dir/$core/$file.js"
done
node "$root/docs/evidence-acquisition/cross-group/replay.cjs" "$dir/$core" "$samples" "$e1" "$e2" "$e3"
