set -eu
umask 077
script=$(cd "$(dirname "$0")" && pwd)
export TMPDIR=$(mktemp -d)
trap 'rm -rf -- "$TMPDIR"' EXIT
cd V6_BO
unshare -rn bash -ec 'ip link set lo up;node "$1/probe.cjs"' _ "$script"
