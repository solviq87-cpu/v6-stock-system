#!/bin/bash
# Disposable union for local verification only. Requires git, GNU patch and offline Linux namespaces.
set -euo pipefail
umask 077
source="$(realpath "$1")"
D="$(realpath "$2")"
Z="$(realpath -m "$3")"
M="$D/root/muse"
P="$Z/replay"
pin=897c017768298a331107ed202c4399db5ee67882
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
for name in fn082-page-clock fn082-incomplete 302132-observation md25-same-day C18-read-clock;do
 patches+=("$D/increment/$name.diff" "$D/increment/$name.test.diff")
done
patches+=("$D/business/ev06/ev06-count.patch" "$D/business/ev06/chart-threshold.patch")
patches+=("$D"/strategy/raa52/{proxy,action-check,pair-horizon}.patch "$D"/strategy/rollback-clock.patch "$D"/strategy/r1973/{flow-fields,flow-tests}.patch "$D"/strategy/r5404/risk-clock.patch)
patches+=("$D/root/learn-order/continuity.diff")
for f in "${patches[@]}";do
 test -s "$f"
 git -C "$P" apply --check "$f"
 git -C "$P" apply "$f"
 sha256sum "$f" >>"$Z/used"
done
(cd "$P/V6_BO"; node scripts/sw-cache-version.js --write;node scripts/sw-cache-version.js --check)
git -C "$P" add -- V6_BO
git -C "$P" diff --cached --name-only >"$Z/changed"
git -C "$P" -c user.name='FAYO local validation' -c user.email='local-validation@example.invalid' commit -q -m 'Test-only union on detached checkout'
git -C "$P" rev-parse HEAD HEAD^{tree} HEAD^ >"$Z/revision"
test -z "$(git -C "$P" status --porcelain)"
test -z "$(git -C "$P" remote)"
cat "$Z/revision"
