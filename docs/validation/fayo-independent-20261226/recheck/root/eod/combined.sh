#!/bin/bash
# On a new detached worktree. Logs and local historical prices stay private.
set -euo pipefail
umask 077
repo=$(realpath "$1")
evidence=$(realpath "$2")
prices=$(realpath "$3")
tmp=$(realpath "$4")
pin=3e29ad446a3b3f053d8090ed46a85015617723fe
test "$(git -C "$repo" rev-parse HEAD)" = "$pin"
test -z "$(git -C "$repo" branch --show-current)"
test -z "$(git -C "$repo" status --porcelain)"
test ! -e "$tmp/combined"
test -f "$prices/tencent600519.meta"
test -f "$prices/tencent600519.json"
mkdir "$tmp/combined"
cd "$repo"
for n in progress-input progress-counts capture-source capture-receipt; do
 git apply --check "$evidence/strategy/$n.patch"
 git apply "$evidence/strategy/$n.patch"
done
cd V6_BO
dest="$tmp/combined"
mkdir "$dest/home" "$dest/temp"
cp "$evidence"/root/forward/{cards.py,entry.cjs} "$dest/"
env -i LANG=C.UTF-8 PATH="$PATH" HOME="$dest/home" TMPDIR="$dest/temp" PYTHONDONTWRITEBYTECODE=1 FAYO_PRIVATE="$prices" unshare -Urn bash -c '
 set -euo pipefail
 ip link set lo up
 s=$1
 out=$2
 test "$(node -v)" = v22.23.4
 python3 -c "import socket; assert socket.if_nameindex()==[(1,\"lo\")]"
 node "$s/capture-check.cjs" "$out/capture.json" >"$out/capture.log" 2>&1
 node "$s/forward.cjs" "$out/forward.json" >"$out/forward.log" 2>&1
 node "$out/entry.cjs" cards >"$out/reader.log" 2>&1
 node --test --test-reporter=tap --test-concurrency=1 tests/fayo-forward-progress.test.js tests/factor-evidence-capture.test.js tests/factor-maturity-link.test.js tests/factor-authorized-market-bridge.test.js tests/factor-daily-research-cycle.test.js tests/factor-research-agent.test.js tests/learning-runtime-preflight.test.js >"$out/replay.tap" 2>&1
' -- "$evidence/strategy" "$dest"
git diff --stat
tail -8 "$dest/replay.tap"
