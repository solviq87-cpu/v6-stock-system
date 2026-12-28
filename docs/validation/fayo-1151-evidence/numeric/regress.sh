#!/bin/bash
set -eu
cd V6_BO
unshare -Urn bash -c 'ip link set lo up && exec node "$@"' -- --test --test-concurrency=2 tests/{research-problem-signal-projection,review-case-contract,review-window-identity,dtl-nextbatch3-consumers,dtl-nextbatch4-consumers,dtl-review-caller-contracts,dtl-sprintb-case-feature-exclusion,daily-pick-review,daily-pick-review-defect-batch-a,dtl-producer-exclusion-wiring,dtl-research-loop-f2}.test.js
