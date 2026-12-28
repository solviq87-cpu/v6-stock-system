set -eu
ip link set lo up
cd V6_BO
node --test --test-concurrency=2 tests/{phoenix-focus-clock,phoenix-ranked-quotes,phoenix-22pools-folding,pool-evidence,fayo-pool-cap-projection}.test.mjs tests/{phoenix-focus-consumers,phoenix-focus-dashboard,fayo-market-evidence,fayo-pool-price,app-version-consistency,sw-cache-version,service-worker-upgrade}.test.js
