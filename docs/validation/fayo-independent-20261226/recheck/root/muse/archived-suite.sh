set -euo pipefail
P=$(realpath "$1")
Z=$(realpath "$2")
nodeHome=$(dirname "$(command -v node)")
test "$(node -v)" = v22.23.4
test -d "$Z" && test ! -e "$Z/result.tap"
test -z "$(git -C "$P" status --porcelain | grep '^?? ' || :)"
cd "$P/V6_BO"
env -i PATH="$nodeHome:/bin:/usr/bin" HOME="$Z" TMPDIR="$Z" LANG=C.UTF-8 unshare -Urn bash -c 'set -eu; ip link set lo up
python3 -c "import socket; assert socket.if_nameindex()==[(1,\"lo\")]"
node -p "process.version"
node --test --test-timeout=90000 --test-concurrency=2 --test-reporter=tap "test/*.test.mjs"' >"$Z/result.tap" 2>&1
