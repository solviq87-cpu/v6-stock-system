set -eu
base=$(cd "$(dirname "$0")" && pwd)
out=$(realpath -m "$1")
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node "$1" "$2"' sh "$base/browser.cjs" "$out"
