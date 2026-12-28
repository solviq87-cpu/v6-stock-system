#!/usr/bin/env bash
# Run this from anywhere. Only the selected commit's tracked program files and
# public fixtures enter the ephemeral copy. No working-tree or operator data.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
repo=${FAYO_REPO:-/workspace/project}
mode=${2:-all}
variant=${3:-committed}
[[ ${1:-} =~ ^[a-fA-F0-9]{7,40}$ ]] || { echo 'Usage: bash recheck.sh SHA [roll|freeze|auto|late|held|all] [committed|release]' >&2; exit 2; }
[[ $mode =~ ^(roll|freeze|auto|late|held|all)$ && $variant =~ ^(committed|release)$ ]] || exit 2
sha=$(git -C "$repo" rev-parse --verify "$1^{commit}")
work=$(mktemp -d "$(cd "$here/../.."&&pwd)/.r.XXXXXXXX")
trap 'python3 -c "import shutil, sys; shutil.rmtree(sys.argv[1])" "$work"' EXIT
mkdir -p "$work"/{src,tmp,home,run}
mapfile -t top < <(git -C "$repo" ls-tree --name-only "$sha":V6_BO |grep -E '\.js$'|sed 's,^,V6_BO/,')
git -C "$repo" archive "$sha" "${top[@]}" \
 V6_BO/{src,scripts,strategies,public,package.json,package-lock.json,tests/helpers/v6-studio-fixture.js,tests/phoenix-focus-dashboard.test.js} \
 V6_BO/config/{close-membership-receipts,data-source-catalog,data-source-registry-2026,six-photo-sources,research-calendar-2026,public-model-comparison-20261114,deep-research-tasks,intelligence-center,open-model-library-20261114}.json \
 V6_BO/config/push-rules/{mandatory.v1,conditional-prohibited.v1,workflow-priority.v1}.json |tar -xf - -C "$work/src"
if [[ $variant == release ]];then
 (cd "$work/src"; GIT_CEILING_DIRECTORIES="$work" git apply "$here/../../release.patch")
fi
if [[ $mode == all ]];then cases=(roll freeze auto late held);else cases=("$mode");fi
status=0
for current in "${cases[@]}"; do
 env -i HOME="$work/home" TMPDIR="$work/tmp" XDG_RUNTIME_DIR="$work/run" \
 PATH=/workspace/tools22/node_modules/node-linux-x64/bin:/usr/bin:/bin LANG=C.UTF-8 \
 NODE_PATH=/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules \
 CANDIDATE_SHA="$sha" CHECK_VARIANT="$variant" \
 unshare -rn bash -ec 'ip link set lo up; cd "$2"; exec node "$1" "$2" "$3"' -- "$here/readback.cjs" "$work/src" "$current" ||
 { rc=$?; if ((rc>status));then status=$rc;fi; }
done
exit "$status"
