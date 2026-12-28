#!/usr/bin/env bash
set -euo pipefail
umask 077
if [ "${1:-}" != "--offline" ]; then
  exec env -i PATH="$PATH" LANG=C.UTF-8 TZ=Asia/Shanghai unshare -Urn bash "$0" --offline "$@"
fi
shift
ip link set lo up
[ "$(ip -o link |wc -l)" -eq 1 ] && ! ip route |grep -q 'default' || exit 5
here=$(cd "$(dirname "$0")" && pwd)
out="$here/logs/$1"
mkdir -p "$out" "$here/tmp"
work=$(mktemp -d "$here/tmp/re-entry.XXXXXXX")
export HOME="$work/user" TMPDIR="$work"
mkdir -p "$HOME"
trap 'rm -rf "$work"' EXIT
unzip -q "$here/$1.zip" -d "$work"
cd "$work/tian-shu-windows-host"
sha256sum -c SHA256SUMS.txt --quiet
if [[ "$1" == "after" ]]; then expected=after;src=after; else expected=before;src=baseline; fi
grep -q "$(cat "$here/$src.txt")" manifest.json
(cd payload;sha256sum --quiet -c "$here/$expected.sha256")
sh init.sh --bundle "$PWD"
trap 'sh stop.sh; rm -rf "$work"' EXIT
sh start.sh
sh check.sh
python3 -u "$here/probe.py" "$out" "$1"
