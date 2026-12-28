#!/bin/bash
# Execute from the patched V6_BO directory, or pass its path as the first argument.
# Node 22 and Linux user/network namespaces are required. No external interface is enabled.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
cd "${1:-.}"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
export TMPDIR="$scratch"
unshare -Urn bash -c 'ip link set lo up && exec node "$1" "$2"' -- "$here/http-check.cjs" "$PWD"
unshare -Urn bash -c 'ip link set lo up && exec node --test --test-concurrency=3 "$@"' -- tests/{paper-coherent-row,paper-original-quote-time,paper-field-provenance,quote-observation-view,stock-measurements,research-card-current-quotes,fayo-focus-quote-confirmation,refresh-cadence-ssot,monitor-capacity,muse-focus-receipt}.test.js tests/{phoenix-focus-clock,fayo-pulse-clocks,phoenix-stock-identity,phoenix-empty-market-identity,phoenix-home-stock-fields,phoenix-tianshu-e1,phoenix-tianshu-e2}.test.mjs tests/{closing-card-snapshot,tianshu-ui-integration,phoenix-focus-dashboard}.test.js
