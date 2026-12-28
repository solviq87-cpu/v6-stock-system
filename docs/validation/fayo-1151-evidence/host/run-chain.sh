set -eu
umask 077
here=$(cd "$(dirname "$0")" && pwd)
export HOME=$(mktemp -d "$TMPDIR/probe.XXXXXXXX")
trap 'rm -rf "$HOME"' EXIT
unshare --user --map-root-user --net bash -ec '
 ip link set lo up
 test -z "$(ip route show default)"
 node "$1" "$2" "$3" "$4"
' sh "$here/chain.cjs" "$1" "$2" "$3"
