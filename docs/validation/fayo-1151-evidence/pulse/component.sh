set -eu
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-concurrency=2 tests/{fayo-pulse-clocks,fayo-pulse-breadth,phoenix-focus-clock,phoenix-market-candidate-quality,phoenix-local-market-absence,phoenix-empty-market-identity,phoenix-runtime-status-wording,phoenix-tianshu-closeout}.test.mjs tests/{market-batch-evidence,fayo-simple-picks,fayo-turnover-decision-clock}.test.js'
