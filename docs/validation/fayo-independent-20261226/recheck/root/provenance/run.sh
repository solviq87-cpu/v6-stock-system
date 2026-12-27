#!/bin/bash
# SOURCE: clean checkout. DST: new private directory. No Git operations on the source, only reads.
set -euo pipefail
umask 077
src=$(realpath "$1");dest=$(realpath -m "$2")
base=$(dirname "$(realpath "$0")")
audit=$(realpath "$3")
test ! -e "$dest" && test "$(node -v)" = v22.23.4
case "$(git -C "$src" rev-parse HEAD)" in
 19739e0ab5c7fef6c40ec41002877c2fe1c30e89|aa526144453b477752f72deb06c00f3418e3e3d7) ;;
 *) exit 1;;
esac
test -z "$(git -C "$src" status --porcelain)"
mkdir -p "$dest"/{tmp,home,tree}
git -C "$src" rev-parse HEAD HEAD^{tree} >"$dest/pin"
git -C "$src" archive HEAD V6_BO |tar -x -C "$dest/tree"
cd "$dest/tree"
git apply --check "$base/shared-cases.diff"
git apply "$base/shared-cases.diff"
cd V6_BO
env -i PATH="$PATH" LANG=C.UTF-8 HOME="$dest/home" TMPDIR="$dest/tmp" OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 unshare -Urn bash -se -- "$base" "$dest" "$audit" "${4:-matrix}" <<'INNER'
set -eu
ip link set lo up
python3 -c 'import socket;assert [n for _,n in socket.if_nameindex()]==["lo"]'
for v in original v2; do
 if [[ $v = v2 ]]; then
  (cd .. && git apply --check "$1/shared.diff" && git apply "$1/shared.diff")
 fi
 node "$1/exercise.cjs" "$2/$v-ext.json"
 node "$3/strategy/capture-check.cjs" "$2/$v-capture.json" >"$2/$v-capture.log"
 rc=0
 node --test --test-reporter=tap tests/fayo-capture-provenance.test.js >"$2/$v-case.tap" 2>&1 || rc=$?
 if [[ $v = v2 ]]; then test $rc = 0; else test $rc = 1; grep -qx '# fail 11' "$2/$v-case.tap"; fi
 tail -8 "$2/$v-case.tap"
done
if [[ "$4" = suites ]]; then
 mapfile -t files <"$1/suites.txt"
 node --test --test-timeout=240000 --test-concurrency=1 --test-reporter=tap "${files[@]}" >"$2/v2.tap" 2>&1
 tail -8 "$2/v2.tap"
fi
INNER
