#!/bin/bash
set -eu
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-concurrency=2 tests/{system-pick-core-independence,market-workspace-refresh,fayo-simple-picks,fayo-home-selection,phoenix-focus-dashboard,phoenix-focus-consumers,sw-cache-version,fayo-pool-price}.test.js tests/{pool-expiry,phoenix-home-stock-fields,phoenix-22pools-folding,phoenix-focus-clock,fayo-pulse-clocks,phoenix-tianshu-closeout,fayo-pool-cap-projection}.test.mjs'
