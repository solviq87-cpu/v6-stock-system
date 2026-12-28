#!/bin/bash
set -eu
umask 077
export P="$(cd "$(dirname "$0")" && pwd)"
cd "${1:-$P/tree/V6_BO}"
exec env -i HOME="$P/home" TMPDIR="$P/tmp" LANG=C.UTF-8 TZ=Asia/Shanghai PATH="$PATH" unshare -Urn node "$P/check.cjs"
