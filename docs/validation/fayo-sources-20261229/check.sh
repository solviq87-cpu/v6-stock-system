#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../../../V6_BO"
node --test --test-concurrency=1 tests/{free-feed-sample.test.mjs,replay-focus-speed.test.js,completed-minute-view.test.js,shortline-quote-fallback.test.js,fayo-minute-period-integrity.test.js,fayo-d-minute-cache-evidence.test.js,shortline-minute-archive.test.js,sw-cache-version.test.js,fast-stock-moves.test.js} test/{stock-chart-periods,stock-close-binding}.test.mjs
python -B tests/futu-minute-read.py
node scripts/sw-cache-version.js --check
node scripts/check-speed-archive.cjs | cmp - ../docs/validation/fayo-sources-20261229/archived-speed.json
