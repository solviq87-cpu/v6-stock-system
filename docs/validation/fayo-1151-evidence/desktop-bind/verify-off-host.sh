#!/usr/bin/env bash
set -euo pipefail
umask 077
if [ "${1:-}" != --offline ];then
 exec env -i PATH="$PATH" LANG=C.UTF-8 TZ=Asia/Shanghai TMPDIR="${TMPDIR:-/tmp}" unshare -Urn bash "$0" --offline
fi
ip link set lo up
[ "$(ip -o link |wc -l)" -eq 1 ] && ! ip route |grep -q 'default' || exit 5
export HOME="$(mktemp -d "$TMPDIR/other-entry.XXXXXXX")"
trap 'rm -rf "$HOME"' EXIT
node "$(dirname "$0")"/off-host.cjs
