#!/usr/bin/env bash
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd)
function quant_probe() { env -i PATH="$PATH" HOME="$HOME" LANG=C.UTF-8 PYTHONDONTWRITEBYTECODE=1 node "$D/scan.cjs" "$@"; }
quant_probe "$1" verified late-zero not-verified &
job=$!
quant_probe "$1" nonempty partial older
wait "$job"
if [[ "$1" == before ]]; then
  python3 "$D/verify.py" "$1" --baseline
else
  python3 "$D/verify.py" "$1"
fi
