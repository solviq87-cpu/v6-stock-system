#!/bin/bash
# Linux private loopback. No production configuration, no outbound access.
set -eu
src=$(realpath "$1");out=$(realpath -m "$2")
test ! -e "$out";mkdir -p "$out"/{tmp,home,evidence}
cd "$src/V6_BO"
exec env -i NODE_PATH="${NODE_PATH:?}" PATH="$PATH" LANG=C.UTF-8 HOME="$out/home" TMPDIR="$out/tmp" FAYO_RADAR_QA_DIR="$out/evidence" unshare -Urn bash -sec '
ip link set lo up
python3 -c "import socket;assert socket.if_nameindex()==[(1,\"lo\")]"
date -u +%FT%TZ
node -p "process.version + \" \"+require(\"playwright/package.json\").version"
node scripts/fayo-opportunity-radar-browser-check.js
date -u +%FT%TZ' >"$out/result.log" 2>&1
