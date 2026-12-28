set -eu
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-concurrency=2 tests/*hithink*.test.js tests/{market-source-cadence,quote-observation-view,market-batch-evidence,refresh-cadence-ssot}.test.js tests/market-layer-isolation.test.mjs'
