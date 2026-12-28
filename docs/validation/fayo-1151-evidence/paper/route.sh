#!/usr/bin/env bash
set -eu
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-reporter=tap --test-concurrency=2 tests/paper-order-quote-conflicts.test.js'
