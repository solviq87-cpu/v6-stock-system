#!/usr/bin/env bash
# Isolated regression of existing forward, sampling and learning contracts.
set -euo pipefail
cd "$(dirname "$0")/../.."
export TMPDIR="$(mktemp -d "$PWD/../.c-observation-XXXXXXXX")"
trap 'rm -rf -- "$TMPDIR"' EXIT
node --test --test-reporter=tap --test-concurrency=2 --test-timeout=180000 \
 V6_BO/tests/{factor-shadow-archive-audit,factor-shadow-candidate-bounds,factor-shadow-candidate-proposer,factor-shadow-cli-canonical,factor-shadow-runtime-health,shadow-archive-identity,phase4-shadow-audit-chain-integrity}.test.js \
 V6_BO/tests/{fayo-a-factor-learning-evidence,fayo-a-forecast-learning-feedback,fayo-a-learning-registry-history,fayo-a-learning-registry-publication,fayo-a-market-learning-gate,fayo-a-prior-learning-evidence,fayo-learning-governance-review}.test.js \
 V6_BO/tests/{learning-contract-boundaries,learning-outcome-integrity,learning-runtime-http,learning-runtime-preflight,learning-sample-audit,learning-status-http,learning-workbench,research-stage4-learning-time-review}.test.js \
 V6_BO/tests/{fayo-c23-learning-clock,learning49-readout}.test.mjs
