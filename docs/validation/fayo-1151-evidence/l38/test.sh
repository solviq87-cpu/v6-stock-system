#!/bin/bash
set -e -o pipefail
umask 077
export PATH=/workspace/tools22/node_modules/node-linux-x64/bin:$PATH
d=/workspace/accept28/l38
mkdir -p "$d/$1"/{out,temp,home}
cd /workspace/project/V6_BO
env -i PATH="$PATH" NODE_PATH="$NODE_PATH" HOME="$d/$1/home" TMPDIR="$d/$1/temp" V6_UI_QA_DIR="$d/$1/out" V6_UI_BROWSER=/usr/bin/chromium LANG=C.UTF-8 TZ=Asia/Shanghai unshare -rn bash -ec 'ip link set lo up;ip link add test0 type veth peer name test1; ip addr add 192.0.2.1/32 dev test0; ip link set test0 up; ip link set test1 up;test -z "$(ip route show default)";exec node scripts/fayo-authority-linkage-browser-check.js' >"$d/$1/browser.log" 2>&1 && s=0 || s=$?
echo "$s" > "$d/$1/exit";tail -9 "$d/$1/browser.log"|cut -c1-149;exit "$s"
