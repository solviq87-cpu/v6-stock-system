#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d "${TMPDIR:-$HOME}/fayo-quote.XXXXXXXX")
trap 'rmdir "$work"' EXIT
export TMPDIR="$work"
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-reporter=tap --test-concurrency=2 tests/*hithink*.test.js tests/{market-source-cadence,quote-observation-view,market-batch-evidence,refresh-cadence-ssot,fayo-feed-revocation,market-consumer-contract,batch-quote-publication,cloud-quote-consumption-integrity,cloud-market-publication,cloud-market-consumer-integration,market-evidence-enforcement,quote-anomaly-intake,quote-ssot-audit,quote-ssot-basis-clock,quote-ssot-diagnostic}.test.js tests/market-layer-isolation.test.mjs'
