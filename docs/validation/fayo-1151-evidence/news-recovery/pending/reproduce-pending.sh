#!/usr/bin/env bash
# Reconstruct the focused comparison in a new, caller-selected private directory.
set -euo pipefail
umask 077
repo=${1:?pass the local repository}
root=${2:?pass an existing private workspace parent}
base=ffbad92b27a5966a3fc5f8e590d0514782fcb421
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 22 ]]
source_dir=$(cd -- "$(dirname -- "$0")" && pwd)
work=$(mktemp -d "$root/news-pending-XXXXXX")
work=$(cd "$work" && pwd)
git -C "$repo" diff --binary f97170019d9c9178d7dbf1252d2c7f449979199c^ f97170019d9c9178d7dbf1252d2c7f449979199c -- V6_BO/server.js V6_BO/_fetch_online_data.py V6_BO/_sync_local_after_publish.py > "$work/pending-local-journal.patch"
echo "Isolated output $work/evidence"
mkdir "$work/scratch" "$work/evidence" "$work/home"
export TMPDIR="$work/scratch" HOME="$work/home" PYTHONDONTWRITEBYTECODE=1
mapfile -t entries < <(git -C "$repo" ls-tree --name-only "$base:V6_BO"|grep -E '\.js$'|sed 's|^|V6_BO/|')
git -C "$repo" archive "$base" "${entries[@]}" V6_BO/{src,strategies,config,public,tests/helpers,package.json,package-lock.json,_fetch_online_data.py,_sync_local_after_publish.py} V6_BO/tests/{maintenance-owner-scope,owner-only-access-http,user-config-http,stage4-news-coverage-http}.test.js |tar -xf - -C "$work/scratch"
cp "$source_dir"/*.cjs "$source_dir"/*.py "$work/evidence/"
cd "$work/scratch/V6_BO"
function run_isolated(){
  unshare --user --map-root-user --net bash -ec 'ip link set lo up
    exec "$@"' probe "$@"
}
for side in red green; do
  if [[ $side == green ]]; then
    git -C .. apply --whitespace=error-all "$work/pending-local-journal.patch"
    node --check server.js
  fi
  for script in pending pending-sync pending-revision pending-conflict; do
    run_isolated timeout 45s node "../../evidence/$script.cjs" > "../../evidence/$script-$side.jsonl"
  done
done
run_isolated python3 -B ../../evidence/import-check.py > ../../evidence/import-check.jsonl
run_isolated node --test --test-concurrency=1 --test-name-pattern="restore and post-publish|reserved synchronization devices|two authenticated clients share persisted|all former viewer permissions|H07 original snapshot restore" tests/{maintenance-owner-scope,owner-only-access-http,user-config-http,stage4-news-coverage-http}.test.js > ../../evidence/permissions.tap
run_isolated node --test --test-name-pattern="restore and post-publish" tests/maintenance-owner-scope.test.js > ../../evidence/permission-import-retained.tap
python3 ../../evidence/verify-pending.py
