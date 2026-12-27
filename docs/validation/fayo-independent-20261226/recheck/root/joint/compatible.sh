#!/bin/bash
# Disposable union for local verification only. Requires git, GNU patch and offline Linux namespaces.
set -euo pipefail
umask 077
source="$(realpath "$1")"
D="$(realpath "$2")"
Z="$(realpath -m "$3")"
M="$D/root/muse"
P="$Z/replay"
pin=14f8c342c683ac91c04c73a39988521ff708d72e
test "$(node --version)" = v22.23.4
test "$(git -C "$source" rev-parse HEAD)" = "$pin"
test -z "$(git -C "$source" status --porcelain)"
test ! -e "$Z"
mkdir -p "$Z"/{home,tmp}
export HOME="$Z/home" TMPDIR="$Z/tmp" LANG=C.UTF-8 GIT_NO_LAZY_FETCH=1
git init -q "$P"
git -C "$P" fetch --quiet --no-tags --update-shallow "$source" HEAD
git -C "$P" checkout --quiet --detach FETCH_HEAD
test "$(git -C "$P" rev-parse HEAD)" = "$pin"
test -z "$(git -C "$P" remote)"
python3 -B "$M/adapt-aa52.py" "$D/business/patches/muse-contract.patch" "$M/receipt-views.diff" "$Z"
patches=("$Z/remaining.diff" "$Z/views.diff" "$M"/{contract-guards,reader-vm,runtime-vm}.diff)
for name in C18-read-clock;do
 patches+=("$D/increment/$name.diff" "$D/increment/$name.test.diff")
done
patches+=("$D/business/ev06/ev06-count.patch" "$D/business/ev06/chart-threshold.patch")
patches+=("$D"/strategy/raa52/{proxy,action-check}.patch "$D"/strategy/r1973/{flow-fields,flow-tests}.patch "$D"/strategy/r5404/risk-clock.patch)

for f in "${patches[@]}";do
 test -s "$f"
 git -C "$P" apply --check "$f"
 git -C "$P" apply "$f"
 sha256sum "$f" >>"$Z/used"
done
(cd "$P/V6_BO"; node scripts/sw-cache-version.js --write;node scripts/sw-cache-version.js --check)
node "$(dirname "$(realpath "$0")")/fingerprints.cjs" "$source" "$P" >"$Z/fingerprints.json"
node -e 'for(const x of Object.values(require(process.argv[1]))){if(x.base!==x.candidate||x.changed.length)throw Error("frozen inputs changed")}' "$Z/fingerprints.json"
git -C "$P" add -- V6_BO
git -C "$P" diff --cached --name-only >"$Z/changed"
git -C "$P" -c user.name='FAYO local validation' -c user.email='local-validation@example.invalid' commit -q -m 'Test-only union on detached checkout'
git -C "$P" rev-parse HEAD HEAD^{tree} HEAD^ >"$Z/revision"
test -z "$(git -C "$P" status --porcelain)"
test -z "$(git -C "$P" remote)"
cat "$Z/revision"
