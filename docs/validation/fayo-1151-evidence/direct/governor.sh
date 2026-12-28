set -eu
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-concurrency=2 tests/{em-request-budget,market-governor-classification-compat,market-request-governor,market-data-center-e2e,quote-source-window-quality}.test.js'
