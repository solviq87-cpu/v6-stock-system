#!/usr/bin/env bash
set -euo pipefail
cd V6_BO
unshare -rn bash -ec 'ip link set lo up
node --test --test-concurrency=2 tests/{fayo-holding-focus-cache,phase4-holdings-add-risk,holdings-push-state-durability,holdings-push-state-startup,holdings-save-durability,holdings-browser-observation,holdings-display-read,fayo-r-holding-news-relevance,fayo-r-holdings-native-revoke-http,manual-holding-risk-watch,manual-holding-cross-source,overnight-gap-holdings,monitor-capacity,refresh-cadence-ssot,quote-observation-view}.test.js tests/{fayo-declared-risk-clocks,phoenix-holdings-review-settings,fayo-risk-position-evidence,holding-check-readout,holding-mute-readback}.test.mjs
node --test --test-concurrency=1 tests/{stock-measurements,stock-risk-missing-neutral,c-stock-risk-five-boundaries,c-stock-risk-precise-observation,c-stock-risk-source-integrity,market-snapshot-quote-time,fayo-focus-quote-confirmation,muse-focus-receipt}.test.js tests/{phoenix-stock-identity,phoenix-focus-clock}.test.mjs
'
