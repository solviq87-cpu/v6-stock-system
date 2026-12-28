#!/usr/bin/env bash
# Offline only. Use a private Linux checkout + Node 22 and a network namespace.
# bash run.sh /path/to/V6_BO /path/to/empty-log-directory
set -euo pipefail
umask 077
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "${1:?V6_BO path}" && pwd)"
mkdir -p "${2:?log directory}"
out="$(cd "$2" && pwd)"
cd "$root"
node --version > "$out/version.log"
for unit in tier ui; do
 unshare -Urn node "$here/$unit-check.cjs" "$root" > "$out/$unit.log" 2>&1
done
unshare -Urn node --test tests/auction-resonance-read-isolation.test.js tests/auction-resonance-basis.test.js tests/fayo-simple-picks.test.js tests/pool-expiry.test.mjs > "$out/regression.tap" 2>&1
tail -n 9 "$out/regression.tap"
