#!/bin/bash
# Four local, source-anchored replays. No network or supplier data output.
set -euo pipefail
umask 077
src=$(realpath "$1");d=$(realpath "$2");z=$(realpath -m "$3")
test "$(node -v)" = v22.23.4
test "$(git -C "$src" rev-parse HEAD)" = aa526144453b477752f72deb06c00f3418e3e3d7
test ! -e "$z" && mkdir -p "$z"/{home,tmp}
test -z "$(git -C "$src" status --porcelain)"
w=$(dirname "$(realpath "$0")")
export HOME="$z/home" TMPDIR="$z/tmp"
unshare -Urn bash -c 'ip link set lo up && node "$1/membership.cjs" "$2"' -- "$w" "$src" >"$z/roster.json"
cmp "$z/roster.json" "$w/roster.json"
unshare -Urn bash -c 'ip link set lo up && python3 -B "$1/increment/replay.py" "$2" "$3"' -- "$d" "$src" "$z/boards"
for n in boards-{before,clock,both} replay; do cmp "$d/increment/$n.json" "$z/boards/$n.json";done
python3 -B "$d/business/head-aa52/check.py" "$src"
if [[ -n "${4:-}" ]]; then
 unshare -Urn python3 -B "$d/increment/observation.py" "$src" "$d/market" "$4" "$5" "$z/observations"
 for n in 302132-observation.{diff,json}; do cmp "$d/increment/$n" "$z/observations/$n";done
fi
