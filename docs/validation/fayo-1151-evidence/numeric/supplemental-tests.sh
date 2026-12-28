#!/bin/bash
set -eu
cd V6_BO
unshare -Urn bash -c 'ip link set lo up && exec node "$@"' -- --test --test-concurrency=2 test/{muse-p1b-recon-health-recalc,muse-takeover-batch4,muse-redblue-l6,muse-regression-l6}.test.mjs tests/{dtl-nextbatch-consumers,dtl-nextbatch2-consumers,dtl-original-data-kind-pairs,dtl-original-liquidity-rerun,dtl-original-market-consumers,dtl-original-market-timing,dtl-original-pattern-eligibility-rerun,dtl-original-research-consumers}.test.js
