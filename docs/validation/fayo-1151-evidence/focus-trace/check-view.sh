#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
for w in 390 1440;do
 unshare -rn bash -ec 'ip link set lo up;exec node "$@"' -- "$here/view.cjs" "${1:-V6_BO}" "$w"
done
