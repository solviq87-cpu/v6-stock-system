set -eu
ip link set lo up
cd V6_BO
node --test --test-concurrency=2 tests/{fayo-listed-policy,quant-scan-coverage-http,fayo-auction-metadata,auction-tencent-fallback,auction-resonance-read-isolation,quant-same-day-confirmation,quant-settled-archive,owner-roster-search,market-verified-roster-fallback,candidate-scan-flight,candidate-scan-zero-evidence,candidate-fund-evidence,real-world-candidate-funnel,fayo-141-independent-consumer-boundaries,product-market-scope,selection-loop-audit-a,overnight-gap-risk-evaluation}.test.js tests/wb129-intraday-consumers.test.mjs
