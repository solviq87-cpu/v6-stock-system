#!/bin/bash
# Same 300 second test timeout and nested 45 second reader timeout. One file at a time.
set -euo pipefail
umask 077
P="$(realpath "$1")";Z="$(realpath -m "$2")"
test "$(node -v)" = v22.23.4
test ! -e "$Z"
test -z "$(git -C "$P" status --porcelain)"
test "$(git -C "$P" rev-parse HEAD)" = 649386b78cd12f41f0698da6368d01a2973d6f23
mkdir -p "$Z"/{home,tmp}
cd "$P/V6_BO"
env -i PATH="$PATH" LANG=C.UTF-8 HOME="$Z/home" TMPDIR="$Z/tmp" unshare -Urn bash -eu -c '
ip link set lo up
python3 -c "import socket; assert socket.if_nameindex()==[(1,\"lo\")]"
for k in store queue;do
 name=tests/stock-observation-$k.test.js
 date -u +%FT%TZ >"$1/$k-start"
 sha256sum "$name" >"$1/$k.sha256"
 rc=0
 node --test --test-concurrency=1 --test-timeout=300000 --test-reporter=tap "$name" >"$1/$k.tap" 2>&1 || rc=$?
 echo "$k $rc" >>"$1/status"
 date -u +%FT%TZ >"$1/$k-end"
 tail -8 "$1/$k.tap"
done
' -- "$Z"
! grep -v ' 0$' "$Z/status"
