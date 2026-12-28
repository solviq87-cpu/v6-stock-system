#!/usr/bin/env bash
set -euo pipefail
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-reporter=tap --test-concurrency=1 tests/market-verified-roster-fallback.test.js "$@"' bash "$@"
