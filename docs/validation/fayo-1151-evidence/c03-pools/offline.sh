#!/bin/bash
set -eu
umask 077
export P="$(cd "$(dirname "$0")" && pwd)"
cd "$P/tree/V6_BO"
exec env -i P="$P" HOME="$P"/home TMPDIR="$P"/tmp LANG=C.UTF-8 TZ=Asia/Shanghai PATH="/workspace/tools22/node_modules/node-linux-x64/bin:$PATH" unshare -Urn bash -euc 'ip link set lo up; exec "$@"' offline "$@"
