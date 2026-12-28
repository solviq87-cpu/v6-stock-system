#!/usr/bin/env bash
set -euo pipefail
P=$(cd "$(dirname "$0")" && pwd)
cd V6_BO
for i in timeout-http browser-home browser-late;do
 unshare -rn bash -ec 'ip link set lo up;exec python3 -B "$1"' -- "$P/$i.py" >"$P/$i.json" 2>"$P/$i.log"
done
