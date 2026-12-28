#!/usr/bin/env bash
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
export TMPDIR=$(mktemp -d)
trap 'rm -rf -- "$TMPDIR"' EXIT
cd V6_BO
unshare -rn bash -ec 'ip link set lo up;exec node "$@"' -- "$here/check.cjs" "$@"
