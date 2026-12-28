#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
node --test --test-reporter=tap --test-concurrency=2 --test-timeout=180000 \
 V6_BO/tests/{a-share-patterns,dtl-original-pattern-eligibility-rerun,factor-candidate-prereg,factor-daily-research-cycle,factor-evidence-capture,factor-prereg-window-integrity,factor-seed-prereg,fayo-a-model-prereg-binding,fayo-a-prereg-integrity,fayo-capture-provenance,fayo-d-capture-window-integrity,fayo-forward-*,forward-daily-integration,forward-horizon-sample-audit,forward-signal-observer,forward-tracking-store,model-forward-evaluation}.test.js
