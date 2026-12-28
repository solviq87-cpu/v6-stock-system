#!/bin/bash
# Run in a source checkout under V6_BO, including docs from the same base.
set -eu
unshare -rn bash -ec 'ip link set lo up; node --test --test-reporter=tap --test-concurrency=2 tests/stock-measurements.test.js tests/close-stock-context.test.js tests/kline-history-pagination.test.js tests/tianshu-ui-integration.test.js tests/phoenix-tianshu-{closeout,e1,e2,layout-dedup}.test.mjs tests/fayo-market-evidence.test.js'
