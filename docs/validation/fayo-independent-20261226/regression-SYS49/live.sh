#!/bin/bash
set -euo pipefail
umask 077
D="$PWD/out/conditions/timeout"
export PATH="$PWD/ql/runtime/node_modules/node-linux-x64/bin:$PATH" TMPDIR="$PWD/ui/tmp"
home=$(mktemp -d "$TMPDIR/fixture-pause.XXXXXXXX")
trap 'rm -rf -- "$home"' EXIT
for old in "$@"; do
 h=$(git -C repo rev-parse "$old^{commit}")
 out="$D/handler-${h:0:8}.json";dir="$home/$old"
 mkdir -p "$dir"/{home/tmp,src}
 git -C repo archive "$h" V6_BO | tar -xf - -C "$dir/src"
 (
 cd "$dir/src/V6_BO"
 env -i PATH="$PATH" TMPDIR="$dir/home/tmp" HOME="$dir/home" V6_MARKET_REQUEST_STATE_DIR="$dir/home/market" TZ=Asia/Shanghai LC_ALL=C.UTF-8 AUDIT_SHA="$h" unshare -Urn bash -ec 'ip link set lo up; exec node "$1"' bash "$D/live.cjs" > "$out"
 )
 python -c 'import json,sys;d=json.load(open(sys.argv[1]));print(d["sha"],[(x["ms"],x.get("response"),x.get("roe"),x.get("reused"),x.get("priorKeepAlive"),x.get("trigger"))for x in d["series"]])' "$out"
done
