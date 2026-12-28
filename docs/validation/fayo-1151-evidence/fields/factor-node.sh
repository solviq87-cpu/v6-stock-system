#!/bin/bash
set -eu
unshare -rn bash -ec 'ip link set lo up; node --test --test-reporter=tap --test-concurrency=2 tests/{public-factor-features,quant-public-factor-evidence,model-public-features,research-explanation-projection,research-explanation-ui,runtime-trace-worker,worker-budget-jobs,factor-agent-http}.test.js'
