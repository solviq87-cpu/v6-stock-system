#!/bin/bash
# Isolated virtual Ethernet pair. Both ends are inside one child namespace.
# Chromium refuses to refresh with loopback alone. No host interface, DNS or default gateway.
set -euo pipefail
umask 077
src=$(realpath "$1");out=$(realpath -m "$2")
test ! -e "$out";mkdir -p "$out"/{tmp,home,evidence}
cd "$src/V6_BO"
exec env -i NODE_PATH="${NODE_PATH:?}" PATH="$PATH" LANG=C.UTF-8 HOME="$out/home" TMPDIR="$out/tmp" FAYO_RADAR_QA_DIR="$out/evidence" unshare -Urn bash -se >"$out/result.log" 2>&1 <<'INNER'
set -euo pipefail
ip link set lo up
ip link add name qa0 type veth peer name qa1
ip addr add 192.0.2.9/32 dev qa0
ip link set qa1 up
ip link set qa0 up
python3 - <<'PY'
import socket,subprocess
assert sorted(n for _,n in socket.if_nameindex())==['lo','qa0','qa1']
for flag,dest in [('-4','203.0.113.1'),('-6','2001:db8::1')]:
 assert not subprocess.check_output(['ip',flag,'route','show','default'])
 p=subprocess.run(['ip',flag,'route','get',dest],capture_output=True)
 assert p.returncode!=0
print('link only, no external route')
PY
date -u +%FT%TZ
node -p "process.version + ' '+require('playwright/package.json').version"
node scripts/fayo-opportunity-radar-browser-check.js
date -u +%FT%TZ
INNER
