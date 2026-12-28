#!/usr/bin/env bash
set -euo pipefail
cd V6_BO
unshare -rn bash -ec 'ip link set lo up;exec node --test --test-reporter=tap --test-concurrency=2 tests/owner-roster-search.test.js "$@"' -- "$@"
