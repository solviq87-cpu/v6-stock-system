set -eu
umask 077
here=$(cd "$(dirname "$0")" && pwd)
export TMPDIR=$(mktemp -d)
trap 'rm -rf "$TMPDIR"' EXIT
unshare -rn bash -ec 'ip link set lo up;export INDEX=yes;node "$1/width-check.cjs" "$2/V6_BO" 1440;export INDEX=no;node "$1/width-check.cjs" "$2/V6_BO" 390' _ "$here" "$PWD"
