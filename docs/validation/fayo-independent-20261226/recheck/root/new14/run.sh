#!/bin/bash
# Only a detached tar export. The last pass is an unapproved isolated comparison
# under an original dependency freeze. Never update a frozen digest to make it pass.
set -euo pipefail
umask 077
src=$(realpath "$1");dest=$(realpath -m "$2")
base=$(dirname "$(realpath "$0")")
audit=$(realpath "$3")
test ! -e "$dest" && test "$(node -v)" = v22.23.4
test "$(git -C "$src" rev-parse HEAD)" = 14f8c342c683ac91c04c73a39988521ff708d72e
test -z "$(git -C "$src" status --porcelain)"
mkdir -p "$dest"/{tmp,home,tree}
git -C "$src" rev-parse HEAD HEAD^{tree} >"$dest/pin"
git -C "$src" archive HEAD V6_BO docs/validation |tar -x -C "$dest/tree"
cd "$dest/tree"
git apply --check "$audit/root/provenance/shared-cases.diff"
git apply "$audit/root/provenance/shared-cases.diff"
cd V6_BO
env -i PATH="$PATH" LANG=C.UTF-8 HOME="$dest/home" TMPDIR="$dest/tmp" OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 unshare -Urn bash -se -- "$base" "$dest" "$audit" <<'INNER'
set -eu
ip link set lo up
python3 -c 'import socket;assert [n for _,n in socket.if_nameindex()]==["lo"]'
for v in candidate isolated;do
 if [[ $v = isolated ]];then
  (cd .. && git apply --check "$1/secondary.diff" && git apply "$1/secondary.diff")
 fi
 node "$3/root/provenance/exercise.cjs" "$2/$v-ext.json"
 node "$3/strategy/capture-check.cjs" "$2/$v-capture.json" >"$2/$v-capture.log"
 for g in extra original;do
  files=(tests/fayo-capture-provenance.test.js)
  if [[ $g = original ]];then files=(tests/fayo-forward-provenance.test.js tests/fayo-recheck-selection.test.js);fi
  rc=0
  node --test --test-concurrency=1 --test-reporter=tap "${files[@]}" >"$2/$v-$g.tap" 2>&1 || rc=$?
  echo "$rc" >"$2/$v-$g.exit"; tail -8 "$2/$v-$g.tap"
 done
done
INNER
