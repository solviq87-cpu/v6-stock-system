#!/bin/bash
set -e -o pipefail
umask 077
export PATH=/workspace/tools22/node_modules/node-linux-x64/bin:$PATH
d="$(cd "$(dirname "$0")" && pwd)"
case "$1" in *[!a-z0-9-]*|'') exit 66;; esac
mkdir -p "$d/$1"/{home,temp,out}
cd /workspace/project/V6_BO
if test -f "$d/$1.js";then cp "$d/$1.js" "$d/$1/market.js";else cp public/nova/market.js "$d/$1/market.js";fi
env -i PATH="$PATH" NODE_PATH="$NODE_PATH" HOME="$d/$1/home" TMPDIR="$d/$1/temp" V6_UI_QA_DIR="$d/$1/out" V6_UI_BROWSER=/usr/bin/chromium LANG=C.UTF-8 TZ=Asia/Shanghai unshare -rn bash -ec 'ip link set lo up;ip link add test0 type veth peer name test1;ip addr add 192.0.2.1/32 dev test0;ip link set test0 up;ip link set test1 up;test -z "$(ip route show default)";exec node "$1"' offline "$d/aggregate.cjs" >"$d/$1/review.log" 2>&1&&s=0||s=$?
echo "$s" > "$d/$1/exit"
tail -12 "$d/$1/review.log" | cut -c1-245
exit "$s"
