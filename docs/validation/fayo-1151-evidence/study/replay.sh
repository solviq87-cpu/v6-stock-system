set -eu
where=$(cd "$(dirname "$0")" && pwd)
out=$(realpath "$1")
cd V6_BO
export AUDIT_SHA=$(git rev-parse HEAD)
node "$where/study.cjs" >"$out/study-local.json"
node "$where/projection.cjs" .. >"$out/projection-local.json"
