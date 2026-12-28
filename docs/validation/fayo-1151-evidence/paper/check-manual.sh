#!/usr/bin/env bash
set -euo pipefail
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-reporter=tap --test-concurrency=2 tests/paper-order-quote-conflicts.test.js tests/fayo-paper-fill-boundaries.test.js tests/paper-fill-evidence.test.js tests/automatic-paper-commit-quote-time.test.js tests/c06-paper-rule-boundary.test.js tests/paper-application-service.test.js tests/phase4-ledger-original-contract.test.js tests/paper-execution-reports.test.js tests/fayo-d-restored-final-boundaries.test.js tests/phase4-paper-feedback-causality.test.js tests/paper-conditional-orders.test.js'
