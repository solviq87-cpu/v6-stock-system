#!/usr/bin/env bash
set -eu
here=$(cd "$(dirname "$0")" && pwd)
cd V6_BO
export TMPDIR=$(mktemp -d)
trap 'rm -rf -- "$TMPDIR"' EXIT
unshare -rn bash -ec 'ip link set lo up;exec node "$1"' -- "$here/surface.cjs"
