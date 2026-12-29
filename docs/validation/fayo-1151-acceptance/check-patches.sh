#!/usr/bin/env bash
# Apply only inside a disposable export of the exact candidate.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(git -C "$here" rev-parse --show-toplevel)
candidate=b2704df11009c71d2f2a99e7f50339cf87352e5b
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
git -C "$root" archive "$candidate" V6_BO | tar -xf - -C "$work"
for f in review/readout pools/readouts pools/role-cache pools/ambiguity diagnostics stock-clock accounts/detail auction-date
do
 git -C "$work" apply --check "$here/$f.patch"
 git -C "$work" apply "$here/$f.patch"
done
cd "$work/V6_BO"
node --check server.js
node --check public/nova/market.js
unshare -rn bash -ec '
 ip link set lo up
 node --test --test-concurrency=1 tests/fayo-1151-pool-refresh.test.mjs tests/fayo-pulse-clocks.test.mjs tests/fayo-realtime-coordination.test.mjs tests/phoenix-home-stock-fields.test.mjs tests/fayo-1151-market-session-edge.test.js tests/fayo-1151-live-view-clock.test.mjs tests/pool-linkage-review.test.js tests/fayo-c23-learning-clock.test.mjs
'
