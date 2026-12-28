#!/bin/bash
set -euo pipefail
export PATH=/workspace/tools22/node_modules/node-linux-x64/bin:$PATH
mkdir -p tmp/home
env -i PATH="$PATH" REVIEW_ROOT="${REVIEW_ROOT:-$PWD/base/V6_BO}" LANG=C.UTF-8 TZ=Asia/Shanghai HOME="$PWD/tmp/home" TMPDIR="$PWD/tmp" unshare -Urn node "$@"
