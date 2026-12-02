#!/usr/bin/env bash
# Use a detached source tree. Requires GNU/Linux user and network namespaces, ip,
# node, Chromium and Playwright. No production configuration or network required.
set -euo pipefail
if [[ $# -ne 2 ]]; then
  echo 'Usage: bash api-reproduce.sh FIXED_SOURCE OUTPUT_DIR' >&2
  exit 2
fi
source_root=$(realpath "$1")
mkdir -p "$2"
output_root=$(realpath "$2")
runner_dir=$(cd "$(dirname "$0")" && pwd)
unshare -Urn -- bash -eu -o pipefail -c '
  ip link set dev lo up
  test "$(ip -o link show | wc -l)" -eq 1
  test -z "$(ip route show default)"
  source_root=$1; output_root=$2; runner_dir=$3
  cd "$source_root"
  {
    git rev-parse HEAD
    node --version
    ip -brief link
    ip route show table main
    date -u +%FT%TZ
  } > "$output_root/api-environment.txt"
  for run in behavior contracts actions; do
    node "$runner_dir/api-$run.cjs" "$source_root" > "$output_root/api-$run.json"
  done
  if [[ -f V6_BO/tests/fayo-market-digest.test.mjs ]]; then
    node "$runner_dir/api-digest-native.cjs" "$source_root" > "$output_root/api-digest-native.json"
    node --test --test-reporter=tap --test-concurrency=2 V6_BO/tests/fayo-market-digest.test.mjs \
      V6_BO/tests/fayo-ux-market-reading.test.mjs V6_BO/tests/fayo-home-selection.test.js \
      | gzip -n -c > "$output_root/api-digest-unit.tap.gz"
  fi
  node --test --test-reporter=tap --test-concurrency=2 \
    V6_BO/tests/fayo-home-selection.test.js V6_BO/tests/fayo-ux-market-reading.test.mjs \
    V6_BO/tests/fayo-third-batch-consumers.test.js V6_BO/tests/decision-evidence-integration.test.js \
    V6_BO/tests/decision-evidence-runtime.test.js V6_BO/tests/decision-evidence-server-contract.test.js \
    V6_BO/tests/user-access-settings-http.test.js V6_BO/tests/research-workspace-http.test.js \
    V6_BO/tests/research-route-authorization.test.js V6_BO/tests/otp-delivery-behavior.test.js \
    | gzip -n -c > "$output_root/api-business.tap.gz"
' bash "$source_root" "$output_root" "$runner_dir"
python3 "$runner_dir/api-inventory.py" "$source_root" "$output_root"
