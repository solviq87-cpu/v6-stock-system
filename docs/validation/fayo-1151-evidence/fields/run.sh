#!/bin/bash
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
export PYTHONDONTWRITEBYTECODE=1
unshare -rn bash -ec 'ip link set lo up; python3 -u "$@"' verify "$HERE/$1.py" "${@:2}"
