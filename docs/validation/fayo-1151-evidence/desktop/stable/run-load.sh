#!/usr/bin/env bash
# Node 22 on PATH, Chromium, Python 3 with psutil and Playwright. Supply the
# unmodified Git Windows-host zip and a NEW result directory. No external route.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
bundle=$(realpath "${1:?Git host zip}")
output=$(realpath -m "${2:?fresh output dir}")
test ! -e "$output"
unshare -rn bash -ec '
  ip link set lo up
  ip link add test0 type veth peer name test1
  ip addr add 192.0.2.1/32 dev test0
  ip link set test0 up
  ip link set test1 up
  test -z "$(ip route show default)"
  exec python3 -B -u "$1/load.py" "$2" "$3" --cycles 390 --interval 30 --freq 11 --drop 31 --close-at 120 --reopen-at 250
' _ "$here" "$bundle" "$output"
python3 -B "$here/verify-load.py" "$output"
