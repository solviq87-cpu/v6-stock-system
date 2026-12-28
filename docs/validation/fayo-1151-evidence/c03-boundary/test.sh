#!/bin/bash
set -euo pipefail
root=$(realpath V6_BO)
cd "$(dirname "$0")"
umask 077
mkdir -p tmp/home tmp/runtime
export TMPDIR=$PWD/tmp HOME=$PWD/tmp/home XDG_RUNTIME_DIR=$PWD/tmp/runtime
export FAYO_ROOT=$root
exec unshare -rn bash -ec 'ip link set lo up; exec node "$1.cjs"' -- "$1"
