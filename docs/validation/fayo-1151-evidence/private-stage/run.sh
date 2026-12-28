#!/usr/bin/env bash
set -euo pipefail
d=$(cd "$(dirname "$0")" && pwd)
out=$(realpath -m "$1");mkdir -p "$out";umask 077
export PYTHONDONTWRITEBYTECODE=1
node "$d/observe.cjs" >"$out/staged.json"
cp "$d/check.py" "$out/check.py"
r=0
python3 -B "$out/check.py" >"$out/controls.json" 2>"$out/controls.log" || r=1
unshare -rn bash -ec 'ip link set lo up;python3 -B -m unittest -v tests/test_windows_host_bundle.py V6_BO/tests/test_complete_engineering_bundle.py' >"$out/tests.log" 2>&1 || r=1
tail -5 "$out/tests.log"
exit "$r"
