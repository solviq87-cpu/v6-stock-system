#!/bin/bash
set -euo pipefail
umask 077
z=$(realpath "$1")
here=$(dirname "$(realpath "$0")")
test "$(git -C "$z/replay" rev-parse HEAD^{tree})" = 78a1230cd701d88acbbc636f8f214959a05b72f6
test "$(git -C "$z/replay" rev-parse HEAD^)" = 897c017768298a331107ed202c4399db5ee67882
test -z "$(git -C "$z/replay" remote)"
f="$z/selected";test ! -e "$f";mkdir -p "$f/home" "$f/tmp"
cd "$z/replay/V6_BO"
mapfile -t tests <"$here/union-files.txt"
for t in "${tests[@]}";do test -f "$t"||{ echo "unknown $t";exit 1; };done
date -u +%FT%TZ >"$f/start"
rc=0
env -i PATH="$PATH" LANG=C.UTF-8 HOME="$f/home" TMPDIR="$f/tmp" OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 unshare -Urn bash -ec 'ip link set lo up
python3 -c "import socket;assert socket.if_nameindex()==[(1,\"lo\")]"
test "$(node -v)" = v22.23.4
node --test --test-concurrency=1 --test-timeout=180000 --test-reporter=tap "$@"' sh "${tests[@]}" >"$f/result.tap" 2>&1 ||rc=$?
date -u +%FT%TZ >"$f/stop";echo "$rc" >"$f/exit"
tail -9 "$f/result.tap"
exit "$rc"
