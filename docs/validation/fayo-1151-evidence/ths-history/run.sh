#!/bin/bash
set -euo pipefail
base=$(mktemp -d)
trap 'rm -rf "$base"' EXIT
cd V6_BO
env -i PATH="$PATH" LANG=C.UTF-8 HOME="$base" TMPDIR="$base" TZ=Asia/Shanghai unshare -Urn bash -ec 'ip link set lo up; exec node --test --test-concurrency=2 "$@"' local "$@"
