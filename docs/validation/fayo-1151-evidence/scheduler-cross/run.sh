#!/usr/bin/env bash
# Private offline validation. Use only a checkout of V6_BO. No network.
set -euo pipefail
umask 077
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "${1:?V6_BO path}" && pwd)"
mkdir -p "${2:?Output log directory}"
out="$(cd "$2" && pwd)"
cd "$root"
node --version > "$out/node.log"
node --check server.js
unshare -Urn node "$here/count.cjs" "$root" > "$out/count.log" 2>&1
unshare -Urn node --test tests/{recommendation-purpose-producers,signal-condition-producers,funds-linkage-integrity,monitor-capacity,refresh-cadence-ssot,assistant-sector-producer}.test.js > "$out/regression.tap" 2>&1
unshare -Urn node _test_sector_strength.js > "$out/strength.log" 2>&1
tail -n1 "$out/count.log"
tail -n9 "$out/regression.tap"
tail -n1 "$out/strength.log"
