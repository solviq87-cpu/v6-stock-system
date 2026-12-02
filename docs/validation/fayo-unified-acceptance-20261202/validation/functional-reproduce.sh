#!/usr/bin/env bash
# Runs only selected original tests and disposable HTTP actions. No public egress.
set -euo pipefail
root=$(realpath "${1:?pass worktree}")
out=$(realpath -m "${2:?pass output directory}")
runner=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
unshare -Urn -- env -i PATH="$PATH" LANG=C.UTF-8 TZ=UTC bash -eu -o pipefail -c '
 ip link set dev lo up
 test "$(ip -o link show | wc -l)" -eq 1
 test -z "$(ip route show default)"
 tmp_state=$(mktemp -d)
 trap "rm -rf -- \"$tmp_state\"" EXIT
 export V6_MARKET_REQUEST_STATE_DIR="$tmp_state/market-governor"
 mkdir -m 700 "$V6_MARKET_REQUEST_STATE_DIR"
 cd "$1"
 case "${4:-all}" in
 all|original)
   names=(
     research-live-http-isolated factor-agent-http learning-status-http learning-runtime-http
     auth-code-http-boundary research-risk-center-http news-evidence-http manual-note-http
     assistant-principal-http feishu-self-test-history server-index-request-budget
     v6-studio-new-ui close-freeze-http auction-resonance-read-isolation
     intraday-strong-funds-integrity research36-http
     live-market-research eastmoney-market-snapshot decision-research-pipeline
     public-sector-research public-market-context historical-refresh
     sector-relations-capture-bridge research36-observation
   )
   inputs=()
   for n in "${names[@]}"; do inputs+=("V6_BO/tests/$n.test.js"); done
   node --test --test-concurrency=2 --test-reporter=tap "${inputs[@]}" | gzip -n > "$2/functional-original.tap.gz"
   ;;
 esac
 case "${4:-all}" in
 all|actions)
   node "$3/functional-actions.cjs" "$1" > "$2/functional-actions.json"
   ;;
 esac
' bash "$root" "$out" "$runner" "${3:-all}"
