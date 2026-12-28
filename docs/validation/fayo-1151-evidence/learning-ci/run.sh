set -eu
d=$(cd "$(dirname "$0")" && pwd)
out=${V6_OBSERVATION_DIR:-"$d"}/$1;shift
mkdir -p "$out"
export V6_UI_QA_DIR=$out V6_UI_BROWSER=${V6_UI_BROWSER:-/usr/bin/chromium}
if test -f "$d/browser-driver/node_modules/playwright/package.json";then export NODE_PATH="$d/browser-driver/node_modules:${NODE_PATH:-}";fi
cd V6_BO
unshare -rn bash -ec '
ip link set lo up
ip link add test0 type veth peer name test1
ip addr add 192.0.2.1/32 dev test0
ip link set test0 up
ip link set test1 up
test -z "$(ip route show default)"
node -p "process.version+\" playwright \"+require(\"playwright/package.json\").version"
"$V6_UI_BROWSER" --version
node --test --test-concurrency=1 "$@"
' _ "$@"
