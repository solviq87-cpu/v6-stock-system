#!/bin/bash
# Run at the candidate root. No external connections. Loopback only for native HTTP fixtures.
set -eu
cd V6_BO
unshare -Urn bash -c 'ip link set lo up && exec node "$@"' -- --test --test-concurrency=2 test/{muse-12-closure116,muse-12-public-supply103,muse-batch77-offline-groups,muse-batch82-core-chain,muse-batch86-offline-defects,muse-core-chain,muse-source-mainflow,muse-source-sina-extra,muse-storage-history-wiring,muse-source-supply,muse-source-core-bridge,muse-source-field-router,muse-pipeline}.test.mjs tests/{automatic-research-and-close,fayo-flow-wire-identity,fayo-history-fallback-identity}.test.js tests/market-recovery-detail-commit.test.js tests/{fayo-sina-ratio-revision,fayo-r-recovery-arbitration}.test.js test/{fayo-sina-flow-identity,fayo-sina-flow-delivery}.test.mjs
