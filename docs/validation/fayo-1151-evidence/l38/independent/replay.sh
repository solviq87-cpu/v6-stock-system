#!/usr/bin/env bash
# Pass the V6_BO root on the tested revision. --prepare checks only isolated reconstruction.
set -euo pipefail
umask 077
test -n "${1:-}" || { echo 'usage: replay.sh /path/to/V6_BO [--prepare]' >&2;exit 64; }
project="$(cd "$1" && pwd)"
d="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d "${TMPDIR:-/tmp}/fayo-l38-independent-XXXXXXXX")"
echo "Artifacts in $work"
cd "$work"
cp "$project/public/nova/market.js" aggfinal.js
echo '4147c30e0da7b563c84099bf081533dd3a4cd09c09a50de3f653ae81b62cdbe9  aggfinal.js' |sha256sum -c -
# The two intermediate versions were not released. Recreate them only inside this temporary folder.
patch -s --fuzz=0 -o active.js aggfinal.js < "$d/final-to-drawer.patch"
patch -s --fuzz=0 -o redall.js active.js < "$d/drawer-to-before.patch"
echo 'a7b5f6aea719239c8fe91993a8bc0d928bf1bdbcdd5545ae9a49affd9688ed4c  active.js' |sha256sum -c -
echo '411e6c45d5240030a776499a7dee27da4b399890ee2fdbebbcac694b7e7fd88e  redall.js' |sha256sum -c -
if test "${2:-}" = --prepare;then exit 0;fi
cp active.js phone.js
cp redall.js aggpre.js
export NODE_PATH="${NODE_PATH:-$project/node_modules}"
for phase in redall aggpre active phone aggfinal;do
 case "$phase" in redall) script=redall;; agg*) script=aggregate;; *) script=review;;esac
 mkdir -p "$work/$phase"/{temp,home,out}
 cp "$phase.js" "$work/$phase/market.js"
 (cd "$project";env -i PATH="$PATH" NODE_PATH="$NODE_PATH" HOME="$work/$phase/home" TMPDIR="$work/$phase/temp" V6_UI_QA_DIR="$work/$phase/out" V6_UI_BROWSER=/usr/bin/chromium LANG=C.UTF-8 TZ=Asia/Shanghai unshare -rn bash -ec 'ip link set lo up;ip link add test0 type veth peer name test1;ip addr add 192.0.2.1/32 dev test0;ip link set test0 up;ip link set test1 up;test -z "$(ip route show default)";exec node "$1"' offline "$d/$script.cjs") >"$phase/review.log" 2>&1
done
node "$d/verify.cjs" "$project/public/nova/market.js" |tee result.json
