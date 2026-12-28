#!/usr/bin/env bash
set -euo pipefail
cd V6_BO
unshare -rn bash -ec 'ip link set lo up;exec node --test --test-concurrency=2 --test-reporter=tap tests/fayo-studio-port-isolation.test.js tests/stage4-paper-account-http.test.js tests/v6-studio-fixture-version.test.js tests/studio-fixture-utf8.test.js tests/owner-only-access-http.test.js tests/windows-owner-recovery.test.js'
