#!/bin/bash
# Point to two different private result directories for the control and the proposed build.
set -euo pipefail
umask 077
here=$(dirname "$(realpath "$0")")
P=$(realpath "$1"); Z=$(realpath "$2")
mkdir -p "$Z/home" "$Z/tmp"
test ! -e "$Z/native.tap"
test "$(node -v)" = v22.23.4
cd "$P/V6_BO"
git rev-parse HEAD >"$Z/head"
git diff --name-only >"$Z/files"
date -u +%FT%TZ >"$Z/started"
set +e
env -i PATH="$PATH" OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 HOME="$Z/home" TMPDIR="$Z/tmp" LANG=C.UTF-8 unshare -Urn bash -c 'set -eu; ip link set lo up
python3 -c "import socket; assert socket.if_nameindex()==[(1,\"lo\")]"
mapfile -t files <"$1"
test "${#files[@]}" -ge 81
node --test --test-concurrency=1 --test-timeout=180000 --test-reporter=tap "${files[@]}"' -- "$here/consumers.txt" >"$Z/native.tap" 2>&1
rc=$?
set -e
date -u +%FT%TZ >"$Z/finished"
printf "%s\n" "$rc" >"$Z/exit"
echo "native exit $rc"
exit "$rc"
