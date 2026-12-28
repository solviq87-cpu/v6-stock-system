#!/usr/bin/env bash
# Run only after applying all candidate patches in a detached worktree.
set -euo pipefail
cd "$(dirname "$0")/../.."
for patch in scripts/fayo-c/*/*.patch docs/validation/fayo-c/strategy/research36.patch; do
  git apply --reverse --check "$patch"
  sha256sum "$patch"
done
export TMPDIR="$(mktemp -d "$PWD/../.fayo-tmp-XXXXXXXX")"
trap 'rm -rf -- "$TMPDIR"' EXIT
node -v
git rev-parse HEAD
for file in $(git diff --name-only HEAD -- V6_BO/src) V6_BO/src/core/{research-commission-stress,wb122-receipt}.js; do
  node --check "$file"
  sha256sum "$file"
done
node --test --test-reporter=tap --test-concurrency=3 --test-timeout=300000 \
  scripts/fayo-c/{adaptive/timing.test,cost/dated.test,factors/ablation.test,factors/boundaries,limits/control,pairs/pairs.test,shadow/monitor.test,shadow/receipt.test}.cjs \
  V6_BO/tests/{adaptive-*,native-adaptive-*,fayo-a-index-forecast-evidence,fayo-a-adaptive-publication,research-stage2-adaptive-averages,intelligence-residual-interval,evolution-market-integration}.test.js \
  V6_BO/tests/{research36,research36-observation,research36-family-comparison,strategy-registry-coverage,dtl-strategy-history-boundaries,final-evaluation-80de-projections}.test.js \
  V6_BO/tests/{research-validation-suite,preopen-cost-stress,ledger-opening-limit-causality,position-ledger-backtest,dated-fees-common-risk,fayo-a-trading-fee-integrity,legacy-ledger-http}.test.js \
  V6_BO/tests/{complete-workbench-cost-stress*,wb129-learning-ledger,wb129-factor-learning-verification,wb129-research-evidence}.test.mjs \
  V6_BO/tests/{fayo-ledger-*,fayo-learning-approval-clock,fayo-competition-overlap,wb129-shadow-receipt-scope,fayo-wb129-label-clock,fayo-recheck-selection,fayo-study-window-inputs,shadow-rollback-executor,factor-shadow-evolution,dtl-original-data-kind-pairs,factor-learning-reliability,dtl-nextbatch3-consumers,fayo-a-factor-evidence-integrity,factor-redundancy,factor-purification-marginal-gate,research-stage4-statistical-boundaries,research-stage4-stats-f,dtl-nextbatch-consumers}.test.js
