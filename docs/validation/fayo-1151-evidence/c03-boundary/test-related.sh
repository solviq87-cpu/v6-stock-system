#!/bin/bash
set -euo pipefail
d="$(realpath "$(dirname "$0")")"
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-concurrency=2 tests/{dashboard-view,market-display-snapshot,candidate-scan-zero-evidence,phoenix-focus-dashboard,phoenix-focus-consumers,sw-cache-version,fayo-focus-quote-confirmation,fayo-client}.test.js tests/{phoenix-focus-clock,fayo-pulse-clocks}.test.mjs' >"$d/$1.tap" 2>&1 || { grep -E "(not ok|error:)" "$d/$1.tap"|head -12;exit 1; }
tail -9 "$d/$1.tap"
