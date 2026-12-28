#!/usr/bin/env bash
set -eu
cd V6_BO
unshare -rn bash -ec 'ip link set lo up;exec node --test --test-reporter=tap --test-concurrency=3 tests/phoenix-focus-consumers.test.js "$@"' -- "$@"
